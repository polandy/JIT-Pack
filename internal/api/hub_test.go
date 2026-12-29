package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// allowAll is the gate every case here passes: these test the hub's
// mechanics, and the one case about the gate itself hands in its own.
func allowAll(context.Context, string, string) bool { return true }

// wsEcho sets up a test server with a hub where clients can connect,
// subscribe, and receive events. Returns the hub and server.
func wsTestServer(t *testing.T, headSeq HeadSeqFunc) (*Hub, *httptest.Server) {
	t.Helper()
	return wsTestServerGated(t, headSeq, allowAll)
}

func wsTestServerGated(t *testing.T, headSeq HeadSeqFunc, mayReceive ReceiveFunc) (*Hub, *httptest.Server) {
	t.Helper()
	hub := NewHub(headSeq, mayReceive)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ws", func(w http.ResponseWriter, r *http.Request) {
		ws, err := websocket.Accept(w, r, nil)
		if err != nil {
			t.Logf("accept: %v", err)
			return
		}
		c := newConn(ws, r.URL.Query().Get("user"))
		hub.Register(c)
		hub.SendRoster(c)
		defer func() {
			hub.Unregister(c)
			ws.CloseNow()
		}()
		// Read loop: handle subscribe/unsubscribe/cursor commands.
		for {
			_, data, err := ws.Read(r.Context())
			if err != nil {
				return
			}
			var msg struct {
				Action string `json:"action"`
				TripID string `json:"trip_id"`
				Cursor int64  `json:"cursor"`
			}
			if err := json.Unmarshal(data, &msg); err != nil {
				continue
			}
			switch msg.Action {
			case "subscribe":
				hub.Subscribe(c, msg.TripID)
			case "unsubscribe":
				hub.Unsubscribe(c, msg.TripID)
			case "cursor":
				hub.UpdateCursor(c, msg.TripID, msg.Cursor)
			case "viewing":
				hub.SetViewing(c, msg.TripID)
			}
		}
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return hub, srv
}

func wsConnect(t *testing.T, srv *httptest.Server, userID string) *websocket.Conn {
	t.Helper()
	url := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws?user=" + userID
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	ws, _, err := websocket.Dial(ctx, url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() { ws.CloseNow() })
	return ws
}

func wsSend(t *testing.T, ws *websocket.Conn, msg any) {
	t.Helper()
	data, err := json.Marshal(msg)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := ws.Write(ctx, websocket.MessageText, data); err != nil {
		t.Fatalf("write: %v", err)
	}
}

// wsFrame is a received frame as the tests read it: the payload decoded
// generically, so an assertion names the wire key it checks.
type wsFrame struct {
	Type    WSEventType    `json:"type"`
	Payload map[string]any `json:"payload"`
}

func wsRead(t *testing.T, ws *websocket.Conn) wsFrame {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, data, err := ws.Read(ctx)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	var evt wsFrame
	if err := json.Unmarshal(data, &evt); err != nil {
		t.Fatalf("unmarshal event: %v", err)
	}
	return evt
}

func wsReadTimeout(t *testing.T, ws *websocket.Conn, timeout time.Duration) (wsFrame, bool) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	_, data, err := ws.Read(ctx)
	if err != nil {
		return wsFrame{}, false
	}
	var evt wsFrame
	if err := json.Unmarshal(data, &evt); err != nil {
		t.Fatalf("unmarshal event: %v", err)
	}
	return evt, true
}

func TestHub_Subscribe_ReceivesPresence(t *testing.T) {
	_, srv := wsTestServer(t, nil)
	ws := wsConnect(t, srv, "andy")

	wsSend(t, ws, map[string]string{"action": "subscribe", "trip_id": "trip-1"})

	evt := wsRead(t, ws)
	if evt.Type != "presence" {
		t.Fatalf("type = %q, want presence", evt.Type)
	}
	data := evt.Payload
	if data["trip_id"] != "trip-1" {
		t.Errorf("trip_id = %v, want trip-1", data["trip_id"])
	}
	members := data["users"].([]any)
	if len(members) != 1 {
		t.Fatalf("members = %d, want 1", len(members))
	}
	m := members[0].(map[string]any)
	if m["user_id"] != "andy" {
		t.Errorf("user_id = %v, want andy", m["user_id"])
	}
}

func TestHub_TripChanged_BroadcastToSubscribers(t *testing.T) {
	hub, srv := wsTestServer(t, nil)
	ws1 := wsConnect(t, srv, "andy")
	ws2 := wsConnect(t, srv, "sarah")

	// Both subscribe to trip-1.
	wsSend(t, ws1, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	wsRead(t, ws1) // presence for andy

	wsSend(t, ws2, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	// Both get presence (andy+sarah).
	wsRead(t, ws1) // presence update
	wsRead(t, ws2) // presence for ws2

	// Server pushes a trip.changed event.
	hub.NotifyTripChanged("trip-1", 42)

	evt1 := wsRead(t, ws1)
	evt2 := wsRead(t, ws2)

	for _, evt := range []wsFrame{evt1, evt2} {
		if evt.Type != "trip.changed" {
			t.Errorf("type = %q, want trip.changed", evt.Type)
		}
		data := evt.Payload
		if data["head_seq"] != float64(42) {
			t.Errorf("head_seq = %v, want 42", data["head_seq"])
		}
	}
}

func TestHub_Unsubscribe_StopsReceiving(t *testing.T) {
	hub, srv := wsTestServer(t, nil)
	ws := wsConnect(t, srv, "andy")

	wsSend(t, ws, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	wsRead(t, ws) // presence

	wsSend(t, ws, map[string]string{"action": "unsubscribe", "trip_id": "trip-1"})
	// Drain any pending presence from unsubscribe (empty list)
	for {
		evt, ok := wsReadTimeout(t, ws, 200*time.Millisecond)
		if !ok {
			break
		}
		if evt.Type != "presence" {
			t.Fatalf("unexpected event type %q after unsubscribe", evt.Type)
		}
	}

	// Now send a trip.changed — should NOT be received.
	hub.NotifyTripChanged("trip-1", 10)

	_, received := wsReadTimeout(t, ws, 200*time.Millisecond)
	if received {
		t.Error("received event after unsubscribe")
	}
}

func TestHub_InSync_Computation(t *testing.T) {
	headSeqs := map[string]int64{"trip-1": 10}
	headFn := func(_ context.Context, tripID string) (int64, error) {
		return headSeqs[tripID], nil
	}

	_, srv := wsTestServer(t, headFn)
	ws := wsConnect(t, srv, "andy")

	// Subscribe with no cursor (0) — head is 10, so not in sync.
	wsSend(t, ws, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	evt := wsRead(t, ws)
	members := evt.Payload["users"].([]any)
	m := members[0].(map[string]any)
	if m["in_sync"] != false {
		t.Error("expected in_sync=false when cursor < head")
	}

	// Update cursor to head — should now be in sync.
	wsSend(t, ws, map[string]any{"action": "cursor", "trip_id": "trip-1", "cursor": 10})
	evt = wsRead(t, ws)
	members = evt.Payload["users"].([]any)
	m = members[0].(map[string]any)
	if m["in_sync"] != true {
		t.Error("expected in_sync=true when cursor >= head")
	}
}

// Sync-API §7 (G-10): a presence frame names the head its in_sync verdicts
// were judged against. Without it, "everyone is at the head" from before a
// write and from after it are the same frame, and a reader waiting for the
// group to catch up to that write cannot tell them apart.
func TestHub_Presence_NamesTheHeadInSyncWasJudgedAgainst(t *testing.T) {
	var head atomic.Int64
	head.Store(10)
	headFn := func(context.Context, string) (int64, error) { return head.Load(), nil }

	_, srv := wsTestServer(t, headFn)
	ws := wsConnect(t, srv, "andy")

	wsSend(t, ws, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	wsRead(t, ws)
	wsSend(t, ws, map[string]any{"action": "cursor", "trip_id": "trip-1", "cursor": 10})
	evt := wsRead(t, ws)
	if evt.Payload["head_seq"] != float64(10) {
		t.Errorf("head_seq = %v, want 10", evt.Payload["head_seq"])
	}
	if m := evt.Payload["users"].([]any)[0].(map[string]any); m["in_sync"] != true {
		t.Fatal("expected in_sync=true when cursor == head")
	}

	// The trip moves on; the same cursor is now behind, and the frame says
	// which head made it so.
	head.Store(12)
	wsSend(t, ws, map[string]any{"action": "cursor", "trip_id": "trip-1", "cursor": 10})
	evt = wsRead(t, ws)
	if evt.Payload["head_seq"] != float64(12) {
		t.Errorf("head_seq = %v, want 12", evt.Payload["head_seq"])
	}
	if m := evt.Payload["users"].([]any)[0].(map[string]any); m["in_sync"] != false {
		t.Error("expected in_sync=false when cursor < head")
	}
}

// TestHub_Presence_AnOlderSnapshotNeverArrivesLast_FR4_6 is the presence
// twin of the roster race (TestHub_Roster_AnOlderSnapshotNeverArrivesLast_FR4_9
// below): headSeq is a database read taken outside the lock, so a call
// triggered first can still be the one whose slower read finishes last.
// Without the generation guard in broadcastPresence this case fails by
// observing exactly that: alice ends up holding the earlier, stale verdict
// even though the later one reached the wire first.
func TestHub_Presence_AnOlderSnapshotNeverArrivesLast_FR4_6(t *testing.T) {
	var head atomic.Int64
	head.Store(5)
	// armed holds off the park until both subscribes below are done: each
	// one's own broadcastPresence calls headSeq too, and the very first call
	// overall must not be one of those — it must be bob's first cursor
	// report, the one the race is about.
	var armed, parkedOnce atomic.Bool
	parked, release := make(chan struct{}), make(chan struct{})
	headFn := func(context.Context, string) (int64, error) {
		// Only the first call after arming parks — a second one invoked
		// while it is still parked (bob's own second report, below) must run
		// to completion, exactly as happens on the wire.
		if armed.Load() && parkedOnce.CompareAndSwap(false, true) {
			close(parked)
			<-release
		}
		return head.Load(), nil
	}

	hub := NewHub(headFn, allowAll)
	bobPeer, alicePeer := newFakePeer(false), newFakePeer(false)
	bob, alice := newConn(bobPeer, "bob"), newConn(alicePeer, "alice")
	hub.Register(bob)
	hub.Register(alice)
	defer func() {
		hub.Unregister(bob)
		hub.Unregister(alice)
	}()
	hub.Subscribe(bob, "trip-1")
	hub.Subscribe(alice, "trip-1")
	armed.Store(true)

	// Bob reports a cursor behind a head that is about to move — the call
	// whose headSeq read gets parked, so it is the slow one.
	olderDone := make(chan struct{})
	go func() {
		hub.UpdateCursor(bob, "trip-1", 5)
		close(olderDone)
	}()
	<-parked

	// The head moves on, and bob's next report — invoked only now, strictly
	// after the parked call above — is free to run to completion first.
	head.Store(7)
	hub.UpdateCursor(bob, "trip-1", 7)

	close(release)
	<-olderDone

	// A frame queued after both broadcasts marks where alice's presence ends.
	const marker = 42
	hub.NotifyMasterChanged("alice", marker)
	var bobInSync *bool
	for {
		var evt wsFrame
		if err := json.Unmarshal(<-alicePeer.got, &evt); err != nil {
			t.Fatalf("unmarshal frame: %v", err)
		}
		if evt.Type == EventPresence && evt.Payload["trip_id"] == "trip-1" {
			for _, raw := range evt.Payload["users"].([]any) {
				u := raw.(map[string]any)
				if u["user_id"] == "bob" {
					v, _ := u["in_sync"].(bool)
					bobInSync = &v
				}
			}
		}
		if evt.Type == EventMasterChanged && evt.Payload["seq"] == float64(marker) {
			break
		}
	}
	if bobInSync == nil {
		t.Fatal("alice never received a presence frame naming bob")
	}
	if !*bobInSync {
		t.Error("alice's last presence for bob = behind, want in_sync=true: " +
			"bob's catch-up must not be overwritten by a stale verdict that finishes late")
	}
}

func TestHub_Subscribers_Count(t *testing.T) {
	hub, srv := wsTestServer(t, nil)

	if n := hub.Subscribers("trip-1"); n != 0 {
		t.Fatalf("subscribers = %d, want 0", n)
	}

	ws1 := wsConnect(t, srv, "andy")
	wsSend(t, ws1, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	wsRead(t, ws1) // presence

	ws2 := wsConnect(t, srv, "sarah")
	wsSend(t, ws2, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	wsRead(t, ws1) // presence update
	wsRead(t, ws2) // presence

	if n := hub.Subscribers("trip-1"); n != 2 {
		t.Errorf("subscribers = %d, want 2", n)
	}
}

func TestHub_MultipleTrips_Isolation(t *testing.T) {
	hub, srv := wsTestServer(t, nil)
	ws1 := wsConnect(t, srv, "andy")
	ws2 := wsConnect(t, srv, "sarah")

	wsSend(t, ws1, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	wsRead(t, ws1)
	wsSend(t, ws2, map[string]string{"action": "subscribe", "trip_id": "trip-2"})
	wsRead(t, ws2)

	hub.NotifyTripChanged("trip-2", 5)

	// ws2 should receive, ws1 should not.
	evt := wsRead(t, ws2)
	if evt.Type != "trip.changed" {
		t.Errorf("ws2 type = %q, want trip.changed", evt.Type)
	}

	_, received := wsReadTimeout(t, ws1, 200*time.Millisecond)
	if received {
		t.Error("ws1 received event for trip-2")
	}
}

// The gate is asked per send, so the count of who a trip reaches is a
// settled state a revocation can be asserted against — no deadline, no
// second socket. Both halves are here on purpose: a gate that refused
// everybody would satisfy the first clause alone.
func TestHub_SubscribersCountsOnlyTheStillAuthorised(t *testing.T) {
	// The hub asks the gate from its own goroutine (sendLocationsTo after a
	// subscribe), which may still run while the test revokes.
	var mu sync.Mutex
	revoked := map[string]bool{}
	gate := func(_ context.Context, _ string, userID string) bool {
		mu.Lock()
		defer mu.Unlock()
		return !revoked[userID]
	}

	hub, srv := wsTestServerGated(t, nil, gate)
	ws1 := wsConnect(t, srv, "andy")
	wsSend(t, ws1, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	wsRead(t, ws1) // presence
	ws2 := wsConnect(t, srv, "sarah")
	wsSend(t, ws2, map[string]string{"action": "subscribe", "trip_id": "trip-1"})
	wsRead(t, ws1) // presence update
	wsRead(t, ws2) // presence

	if n := hub.Subscribers("trip-1"); n != 2 {
		t.Fatalf("subscribers = %d, want 2 before the revocation", n)
	}

	mu.Lock()
	revoked["sarah"] = true
	mu.Unlock()

	if n := hub.Subscribers("trip-1"); n != 1 {
		t.Errorf("subscribers = %d, want 1 — the hub still counts a revoked socket", n)
	}
}

// --- FR-4.9: the roster ------------------------------------------------------

// rosterUsers reads the next frame and returns its roster as user → trips.
func rosterUsers(t *testing.T, ws *websocket.Conn) map[string][]string {
	t.Helper()
	evt := wsRead(t, ws)
	if evt.Type != EventRoster {
		t.Fatalf("type = %s, want roster", evt.Type)
	}
	raw, err := json.Marshal(evt.Payload["users"])
	if err != nil {
		t.Fatalf("marshal roster: %v", err)
	}
	var members []RosterMember
	if err := json.Unmarshal(raw, &members); err != nil {
		t.Fatalf("unmarshal roster: %v", err)
	}
	out := map[string][]string{}
	for _, m := range members {
		out[m.UserID] = m.TripIDs
	}
	return out
}

func TestHub_Roster_NamesWhoIsViewingASharedTrip_FR4_9(t *testing.T) {
	_, srv := wsTestServer(t, nil)
	andy := wsConnect(t, srv, "andy")
	sarah := wsConnect(t, srv, "sarah")

	wsSend(t, andy, map[string]string{"action": "viewing", "trip_id": "trip-1"})

	// Sarah is told, and is not told about herself; Andy's own frame is empty.
	if got := rosterUsers(t, sarah); len(got) != 1 || len(got["andy"]) != 1 || got["andy"][0] != "trip-1" {
		t.Errorf("sarah's roster = %v, want andy on trip-1", got)
	}
	if got := rosterUsers(t, andy); len(got) != 0 {
		t.Errorf("andy's roster = %v, want nobody but himself", got)
	}
}

func TestHub_Roster_LeavingTheTripEmptiesIt_FR4_9(t *testing.T) {
	_, srv := wsTestServer(t, nil)
	andy, sarah := rosterWithAndyOnTrip1(t, srv)
	wsSend(t, andy, map[string]string{"action": "viewing", "trip_id": ""})

	if got := rosterUsers(t, sarah); len(got) != 0 {
		t.Errorf("roster = %v, want it empty once andy left the trip", got)
	}
}

func TestHub_Roster_DisconnectTakesThePersonOff_FR4_9(t *testing.T) {
	_, srv := wsTestServer(t, nil)
	andy, sarah := rosterWithAndyOnTrip1(t, srv)
	andy.CloseNow()

	if got := rosterUsers(t, sarah); len(got) != 0 {
		t.Errorf("roster = %v, want a closed socket to leave it", got)
	}
}

func TestHub_Roster_NeverNamesATripTheReceiverIsNotOn_FR4_9(t *testing.T) {
	// Sarah is a member of trip-1 only. Andy works on trip-2, which she may
	// not know exists: she is told the roster changed and nothing about him.
	gate := func(_ context.Context, trip, user string) bool {
		return trip == "trip-1" || user == "andy"
	}
	_, srv := wsTestServerGated(t, nil, gate)
	// Sarah's own frame proves she is registered: a newcomer with nobody to be
	// told about gets no greeting, so a late arrival would wait for nothing.
	sarah := wsConnect(t, srv, "sarah")
	wsSend(t, sarah, map[string]string{"action": "viewing", "trip_id": "trip-1"})
	rosterUsers(t, sarah)
	andy := wsConnect(t, srv, "andy")

	wsSend(t, andy, map[string]string{"action": "viewing", "trip_id": "trip-2"})

	if got := rosterUsers(t, sarah); len(got) != 0 {
		t.Errorf("sarah's roster = %v, want nothing: she is not a member of trip-2", got)
	}
}

func TestHub_Roster_ANewcomerIsToldWhoIsAlreadyThere_FR4_9(t *testing.T) {
	_, srv := wsTestServer(t, nil)
	andy := wsConnect(t, srv, "andy")
	wsSend(t, andy, map[string]string{"action": "viewing", "trip_id": "trip-1"})
	rosterUsers(t, andy)

	// Nothing has changed since sarah arrived, so only the greeting can tell her.
	sarah := wsConnect(t, srv, "sarah")
	if got := rosterUsers(t, sarah); len(got["andy"]) != 1 {
		t.Errorf("sarah's first roster = %v, want andy listed", got)
	}
}

// Two roster broadcasts overtaking each other must not leave the older
// snapshot as the last word. The authorisation questions are asked outside the
// hub's lock, so the first broadcast is parked there — snapshot taken, nothing
// sent — while a second runs start to finish.
func TestHub_Roster_AnOlderSnapshotNeverArrivesLast_FR4_9(t *testing.T) {
	parked, release := make(chan struct{}), make(chan struct{})
	var first sync.Once
	gated := func(context.Context, string, string) bool {
		first.Do(func() {
			close(parked)
			<-release
		})
		return true
	}
	hub := NewHub(nil, gated)
	andyPeer, sarahPeer := newFakePeer(false), newFakePeer(false)
	andy, sarah := newConn(andyPeer, "andy"), newConn(sarahPeer, "sarah")
	hub.Register(andy)
	hub.Register(sarah)
	defer func() {
		hub.Unregister(andy)
		hub.Unregister(sarah)
	}()

	olderDone := make(chan struct{})
	go func() {
		hub.SetViewing(andy, "trip-1")
		close(olderDone)
	}()
	<-parked
	hub.SetViewing(andy, "")
	close(release)
	<-olderDone

	// A frame queued after both broadcasts marks where sarah's rosters end.
	const marker = 42
	hub.NotifyMasterChanged("sarah", marker)
	var last []any
	for {
		var evt wsFrame
		if err := json.Unmarshal(<-sarahPeer.got, &evt); err != nil {
			t.Fatalf("unmarshal frame: %v", err)
		}
		if evt.Type == EventRoster {
			last, _ = evt.Payload["users"].([]any)
		}
		if evt.Type == EventMasterChanged && evt.Payload["seq"] == float64(marker) {
			break
		}
	}
	if len(last) != 0 {
		t.Errorf("sarah's last roster = %v, want empty: andy has left trip-1", last)
	}
}

// rosterWithAndyOnTrip1 leaves andy viewing trip-1 and sarah holding exactly
// that roster, with no frame still in flight. Connecting both before andy acts
// would race sarah's registration against his broadcast: she can be sent the
// change and then the greeting, two frames saying the same thing, and the
// second would answer whatever the case reads next.
func rosterWithAndyOnTrip1(t *testing.T, srv *httptest.Server) (andy, sarah *websocket.Conn) {
	t.Helper()
	andy = wsConnect(t, srv, "andy")
	wsSend(t, andy, map[string]string{"action": "viewing", "trip_id": "trip-1"})
	rosterUsers(t, andy)
	sarah = wsConnect(t, srv, "sarah")
	if got := rosterUsers(t, sarah); len(got["andy"]) != 1 {
		t.Fatalf("sarah's greeting = %v, want andy listed", got)
	}
	return andy, sarah
}

// --- ADR-057: a broadcast waits for no peer ---------------------------------

// fakePeer is a connection that has stopped reading. `Write` parks until the
// test releases it and ignores the context, which is what a socket whose peer
// has vanished looks like from here — the kernel buffer fills, and the write
// neither completes nor fails until something times it out.
type fakePeer struct {
	entered chan struct{} // one token per Write that has begun
	release chan struct{} // closed by the test to let every Write finish
	closed  chan struct{} // closed by CloseNow
	block   bool
	// blockClose makes CloseNow park too, which the real one can do for up
	// to 15 s while it waits for the connection's own goroutines to exit.
	blockClose bool

	mu     sync.Mutex
	frames [][]byte
	got    chan []byte // one token per completed Write
}

func newFakePeer(block bool) *fakePeer {
	return &fakePeer{
		entered: make(chan struct{}, 1024),
		release: make(chan struct{}),
		closed:  make(chan struct{}),
		block:   block,
		got:     make(chan []byte, 1024),
	}
}

func (p *fakePeer) Write(_ context.Context, _ websocket.MessageType, data []byte) error {
	p.entered <- struct{}{}
	if p.block {
		<-p.release
	}
	p.mu.Lock()
	p.frames = append(p.frames, data)
	p.mu.Unlock()
	p.got <- data
	return nil
}

func (p *fakePeer) CloseNow() error {
	close(p.closed)
	if p.blockClose {
		<-p.release
	}
	return nil
}

// TestHub_ABroadcastDoesNotWaitForAStalledPeer is the case ADR-057 exists
// for. Its failure mode against the serial implementation is a *hang*: there,
// the second peer's write is not attempted until the first one's returns, and
// the first one never does — so run it with `-timeout` when proving it.
func TestHub_ABroadcastDoesNotWaitForAStalledPeer(t *testing.T) {
	hub := NewHub(nil, allowAll)
	stalled, reading := newFakePeer(true), newFakePeer(false)
	a, b := newConn(stalled, "u-a"), newConn(reading, "u-b")
	hub.Register(a)
	hub.Register(b)
	defer func() {
		close(stalled.release)
		hub.Unregister(a)
		hub.Unregister(b)
	}()
	hub.Subscribe(a, "t1")
	hub.Subscribe(b, "t1")

	// Both are subscribed, so both are already being written to (presence).
	// Wait until the stalled peer is *inside* a write: from here on it is
	// holding a frame that will not complete.
	<-stalled.entered

	hub.NotifyTripChanged("t1", 7)

	// The reading peer has the event while the other is still parked. No
	// deadline is involved: the channel read is the rendezvous.
	var evt wsFrame
	for {
		frame := <-reading.got
		if err := json.Unmarshal(frame, &evt); err != nil {
			t.Fatalf("unmarshal frame: %v", err)
		}
		if evt.Type == EventTripChanged {
			break
		}
	}
	if got := evt.Payload["head_seq"]; got != float64(7) {
		t.Errorf("head_seq = %v, want 7", got)
	}
}

// TestHub_APeerThatCannotKeepUpIsDisconnected pins the other half of the
// decision: the queue is bounded, and the peer that overruns it is dropped
// rather than waited for or grown for.
func TestHub_APeerThatCannotKeepUpIsDisconnected(t *testing.T) {
	hub := NewHub(nil, allowAll)
	stalled := newFakePeer(true)
	c := newConn(stalled, "u-a")
	hub.Register(c)
	defer func() {
		close(stalled.release)
		hub.Unregister(c)
	}()

	// The pump is parked inside the first write, so the queue is empty and
	// its remaining capacity is exactly wsSendQueue. Without this rendezvous
	// the count below would depend on whether the pump had run yet.
	hub.NotifyMasterChanged("u-a", 1)
	<-stalled.entered

	for i := 0; i < wsSendQueue; i++ {
		hub.NotifyMasterChanged("u-a", int64(i+2))
	}
	select {
	case <-stalled.closed:
		t.Fatal("dropped while the queue could still hold the frame")
	default:
	}

	hub.NotifyMasterChanged("u-a", 999)

	<-stalled.closed // the overrun frame is what disconnects it
}

// A peer that reads keeps every frame, in the order the hub sent them: the
// queue is a buffer, not a sampler, and one pump per connection is what
// makes that true while the write happens elsewhere than the event does.
func TestHub_AReadingPeerKeepsEveryFrameInOrder(t *testing.T) {
	hub := NewHub(nil, allowAll)
	peer := newFakePeer(false)
	c := newConn(peer, "u-a")
	hub.Register(c)
	defer hub.Unregister(c)

	const sent = 20
	for i := 0; i < sent; i++ {
		hub.NotifyMasterChanged("u-a", int64(i))
	}

	for i := 0; i < sent; i++ {
		var evt wsFrame
		if err := json.Unmarshal(<-peer.got, &evt); err != nil {
			t.Fatalf("unmarshal frame %d: %v", i, err)
		}
		if got := evt.Payload["seq"]; got != float64(i) {
			t.Fatalf("frame %d carries seq %v, want %d", i, got, i)
		}
	}
	select {
	case <-peer.closed:
		t.Error("a peer that read everything was disconnected")
	default:
	}
}

// Dropping a peer must not do to the broadcast what the drop exists to
// prevent. `CloseNow` is not cheap — the real one waits for the
// connection's own goroutines to exit, up to fifteen seconds — so a drop
// decided on the broadcast path must not be *performed* on it.
func TestHub_DroppingAPeerDoesNotStallTheBroadcastEither(t *testing.T) {
	hub := NewHub(nil, allowAll)
	stalled, reading := newFakePeer(true), newFakePeer(false)
	stalled.blockClose = true
	a, b := newConn(stalled, "u-a"), newConn(reading, "u-b")
	hub.Register(a)
	hub.Register(b)
	defer func() {
		close(stalled.release)
		hub.Unregister(a)
		hub.Unregister(b)
	}()
	hub.Subscribe(a, "t1")
	hub.Subscribe(b, "t1")
	<-stalled.entered // its pump is parked; the queue is empty

	// Fill the queue, then overrun it — the next broadcast is the one that
	// decides to drop it, and it is a broadcast the other peer is in too.
	// The reading peer takes each frame before the next is sent, so only the
	// stalled one ever falls behind; a burst would race its pump.
	for i := 0; i < wsSendQueue; i++ {
		hub.NotifyTripChanged("t1", int64(i))
		awaitTripChanged(t, reading, int64(i))
	}
	hub.NotifyTripChanged("t1", 999)
	<-stalled.closed // it was dropped, and CloseNow is now parked
	awaitTripChanged(t, reading, 999)

	hub.NotifyTripChanged("t1", 1000)
	awaitTripChanged(t, reading, 1000)
}

// A caller that supplies its own logger (ARCH-08c) must see the hub's own
// log lines on it too — otherwise its output is split between the logger
// it configured and whatever slog.Default() happens to be.
func TestHub_LogsToTheInjectedLogger(t *testing.T) {
	var buf bytes.Buffer
	injected := slog.New(slog.NewJSONHandler(&buf, nil))

	failingHeadSeq := func(context.Context, string) (int64, error) {
		return 0, errors.New("head seq unavailable")
	}
	hub := NewHub(failingHeadSeq, allowAll)
	hub.logger = injected

	hub.broadcastPresence("trip-1")

	if got := buf.String(); !strings.Contains(got, "head seq for presence") || !strings.Contains(got, "head seq unavailable") {
		t.Fatalf("hub log line did not reach the injected logger; got %q", got)
	}
}

// awaitTripChanged reads the peer's frames until the trip.changed carrying
// headSeq arrives, skipping any other frame (presence, roster).
func awaitTripChanged(t *testing.T, peer *fakePeer, headSeq int64) {
	t.Helper()
	for {
		var evt wsFrame
		if err := json.Unmarshal(<-peer.got, &evt); err != nil {
			t.Fatalf("unmarshal frame: %v", err)
		}
		if evt.Type == EventTripChanged && evt.Payload["head_seq"] == float64(headSeq) {
			return
		}
	}
}

// FR-4.6: a trip id the connection never subscribed to is the client's own string, so nothing may be kept under it.
func TestHub_AFrameForATripNotSubscribedToRecordsNothing_FR4_6(t *testing.T) {
	frames := map[string]func(*Hub, *conn){
		"cursor":      func(h *Hub, c *conn) { h.UpdateCursor(c, "made-up", 7) },
		"unsubscribe": func(h *Hub, c *conn) { h.Unsubscribe(c, "made-up") },
	}
	for name, frame := range frames {
		t.Run(name, func(t *testing.T) {
			hub := NewHub(nil, allowAll)
			c := newConn(nil, "user-a")
			hub.Subscribe(c, "trip-1")
			hub.UpdateCursor(c, "trip-1", 3)

			frame(hub, c)

			if len(c.pullCursors) != 1 || c.pullCursors["trip-1"] != 3 {
				t.Errorf("pullCursors = %v, want the subscribed trip's alone", c.pullCursors)
			}
			if _, kept := hub.presenceGen["made-up"]; kept || len(hub.presenceGen) != 1 {
				t.Errorf("presenceGen = %v, want the subscribed trip's alone", hub.presenceGen)
			}
		})
	}
}
