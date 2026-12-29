# What's new after a release

After an update each person sees once what is new. The text is `whatsnew.md` at the repository root and ships
inside the release. Writing it is the `whatsnew` skill's job (`.claude/skills/whatsnew/SKILL.md`).

The screen is G-25 (`dev-docs/ui-spec/global-patterns.md`), its requirement FR-19.13.

## Format

```markdown
# What's new
languages: de, en
since: 0.37.1

## 0.38.0
### de
- **Reiseziel wählen.** Du wählst den Ort jetzt beim Anlegen. `Reisen > eine Reise`
### en
- **Pick a destination.** You choose the place while creating the trip. `Trips > a trip`

## 0.37.1
nothing visible: server clean-up only
```

- The header names the app's languages and `since`, the first version that owes a section.
- Sections are `## <version>`, newest first. At most one lies above the released version: the pending one.
- A section holds one `### <language>` block per language, each with the same 1 to 5 points, or the single line
  `nothing visible: <reason>`.
- A point is one line: bold "what you can do now", one sentence, the place in backticks. At most 160 characters
  before the place. The place uses the app's own labels joined by ` > `, or `everywhere` (`überall`). No links, no
  issue numbers, no other Markdown.
- The check refuses a bare domain only with a common ending (`.com`, `.de` and the like), and does not count
  sentences: "one sentence" rests on the writer and the review.
- The file keeps the 20 newest sections.

`client/src/domain/whatsNew.ts` is the one parser, for the app and the check. It imports nothing, so that Node can
load it from `scripts/whatsnew-gate.mjs`.

## Rules the check holds

| Rule | Refused |
|---|---|
| R1 | a breach of the grammar above, a missing language, unequal point counts |
| R2 | sections out of order or twice, more than one above the released version, a released version that is not x.y.z |
| R3 | a released section naming a version `CHANGELOG.md` does not have |
| R4 | no changelog section for the released version; from `since` on: it has `### Features` and no section here |
| R5 | against the base: a released section changed or added, `since` raised, or a released section deleted other than the oldest while 20 stay |

A release with only fixes or dependency bumps has no Features and owes nothing. A release pull request is the
first tree that carries its version, so R4 turns it red there.

## Where the check runs

- Locally: `make whatsnew`, part of `make ci`, with `--base origin/main` (compared at the merge base).
- In CI: the `client-test` job's `npx vitest run`, through `client/src/domain/__tests__/whatsNewGate.spec.ts`,
  which runs the check and the check's own tests. It runs **without R5**: that job's checkout holds no base commit.
  R5 rests on the local run and on the review.

## What the app does

`whatsNewNotice(file, running, seen)` decides it; the seen version is kept per device and per account.

- Nothing seen yet (first use, and everybody at the release that brings the screen): nothing is shown and the
  running version is stored.
- Seen older than running: the sections above seen, up to running, that have points; newest first, at most three
  versions of at most three points each. The full list, reached from the version number, holds the rest.
- Seen equal or newer (same version, a rollback): nothing, and the stored version stays.
- A version with no section, or `nothing visible`, adds nothing; skipped versions that have points still show.
  Sections above the running version are ignored.
- With something to show, the version is stored when the person closes the notice or opens the full list, not
  when it is drawn. With nothing to show it is stored at once.
- A file the parser cannot read, or a build without a version, shows and stores nothing.

The seen version is `localStorage['jitpack_whatsnew_seen']`, one per account (ADR-117).

The build writes the version and the text into a data block of `index.html` (`vite.config.ts`, read by
`client/src/lib/release.ts`), so a browser test sets both by serving another block (`e2e/helpers/whatsNew.ts`). The
root `Dockerfile`'s client stage copies `whatsnew.md` for it, and `.dockerignore` lets that one Markdown file through.
