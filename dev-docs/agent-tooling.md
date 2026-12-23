# Agent tooling — one configuration, two CLIs

JIT-Pack is developed with agent CLIs, and two of them are supported: **Claude Code** and
**GitHub Copilot CLI**. The rule is that the *configuration* is written once and both read it —
there is no Copilot copy of a Claude document that can drift, for the same reason there is no second
copy of the schema (ADR-067) or of the wire contract (ADR-026).

What follows is what each tool actually reads, verified by running it rather than by reading its
documentation — the two disagreed on one point that mattered, and the disagreement is the whole
reason this file exists.

## What is shared, and by what mechanism

| Thing | Lives in | Claude Code | Copilot CLI |
|---|---|---|---|
| Orientation + invariants | `CLAUDE.md` | loaded automatically | loaded automatically |
| Subtree detail of the invariants | `client/CLAUDE.md`, `internal/CLAUDE.md` | loaded when a file below is read | not verified — the root `CLAUDE.md` names both, so they are read on demand at worst |
| Instruction pointer for other surfaces | `.github/copilot-instructions.md` | not read | loaded (also the cloud agent and code review) |
| Coding principles, specs, ADRs | `dev-docs/` | read on demand | read on demand |
| Skills | `.claude/skills/*/SKILL.md` | project skills | project skills (`.claude/skills/` is a discovery path) |
| Slash commands | `.claude/commands/*.md` | `/next`, `/review`, `/status` | surfaced as project skills under the same names |
| Formatting on edit | `.claude/hooks/format-file.sh` | `PostToolUse` from the `.claude` settings | same file, same settings — see below |
| Migrations speed bump | **None (ADR-067).** A schema change *owes* a migration, so there is no `deny` rule and no Copilot hook; what holds the pair together is the chain gate in `internal/store` (`TestSchemaChain_EndsWhereSchemaSQLDoes`). | — |

`.github/copilot-instructions.md` is deliberately a **pointer, not a second orientation document**.
It exists because the cloud agent and code review do not read `CLAUDE.md`, and it says three things
and then names the file that says the rest. If it ever starts explaining the project, it has become
the copy this layout is meant to avoid.

## The one place the two tools genuinely differ

Copilot CLI reads the cross-tool `.claude/settings.json` for its inline `hooks` block, so a hook
declared for Claude Code fires under both. **The payload is not the same, though**, and the
difference is silent:

| | Claude Code | Copilot CLI |
|---|---|---|
| Edited file, in the `PostToolUse` payload | `tool_input.file_path` | `tool_input.path` |
| Repository root in the environment | `CLAUDE_PROJECT_DIR` | not set |

`format-file.sh` therefore reads either spelling, normalises a relative path against the repository
root and derives that root with `git rev-parse` when the variable is unset. A hook that read only
`file_path` and branched on `$CLAUDE_PROJECT_DIR` would find both empty under Copilot and exit 0
having formatted nothing — a green, quiet, entirely inert hook, whose only symptom is a `format` job
failing on a branch days later.

**The general rule this leaves behind:** a hook shared by both tools reads both spellings of the
edited path, tolerates either an absolute or a repository-relative filename and never depends on
`CLAUDE_PROJECT_DIR` being set. A hook that assumes one tool's payload does not fail — it does
nothing, which is worse.

The one hook that exists is `.claude/hooks/format-file.sh`, a `PostToolUse` hook declared in
`.claude/settings.json`.

## Adding a tool-specific setting

Prefer the shared file. When something genuinely has no cross-tool home:

- **Claude-only** → `.claude/settings.json` (committed).
- **Copilot-only** → a hook file in Copilot's own folder under `.github`; the repository holds none today.
- **Either way, add a row to the table above.** A tool-specific setting that nobody records becomes
  a behaviour difference somebody debugs twice.
