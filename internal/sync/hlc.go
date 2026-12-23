// Package sync implements the offline-sync primitives of the JIT-Pack
// protocol: hybrid logical clocks (Sync-API Spec §3) and the server-side
// merge algorithm (Sync-API Spec §6, NFR-4.2a).
package sync

import (
	"fmt"
	"strconv"
	stdsync "sync"
	"time"
)

// HLC is a hybrid logical clock rendered as a fixed-width string
// "{physical_ms:013d}-{counter:04x}-{device_id:8}" so that lexicographic
// order equals causal order (Sync-API Spec §3).
type HLC string

const (
	hlcLen       = 13 + 1 + 4 + 1 + 8
	deviceIDLen  = 8
	counterLimit = 0xffff
)

// Clock abstracts wall time so HLC behavior is deterministic in tests.
type Clock interface {
	NowMillis() int64
}

// Generator produces strictly increasing HLCs for one device and folds
// observed remote clocks into its own notion of "now".
type Generator struct {
	mu         stdsync.Mutex
	clock      Clock
	deviceID   string
	lastMillis int64
	counter    int
}

// NewGenerator validates the device id (8 lowercase hex characters,
// random per installation) and returns a ready Generator.
func NewGenerator(clock Clock, deviceID string) (*Generator, error) {
	if !ValidDeviceID(deviceID) {
		return nil, fmt.Errorf("device id must be %d lowercase hex chars, got %q", deviceIDLen, deviceID)
	}
	return &Generator{clock: clock, deviceID: deviceID}, nil
}

// Next returns an HLC strictly greater than every HLC this generator has
// produced or observed, even if the wall clock stalls or moves backwards.
func (g *Generator) Next() HLC {
	g.mu.Lock()
	defer g.mu.Unlock()

	now := g.clock.NowMillis()
	if now <= g.lastMillis {
		g.counter++
		if g.counter > counterLimit {
			g.lastMillis++
			g.counter = 0
		}
	} else {
		g.lastMillis = now
		g.counter = 0
	}
	return format(g.lastMillis, g.counter, g.deviceID)
}

// WallClock returns the clock's own now, without what the generator has
// observed: one observed row may lie MaxClockAhead past it. It is not
// strictly increasing, so it is for a statement nothing has to lose to.
func (g *Generator) WallClock() HLC {
	return format(g.clock.NowMillis(), 0, g.deviceID)
}

// Observe advances the generator past a remote HLC seen in a pull or
// push response (Sync-API Spec §3).
func (g *Generator) Observe(remote HLC) error {
	millis, counter, _, err := Parse(remote)
	if err != nil {
		return err
	}
	g.mu.Lock()
	defer g.mu.Unlock()

	switch {
	case millis > g.lastMillis:
		g.lastMillis, g.counter = millis, counter
	case millis == g.lastMillis && counter > g.counter:
		g.counter = counter
	}
	return nil
}

// Parse splits an HLC into its components and validates the format.
func Parse(h HLC) (millis int64, counter int, deviceID string, err error) {
	s := string(h)
	if len(s) != hlcLen || s[13] != '-' || s[18] != '-' {
		return 0, 0, "", fmt.Errorf("malformed HLC %q", h)
	}
	millis, err = strconv.ParseInt(s[:13], 10, 64)
	if err != nil {
		return 0, 0, "", fmt.Errorf("malformed HLC millis in %q: %w", h, err)
	}
	counter64, err := strconv.ParseUint(s[14:18], 16, 32)
	if err != nil {
		return 0, 0, "", fmt.Errorf("malformed HLC counter in %q: %w", h, err)
	}
	counter = int(counter64)
	deviceID = s[19:]
	if !isLowerHex(deviceID) {
		return 0, 0, "", fmt.Errorf("malformed HLC device id in %q", h)
	}
	return millis, counter, deviceID, nil
}

// Valid reports whether h is a clock this protocol could have produced.
//
// Ordering *is* the merge rule (§6, NFR-4.2a) and it is lexicographic, so a
// string outside the format does not merely fail to parse — it sorts
// wherever its bytes happen to fall, and one above `f` wins every field for
// good. The test is a round trip rather than a second reading of the format:
// a value is valid exactly when it is what the generator would have written
// for the parts it decomposes into, which also rejects the shapes Parse
// tolerates but never writes (a signed millis, uppercase hex).
func Valid(h HLC) bool {
	millis, counter, deviceID, err := Parse(h)
	if err != nil {
		return false
	}
	return format(millis, counter, deviceID) == h
}

// MaxClockAhead is how far past the server's now a pushed clock may lie (C3): wider than any honest drift.
const MaxClockAhead = 24 * time.Hour

// Ahead reports whether a valid HLC lies more than MaxClockAhead past now, which would outrank every honest write.
func Ahead(h HLC, now time.Time) bool {
	millis, _, _, err := Parse(h)
	return err == nil && millis > now.Add(MaxClockAhead).UnixMilli()
}

func format(millis int64, counter int, deviceID string) HLC {
	return HLC(fmt.Sprintf("%013d-%04x-%s", millis, counter, deviceID))
}

// ValidDeviceID reports whether id has the shape of an HLC's device half.
func ValidDeviceID(id string) bool {
	return len(id) == deviceIDLen && isLowerHex(id)
}

func isLowerHex(s string) bool {
	for _, r := range s {
		if (r < '0' || r > '9') && (r < 'a' || r > 'f') {
			return false
		}
	}
	return len(s) > 0
}
