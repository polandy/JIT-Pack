# Print-scan

Photographing a printed packing list to tick its rows: the concept, its build slices and the measured reference.
Nothing of it is built. The screens are in [`../mockups/print-scan/index.html`](../mockups/print-scan/index.html).

- [`concept.md`](concept.md) — the decisions, the sheet format, the reading rules and the measurement.
- [`slices.md`](slices.md) — the build slices S0 to S11.
- [`testsheet.pdf`](testsheet.pdf) — the test sheet, printed at 100 % to check the reader by hand.
- [`reference/read.py`](reference/read.py) — the measured reference reader.
- [`reference/sheet.py`](reference/sheet.py) — the reference sheet format and layout.

The Python files are the reference the TypeScript reader is ported from; CI never runs them.

The fixtures are test data in [`../../client/src/domain/scan/__fixtures__/`](../../client/src/domain/scan/__fixtures__):
`testsheet.json`, and in `photos/` the 30 simulated photos, each `NNN.jpg` beside its `NNN.json`, with `index.json`
saying why each was chosen. `concept.md` and `slices.md` were written outside the repository: where they say
`print-scan-concept.md` they mean `concept.md`, and `fixtures/` is the directory above.
