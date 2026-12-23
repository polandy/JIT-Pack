# Print-scan: build slices

Read `print-scan-concept.md` first; section numbers (§) below refer to it. Everything is settled there; a slice that
finds a gap decides nothing itself but stops and reports it.

Rules for every slice: test first (the failing test is the first commit of the slice); at most 8 files and about 400
changed lines; the repository's verification command green before finishing; no new dependency beyond the one named in
S6; no file outside the listed ones except generated files. Pure rules go to the client's domain layer and import
nothing from the UI framework; canvas and file handling go to the client's library layer.

Fixtures: the folder `fixtures/` beside this file holds everything the tests below take "from the bench":
`testsheet.json` (the test sheet's payload as hex, its header fields and the golden layout in millimetres) and
`photos/` (30 simulated photos at 1512 × 2016 with, per photo, the truth, the code's payload and corner points, and the
bench's reading: status, state and reason per box, strike-through, written lines, ring count and residuals;
`index.json` says why each photo was chosen). A slice copies what it needs into the repository's test fixtures.

Order: S0 is documents. S1 and S2 are shared with the print feature (F1) and must exist before F1 renders a sheet: F1
draws rings, code and rows **from the layout function of S2**, never from its own positions. S3–S8 need no server.
S9–S11 add the reading aid and can ship later without touching S1–S8.

| Slice | Content | Depends on | Model |
|---|---|---|---|
| S0 | spec documents | — | Fable 5.2 |
| S1 | sheet code: encode, decode | S0 | Sonnet 5.6 |
| S2 | sheet layout and paging | S1 | Sonnet 5.6 |
| S3 | reader: rings, homography, straightening | S2 | Opus 5.6 |
| S4 | reader: boxes, strike-through, written lines, refusals | S3 | Opus 5.6 |
| S5 | matching and proposal | S1 | Sonnet 5.6 |
| S6 | photo to pixels, code decoding, cut-outs | S4 | Sonnet 5.6 |
| S7 | screens: entry, capture, reading, refusals | S6 | Sonnet 5.6 |
| S8 | screens: proposal, apply, undo; end-to-end case; user docs | S5, S7 | Opus 5.6 |
| S9 | server: model client and queue | S0 | Sonnet 5.6 |
| S10 | server: route, settings, capability | S9 | Sonnet 5.6 |
| S11 | client: reading aid in the proposal | S8, S10 | Sonnet 5.6 |

Haiku 5.5 is recommended for no slice: each one either ports numeric rules where one wrong sign yields a wrong tick,
or touches authorisation.

---

## S0 — Spec documents

**Model: Fable 5.2.** It is the one slice that writes requirements; a mistake here is copied into eleven others.

Files (documents only): a new section in the product requirements for print-scan; one decision record "ticks by
geometry, model as reading aid only" (options a/b/c, the measured numbers of §13, the cost: a fixed grid and a second
reading path); the screen spec for the scan screens; the UI test spec with the case ids used in S7, S8, S11; the
glossary entries *sheet*, *sheet code*, *ring*, *reading*, *proposal*, *cut-out*, *written line*; a line in the
backlog's standing decisions: "a language model is used by print-scan only; no other assistant feature".

Content comes from the concept unchanged: §3 as the format spec, §4 as the mark rules, §6 as the matching table, §12
as the failure table. Requirement ids are assigned here and used by every later slice.

Done when: the document gates pass, and every row of the tables in §6 and §12 has a requirement or case id.

## S1 — Sheet code

**Model: Sonnet 5.6.** A byte format with an exact table; nothing to judge.

Files: `domain/sheet/code.ts`, its test.

- `encodeSheet(sheet): Uint8Array` and `decodeSheet(bytes): Sheet` per §3.2.
  `Sheet = {layout, tripTag, rev, day, page, pages, idLen, tokens}`;
  `Token = {kind:"heading"} | {kind:"break"} | {kind:"write"} | {kind:"row", person:boolean, boxes:{id:Uint8Array,
  qty?:number}[]}`.
- `tripTagOf(tripId)`, `rowIdOf(rowId, idLen)` (last bytes of the hex id, dashes removed), `idLenFor(rowIds)` (smallest
  3–8 without a clash; throws above 8).
- `decodeSheet` throws a typed error with a reason: `not-a-sheet`, `unknown-layout`, `truncated`.

Tests first: round trip of the test sheet's payload (193 bytes, `fixtures/testsheet.json`); each
refusal; a row with 15 boxes; quantities 1 and 255; `idLenFor` growing from 3 to 4 on a clash; both id shapes (with and
without dashes).

## S2 — Sheet layout and paging

**Model: Sonnet 5.6.** Arithmetic on a fixed grid with golden values.

Files: `domain/sheet/layout.ts`, its test, a constants block for the numbers of §3.1 and §3.3.

- `layoutSheet(tokens): Element[]` returns positions in millimetres for headings, rows (label span, boxes), write-in
  lines; throws `overflow` when a row leaves the column.
- `paginate(groups, idLen): Token[][]` fills pages under both limits of §3.3 (grid, 316 token bytes), keeps a group's
  heading with its first row, puts the four write-in lines at the end of the last page.
- Exports `RINGS`, `CODE_BOX`, `PAGE`.

Tests first: golden positions for the test sheet (`elements_mm` in `fixtures/testsheet.json`); a column break; a group
that
does not fit the rest of a column; the byte cap forcing a break before the grid is full (25 four-person rows); a
per-person row with 1, 3 and 4 boxes.

## S3 — Reader: rings and straightening

**Model: Opus 5.6.** A numeric port (homography, least squares, outlier rejection); small errors pass casual tests
and surface as wrong ticks later.

Files: `domain/scan/geometry.ts`, `domain/scan/pixels.ts` (the `{data, width, height}` grey image type, bilinear
sampling, box sums), tests for both, fixture pictures.

- `findRings(gray, codeCorners)`: candidates by the radial profile black–white–black; candidates inside the code area
  are dropped; a ring partly outside the picture is clipped, not skipped.
- `straighten(gray, codeCorners)`: a similarity from the code tells which ring is which; a homography by least
  squares over all rings found; drop-one refit; returns the matrix, the number of rings, the residual and the code's
  offset, or a refusal `no-marks` (fewer than 5 rings within 2.0 mm) or `warped` (code more than 2.0 mm off).
- `warp(gray, H)` to 10 px/mm with a mask of the pixels that exist in the photo.

Tests first, on 7 fixtures (the code corners are part of each fixture, so this slice needs no decoder): 001
(ordinary); 052 and 058 (a ring covered by a thumb: 5 rings, accepted); 051 (cut corner, refused `no-marks`); 056 (two
sheets in one picture, refused); **008 and 009, the dotted cloth** (accepted, residual below 2.0 mm, no cloth dot
chosen as a ring). Ring count and residual must match `bench_reading` within 0.3 mm. Assert the residual and, for
accepted photos, that four known box corners
land within 0.5 mm of their printed place.

## S4 — Reader: boxes, strike-through, written lines

**Model: Opus 5.6.** The slice that carries the promise "0 wrong ticks"; it must reproduce the bench on fixtures and
needs judgement when a ported number disagrees by a rounding.

Files: `domain/scan/classify.ts`, `domain/scan/read.ts`, tests, the remaining fixtures (all 30 are used).

- Paper-white normalisation, ink threshold, removal of long lines and ring areas, frame lock, the measures and the
  seven rules of §4.3 with exactly those numbers, strike-through and written-line detection, the page-level refusals
  of §5 steps 5 and 7.
- `readSheet(gray, codeCorners, sheet): Reading` with
  `Reading = {status, rows:[{boxes:[{state, why}], strike}], writes:[{written, box}], crops}`; `crops` are rectangles in
  millimetres for every row and write-in line.

Tests first: the fixture suite of §15. **First assertion: 0 boxes read as ticked whose truth is not ticked, summed
over all fixtures.** Then the status of each fixture equals `bench_reading.status` (present: ok, dark, no_marks,
not_flat; a photo with `no_code` is given to the reader without corners and must be refused); then ceilings per
fixture: missed ticks 0, unsure at most the bench's count plus 2, no strike-through read as "yes" where the truth has
none. Named fixtures: 002 and 004 (a handwritten number beside the box: unsure "beside", never ticked), 007 (faint
pencil), 055 (a deep fold, accepted) and 062 (a fold, refused `not_flat`), 050 and 060 (dark).

If a fixture cannot be brought to the bench's result, the slice reports the fixture and the measure; it does not move
a threshold.

## S5 — Matching and proposal

**Model: Sonnet 5.6.** One table (§6) turned into one function with one test per row.

Files: `domain/scan/propose.ts`, its test.

- `propose(sheet, reading, rowsNow, pagesSeen): Proposal` with the lists *ticks*, *unsure* (kind, choices), *added*
  (line number, deterministic id, ticked), *changed* (reason, row or cut-out), and the counts of empty and void boxes.
- `resolve(proposal, answers, rowsNow): Change[]`: recomputed against the rows of the moment (§7); a `Change` is
  `{row, packedCount}`, `{row, notNeeded:true}` or `{add:{id, name, packed}}`.
- `writtenLineId(tripTag, rev, page, line)` per §6.

Tests first: one case per row of the table in §6; quantity formula at the edges (printed 2 now 1, printed 2 now 3 with
1 packed); an unanswered unsure reading yields no change; applying the result and proposing again yields an empty
change list; an empty box on a packed row yields nothing; a row marked not needed on the phone ignores a paper tick.

## S6 — Photo to pixels

**Model: Sonnet 5.6.** Glue with one dependency and a lazy import, following the map library's precedent.

Files: `lib/scanImage.ts`, `lib/sheetCode.ts`, tests, the dependency manifest and lockfile.

- New dependency: `qr`, exact version, with the one-line justification "QR decode and encode for the photographable
  sheet; 19 kB + 7 kB gzip, no transitive dependencies". Imported only inside `lib/sheetCode.ts`, which is itself
  imported dynamically.
- `loadPhoto(file)`: decode, cap the long side at 2400 px, return the grey image and a handle for cutting.
- `findSheetCode(gray)`: bytes and corner points, trying the full image and then the four quadrants at double scale.
- `cutOut(handle, H, rectMm)`: a straightened JPEG of one row (for the cards and for S11), at most 1200 × 200 px.

Tests first: the code of three fixtures decodes to the expected bytes; a photo without a code returns none; a
non-image file is refused with a typed error; the cut-out of a known row has the expected size. The size gate of the
entry chunk must not move.

## S7 — Screens: entry, capture, reading, refusals

**Model: Sonnet 5.6.** Screens from a finished mockup and a finished failure table.

Files: the scan page, the composable holding the flow state, the overflow-menu entry on the packing list, the route,
both message catalogues, one Playwright file.

- Menu entry "photograph sheet" on the packing list in all three modes.
- Capture: two file inputs (camera, picture). Reading: the steps as a live region. One refusal screen parameterised
  by the reason, with the texts of §12, each saying that nothing was changed.
- The flow state machine is a pure function in the composable's module: `idle → reading → refused(reason) | proposal`.

Tests first: the state machine per refusal; Playwright cases (ids from S0): the entry opens the screen; a blurred
fixture ends on the refusal with its text and the list is unchanged (assert the packed count before and after); a
fixture of another trip names that trip. Shots at 390 px in both themes for the maintainer before the cases are final.

## S8 — Screens: proposal, apply, undo

**Model: Opus 5.6.** The slice where a mistake changes a family's list: batching, undo against concurrent changes,
and the busiest screen.

Files: the proposal component, the unsure-card component, the apply/undo functions in the packing actions module,
tests, the Playwright file from S7, the user manual page.

- The proposal per §7 in the order given there; cards with cut-out and choices, none pre-selected.
- `applyScan(changes)`: one call of the write funnel using the existing mutations for "complete", "packed count",
  "not needed" and the ad-hoc row insert; armed with the existing one-step undo. Undo restores state, packed count and
  quantity of the touched rows, deletes added rows, skips rows whose clock is newer than the scan's and reports them.

Tests first: the batch for a mixed proposal is exactly the expected list of mutations; undo restores the exact prior
rows; undo skips a row changed afterwards and the toast says so; a second apply of the same reading writes nothing.
Playwright: a fixture photo → proposal → answer one unsure card → apply → the list shows the ticks → undo → the list
is as before; the same in the local project. User manual: how to print, mark and photograph; the rules of §4.1; what
is not supported.

## S9 — Server: model client and queue

**Model: Sonnet 5.6.** A small HTTP client with a fake on the other side; the rules are a table (§9).

Files: a new package for the reading aid (imports nothing internal; the dependency-direction test gains this line),
with client, queue, tests.

- `Reader.Read(ctx, kind, max, jpeg) (Result, error)` for both API shapes of §9, with the prompts and schemas given
  there; validation per "Validating the answer".
- A queue with one call in flight and four waiting; a full queue returns a typed error; the deadline covers waiting.
- An own HTTP client: the configured URL only, no redirects, private addresses allowed.

Tests first, against a fake model server: each row of the answer table in §15 (valid, wrong schema, over-long text,
control characters, number out of range, an instruction as text → returned as plain text of at most 60 characters,
connection refused); the deadline through an injected clock; the queue through a channel the test releases. No sleep.

## S10 — Server: route, settings, capability

**Model: Sonnet 5.6.** Follows the existing pattern of an optional, configured capability.

Files: configuration (the five settings of §9), the route handler and its wire types, the instance-configuration
field, tests, the operator documentation page; then the wire generation.

- `POST /api/v1/trips/{id}/scan/read` per §9: membership check, limits, decode and re-encode of every image, the
  status codes listed there; under the long-transfer timeout.
- Logging per §10; a test asserts that neither image bytes nor the text read appear in the log output.

Tests first: 501 unconfigured; a non-member gets the answer of an unknown trip; 13 cut-outs, an oversized image and a
non-JPEG are refused; results come back in request order; 429 from a full queue; a URL without a model name refuses
to start. Operator page: the settings, what is sent to the model, what is not stored.

## S11 — Client: reading aid

**Model: Sonnet 5.6.** Wiring a finished route into finished cards.

Files: the composable from S7, the unsure-card and proposal components, the API call, the capability check, tests,
the Playwright file.

- When the capability is set and the reading has written lines or numbers: send the cut-outs after the proposal is
  shown; cards show "reading…" until the answer; the text fills the editable field, the number becomes the first
  choice. Failure or timeout: the notice of §12 with "try again"; fields stay empty.
- Without the capability, offline or in Local mode nothing is sent and no notice is shown.

Tests first: with the capability off no request is made; an answer fills the field but applies nothing until
accepted; an unreadable answer leaves the field empty; 503 shows the notice and the tick proposal stays usable.
Playwright: one case with the route answered by the test server's fake, one with the route failing.

---

## After the slices

One manual check that no slice can automate (§14): print the test sheet at 100 %, mark it by hand with three pens,
photograph it with at least two phones in kitchen light and by a window, and compare each reading with the paper.
Any wrong tick becomes a fixture in S4 before release.
