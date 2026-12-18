---
description: Inspect, switch, or create custom STG rigor modes (lite, standard, full, or named custom profiles in .agents/stg/modes/).
argument-hint: "[list | <preset|custom-name> | create <name>]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Mode (`/stg-mode`)

Inspect, switch, or create named test/task rigor modes stored under `.agents/stg/modes/` and applied to `.agents/stg/stack.env`.

## Syntax

```text
/stg-mode [list | <preset|custom-name> | create <name>]
```

## Steps

1. **Precondition Check:**
   - Verify `.agents/stg/stack.env` exists. If not, HALT and instruct the user to run `/stg-init` first.
   - Conduct all menus and descriptions in the **user's active conversation language** using plain, jargon-free descriptions of behavior (see `docs/configuration.md` for full preset details).
2. **Mode Discovery:**
   - Load built-in presets from `core/manifest.json` (mirrored in `workflow.md` Section 4):
     - `lite`: `STG_TEST_LAYERS="L1"`, `STG_QUADRANTS="Q1"`, `STG_TASK_GRANULARITY="coarse"`, `STG_VERIFY_TIMING="end-of-phase"`, `STG_AUDIT_REQUIRED="false"`
     - `standard`: `STG_TEST_LAYERS="L1,L2"`, `STG_QUADRANTS="Q1,Q4"`, `STG_TASK_GRANULARITY="balanced"`, `STG_VERIFY_TIMING="end-of-phase"`, `STG_AUDIT_REQUIRED="false"`
     - `full`: `STG_TEST_LAYERS="L1,L2,L3"`, `STG_QUADRANTS="Q1,Q2,Q3,Q4"`, `STG_TASK_GRANULARITY="atomic"`, `STG_VERIFY_TIMING="end-of-phase"`, `STG_AUDIT_REQUIRED="true"`
   - Scan `.agents/stg/modes/*.env` (if the directory exists) to list all user-defined custom modes.
3. **Action Dispatch:**
   - **No arguments:** Use `UI.AskInteractive` (or numbered menu fallback) in the user's conversation language to show the currently active mode and let the user:
     - Pick a built-in preset (`lite`, `standard`, `full`) with plain-language descriptions of what each level runs.
     - Pick an existing custom mode from `.agents/stg/modes/`.
     - Select **tweak a specific behavior in plain language** (routes directly to `/stg-config`).
     - Select **create custom reusable mode** (runs `create <name>`).
   - **`list`:** Display a clean table of all built-in presets + saved custom modes from `.agents/stg/modes/`, highlighting the currently active `STG_MODE` in `.agents/stg/stack.env` (plus a short note pointing to `docs/configuration.md` and `/stg-config`).
   - **`<preset|custom-name>`:**
     - Resolve the mode from built-in presets or `.agents/stg/modes/<name>.env` (reject `custom` because `custom` is reserved for unnamed `stack.env`-only settings). If not found, list available modes and HALT.
     - **Override-Only Clean Switch:**
       - If switching to a built-in preset (`lite`, `standard`, `full`): set `STG_MODE="<preset>"` in `.agents/stg/stack.env` and remove any redundant or stale preset keys (`STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_VERIFY_TIMING`, `STG_AUDIT_REQUIRED`) from `stack.env` so it cleanly inherits all preset values directly from `core/manifest.json` / `workflow.md` (preserving all user command variables and non-preset overrides such as `STG_REVIEW_MODE`).
       - If switching to a named custom profile (`.agents/stg/modes/<name>.env`): set `STG_MODE="<name>"` in `.agents/stg/stack.env` and remove any stale mode keys (`STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_VERIFY_TIMING`, `STG_AUDIT_REQUIRED`, plus `STG_REVIEW_MODE` if defined by the profile) from `stack.env` instead of duplicating them — so `stack.env` inherits cleanly from `.agents/stg/modes/<name>.env` and future edits to that profile take effect automatically without being shadowed, while preserving all user command variables.
     - If the profile defines `L3_EXTERNAL_DEPS` or `L3_ALLOW_MUTATION_AUDIT`, apply them to `.agents/stg/layers/l3.env`.
     - Check every newly enabled layer in effective `STG_TEST_LAYERS`: verify `.agents/stg/layers/l<N>.env` exists and has a non-empty `L<N>_CMD`. If missing or blank, auto-inspect the project for suggestions and interactively collect the required layer command via `UI.AskInteractive`, writing a clean override-only `.agents/stg/layers/l<N>.env`.
   - **`create <name>`:**
     - Validate `<name>` is kebab-case and does NOT collide with reserved names: `lite`, `standard`, `full`, or `custom` (`custom` is reserved for unnamed `stack.env`-only overrides and MUST NOT be used for `.agents/stg/modes/<name>.env`).
     - Ask the user via `UI.AskInteractive` (in plain language) for:
       1. `STG_TEST_LAYERS` (any non-empty subset of `L1`, `L2`, `L3`)
       2. `STG_QUADRANTS` (any non-empty subset of `Q1`, `Q2`, `Q3`, `Q4`)
       3. `STG_TASK_GRANULARITY` (`coarse`, `balanced`, `atomic`)
       4. `STG_VERIFY_TIMING` (`end-of-phase` or `per-task`)
       5. `STG_AUDIT_REQUIRED` (`true` or `false`)
       6. Optional default `STG_REVIEW_MODE` (`gated`, `no-review`, or inherit)
       7. If `L3` is included, optional `L3_EXTERNAL_DEPS` (`mocked` | `live` | `mixed`) and `L3_ALLOW_MUTATION_AUDIT` (suggesting `false` for `live`/`mixed` without locking the user out of `true`)
     - Write `.agents/stg/modes/<name>.env` and ask whether to activate `<name>` immediately in `.agents/stg/stack.env`.
4. **Confirm:**
   - Print the updated active mode summary in plain language and note that existing epic queues keep their snapshotted mode unless explicitly updated by the user.

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer the bundled `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch` registered via `.mcp.json` — and chain them inside Claude's programmatic tool calling / code execution environment when available). If the MCP server is not connected, invoke `node "${CLAUDE_PLUGIN_ROOT}/runtime/stg-exec.mjs" <operation> --input '<json>'` via `Bash`. If neither is available or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native `Read`, `Edit`, and `Bash` tools.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
