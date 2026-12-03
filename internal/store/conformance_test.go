package store

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"jitpack/internal/sync"
)

// conformanceDir holds the cases the client's Local Mode runs too (conformance.spec.ts).
const conformanceDir = "testdata/conformance"

// conformanceOnlyGo marks a case the client skips, with its reason in `why`.
const conformanceOnlyGo = "go"

// conformanceMaster names the master partition in a case's mutation.
const conformanceMaster = "master"

type conformanceFile struct {
	Actor string            `json:"actor"`
	Cases []conformanceCase `json:"cases"`
}

type conformanceCase struct {
	Name      string                `json:"name"`
	Spec      string                `json:"spec"`
	Only      string                `json:"only"`
	Why       string                `json:"why"`
	Rows      []conformanceRow      `json:"rows"`
	Mutations []conformanceMutation `json:"mutations"`
	Expect    []conformanceRow      `json:"expect"`
}

type conformanceRow struct {
	Table string         `json:"table"`
	ID    string         `json:"id"`
	Row   map[string]any `json:"row"`
}

type conformanceMutation struct {
	Partition string         `json:"partition"`
	Op        sync.Op        `json:"op"`
	Table     string         `json:"table"`
	ID        string         `json:"id"`
	Fields    map[string]any `json:"fields"`
	HLC       sync.HLC       `json:"hlc"`
}

// Every corpus case through the store's write pipeline, ending where Local Mode ends.
func TestConformanceCorpus_TheStoreEndsAtEveryCasesExpectedRows(t *testing.T) {
	files, err := filepath.Glob(filepath.Join(conformanceDir, "*.json"))
	if err != nil || len(files) == 0 {
		t.Fatalf("no corpus under %s: %v", conformanceDir, err)
	}
	for _, path := range files {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		var file conformanceFile
		if err := json.Unmarshal(raw, &file); err != nil {
			t.Fatalf("decode %s: %v", path, err)
		}
		for _, c := range file.Cases {
			t.Run(filepath.Base(path)+"/"+c.Name, func(t *testing.T) {
				runConformanceCase(t, file.Actor, c)
			})
		}
	}
}

func runConformanceCase(t *testing.T, actor string, c conformanceCase) {
	if c.Only != "" && (c.Only != conformanceOnlyGo || c.Why == "") {
		t.Fatalf("only=%q why=%q: a case leaves the client only as %q, with a reason",
			c.Only, c.Why, conformanceOnlyGo)
	}
	s, err := OpenForTest(t.TempDir())
	if err != nil {
		t.Fatalf("OpenForTest: %v", err)
	}
	t.Cleanup(func() { s.Close() })
	ctx := context.Background()

	mustExec(t, s, `INSERT INTO users (id, oidc_subject, display_name) VALUES (?, ?, ?)`, actor, "auth|"+actor, actor)
	tripOf := map[string]string{}
	for _, r := range c.Rows {
		insertConformanceRow(t, s, r)
		if trip, ok := r.Row["trip_id"].(string); ok {
			tripOf[r.ID] = trip
		}
	}

	for i, m := range c.Mutations {
		mut := sync.Mutation{
			MutationID: fmt.Sprintf("conformance-%d", i), Op: m.Op, Table: m.Table, ID: m.ID, Fields: m.Fields, HLC: m.HLC,
		}
		var res MutationResult
		if m.Partition == conformanceMaster {
			res, err = s.ApplyMasterMutation(ctx, actor, mut)
		} else {
			trip, _ := m.Fields["trip_id"].(string)
			if trip == "" {
				trip = tripOf[m.ID]
			}
			if m.Table == TableTrips {
				trip = m.ID
			}
			res, err = s.ApplyMutation(ctx, trip, actor, mut)
		}
		if err != nil {
			t.Fatalf("mutation %d (%s %s/%s): %v", i, m.Op, m.Table, m.ID, err)
		}
		if res.Outcome == sync.OutcomeRejected {
			t.Fatalf("mutation %d (%s %s/%s) was rejected: %+v", i, m.Op, m.Table, m.ID, res)
		}
	}

	for _, want := range c.Expect {
		got, exists := readConformanceRow(t, s, want.Table, want.ID)
		switch {
		case want.Row == nil && exists:
			t.Errorf("%s/%s survived; the case expects it gone", want.Table, want.ID)
		case want.Row != nil && !exists:
			t.Errorf("%s/%s is gone; the case expects %v", want.Table, want.ID, want.Row)
		case want.Row != nil:
			for col, v := range want.Row {
				if !sameValue(conformanceValue(v), got[col]) {
					t.Errorf("%s/%s.%s = %v, want %v", want.Table, want.ID, col, got[col], v)
				}
			}
		}
	}
}

func insertConformanceRow(t *testing.T, s *Store, r conformanceRow) {
	t.Helper()
	cols := []string{"id"}
	for col := range r.Row {
		cols = append(cols, col)
	}
	sort.Strings(cols[1:])
	args := make([]any, len(cols))
	args[0] = r.ID
	for i, col := range cols[1:] {
		args[i+1] = conformanceValue(r.Row[col])
	}
	marks := strings.TrimSuffix(strings.Repeat("?, ", len(cols)), ", ")
	mustExec(t, s, fmt.Sprintf(`INSERT INTO %s (%s) VALUES (%s)`, r.Table, strings.Join(cols, ", "), marks), args...)
}

func readConformanceRow(t *testing.T, s *Store, table, id string) (map[string]any, bool) {
	t.Helper()
	rows, err := s.db.Query(fmt.Sprintf(`SELECT * FROM %s WHERE id = ?`, table), id)
	if err != nil {
		t.Fatalf("read %s/%s: %v", table, id, err)
	}
	defer rows.Close()
	if !rows.Next() {
		return nil, false
	}
	cols, err := rows.Columns()
	if err != nil {
		t.Fatalf("columns of %s: %v", table, err)
	}
	values := make([]any, len(cols))
	ptrs := make([]any, len(cols))
	for i := range values {
		ptrs[i] = &values[i]
	}
	if err := rows.Scan(ptrs...); err != nil {
		t.Fatalf("scan %s/%s: %v", table, id, err)
	}
	row := make(map[string]any, len(cols))
	for i, col := range cols {
		row[col] = normalize(values[i])
	}
	return row, true
}

// conformanceValue stores a JSON boolean the way SQLite holds one: 0 or 1.
func conformanceValue(v any) any {
	if b, ok := v.(bool); ok {
		if b {
			return int64(1)
		}
		return int64(0)
	}
	return v
}
