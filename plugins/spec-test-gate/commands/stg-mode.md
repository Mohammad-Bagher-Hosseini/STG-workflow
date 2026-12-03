---
description: Inspect, switch, or create custom STG test/task rigor modes (lite, standard, full, or named custom profiles in .agents/stg/modes/).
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
2. **Mode Discovery:**
   - Load built-in presets from `core/manifest.json`:
     - `lite`: `STG_TEST_LAYERS="L1"`, `STG_QUADRANTS="Q1"`, `STG_TASK_GRANULARITY="coarse"`, `STG_AUDIT_REQUIRED="false"`
     - `standard`: `STG_TEST_LAYERS="L1,L2"`, `STG_QUADRANTS="Q1,Q4"`, `STG_TASK_GRANULARITY="balanced"`, `STG_AUDIT_REQUIRED="false"`
     - `full`: `STG_TEST_LAYERS="L1,L2,L3"`, `STG_QUADRANTS="Q1,Q2,Q3,Q4"`, `STG_TASK_GRANULARITY="atomic"`, `STG_AUDIT_REQUIRED="true"`
   - Scan `.agents/stg/modes/*.env` (if the directory exists) to list all user-defined custom modes.
3. **Action Dispatch:**
   - **No arguments:** Use `UI.AskInteractive` (or numbered menu fallback) to show the currently active mode and let the user pick a preset, pick an existing custom mode, or select `create custom mode`.
   - **`list`:** Display a table of all built-in presets + saved custom modes from `.agents/stg/modes/`, highlighting the currently active `STG_MODE` in `.agents/stg/stack.env`.
   - **`<preset|custom-name>`:**
     - Resolve the mode from built-in presets or `.agents/stg/modes/<name>.env`. If not found, list available modes and HALT.
     - Update ONLY the mode keys (`STG_MODE`, `STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_AUDIT_REQUIRED`, and optional `STG_REVIEW_MODE` if defined in the profile) inside `.agents/stg/stack.env`, preserving all command variables.
     - Check whether every newly enabled layer in `STG_TEST_LAYERS` has a non-empty command (`L1_UNIT_TEST_CMD`, `L2_API_TEST_CMD`, `L3_E2E_TEST_CMD`) in `.agents/stg/stack.env`. If any active layer command is missing, ask the user for it via `UI.AskInteractive` and save it into `.agents/stg/stack.env`.
   - **`create <name>`:**
     - Validate `<name>` is kebab-case and does not collide with `lite`, `standard`, or `full`.
     - Ask the user via `UI.AskInteractive` for:
       1. `STG_TEST_LAYERS` (any non-empty subset of `L1`, `L2`, `L3`)
       2. `STG_QUADRANTS` (any non-empty subset of `Q1`, `Q2`, `Q3`, `Q4`)
       3. `STG_TASK_GRANULARITY` (`coarse`, `balanced`, `atomic`)
       4. `STG_AUDIT_REQUIRED` (`true` or `false`)
       5. Optional default `STG_REVIEW_MODE` (`gated` or `no-review`, or inherit from `stack.env`)
     - Write `.agents/stg/modes/<name>.env` and ask whether to activate `<name>` immediately in `.agents/stg/stack.env`.
4. **Confirm:**
   - Print the updated active mode summary and note that existing epic queues keep their snapshotted mode unless explicitly updated by the user.

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md` and relevant `.agents/stg/stack.env` commands — zero Phase 0 transcript. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
