// backup.go — NFR-4.5 data endpoints (M17 data section) and the /me
// identity endpoint the client needs to address its own avatar and
// display-name resources.

package api

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"jitpack/internal/store"
)

// handleMe returns the authenticated user's identity.
func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	userID := callerID(r.Context())
	name, err := s.store.UserDisplayName(r.Context(), userID)
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "display name lookup failed", err)
		return
	}
	// is_instance_admin tells the client whether to render the M20
	// entry point (FR-23.2); the admin endpoints enforce it regardless.
	admin, err := s.store.IsInstanceAdmin(r.Context(), userID)
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "admin lookup failed", err)
		return
	}
	writeJSON(w, MeResponse{UserID: userID, DisplayName: name, IsInstanceAdmin: admin})
}

// handleExportFull streams the NFR-4.5 versioned JSON backup, filtered
// to the requesting user's visibility.
func (s *Server) handleExportFull(w http.ResponseWriter, r *http.Request) {
	userID := callerID(r.Context())
	export, err := s.store.ExportFull(r.Context(), userID)
	if err != nil {
		writeFailure(r.Context(), w, http.StatusInternalServerError, ErrInternal, "export failed", err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Disposition", `attachment; filename="jitpack-export.json"`)
	json.NewEncoder(w).Encode(export)
}

// handleExportTripCSV streams the flat per-trip packing-list dump
// (NFR-4.5) — deliberately not round-trippable; the form that reads back is
// the portable YAML the app writes (FR-18.3, ADR-025).
func (s *Server) handleExportTripCSV(w http.ResponseWriter, r *http.Request) {
	tripID := r.PathValue(PathTripID)
	items, err := s.store.TripCSVRows(r.Context(), tripID)
	if err != nil {
		writeStoreError(r.Context(), w, err, "could not export this trip")
		return
	}

	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", tripID+".csv"))
	// The status is already sent, so a broken write can only be logged; the client sees a truncated download.
	if err := writeTripCSV(w, items); err != nil {
		logger(r.Context()).Warn("trip csv export cut short", "error", err)
	}
}

// csvFormulaLeads are the first characters a spreadsheet reads as a formula (C9a, OWASP CSV injection).
const csvFormulaLeads = "=+-@\t\r"

// csvCell keeps a value a spreadsheet would evaluate as text, by an apostrophe in front.
func csvCell(v string) string {
	if v != "" && strings.ContainsRune(csvFormulaLeads, rune(v[0])) {
		return "'" + v
	}
	return v
}

// writeTripCSV writes the export's rows and reports the first write that failed.
func writeTripCSV(w io.Writer, items []store.TripCSVRow) error {
	cw := csv.NewWriter(w)
	cw.Write([]string{"item", "category", "quantity", "packed_count", "mode", "traveler", "container"})
	for _, item := range items {
		cw.Write([]string{
			csvCell(item.Name), csvCell(item.Category), strconv.Itoa(item.Quantity), strconv.Itoa(item.PackedCount),
			item.Mode, csvCell(item.Traveler), csvCell(item.Container),
		})
	}
	cw.Flush()
	return cw.Error()
}
