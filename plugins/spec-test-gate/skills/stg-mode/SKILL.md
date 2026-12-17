---
name: stg-mode
description: Inspect, switch, or create custom STG rigor modes (lite, standard, full, or named custom profiles in .agents/stg/modes/).
argument-hint: "[list | <preset|custom-name> | create <name>]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow the core `spec-test-gate` workflow rules and the phase instructions below.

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
     - `lite`: `STG_TEST_LAYERS="L1"`, `STG_QUADRANTS="Q1"`, `STG_TASK_GRANULARITY="coarse"`, `STG_VERIFY_TIMING="end-of-phase"`, `STG_AUDIT_REQUIRED="false"`
     - `standard`: `STG_TEST_LAYERS="L1,L2"`, `STG_QUADRANTS="Q1,Q4"`, `STG_TASK_GRANULARITY="balanced"`, `STG_VERIFY_TIMING="end-of-phase"`, `STG_AUDIT_REQUIRED="false"`
     - `full`: `STG_TEST_LAYERS="L1,L2,L3"`, `STG_QUADRANTS="Q1,Q2,Q3,Q4"`, `STG_TASK_GRANULARITY="atomic"`, `STG_VERIFY_TIMING="end-of-phase"`, `STG_AUDIT_REQUIRED="true"`
   - Scan `.agents/stg/modes/*.env` (if the directory exists) to list all user-defined custom modes.
3. **Action Dispatch:**
   - **No arguments:** Use `UI.AskInteractive` (or numbered menu fallback) to show the currently active mode and let the user pick a preset, pick an existing custom mode, or select `create custom mode`.
   - **`list`:** Display a table of all built-in presets + saved custom modes from `.agents/stg/modes/`, highlighting the currently active `STG_MODE` in `.agents/stg/stack.env`.
   - **`<preset|custom-name>`:**
     - Resolve the mode from built-in presets or `.agents/stg/modes/<name>.env` (reject `custom` because `custom` is reserved for unnamed `stack.env`-only settings). If not found, list available modes and HALT.
     - Update ONLY the mode keys (`STG_MODE`, `STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_VERIFY_TIMING`, `STG_AUDIT_REQUIRED`, and optional `STG_REVIEW_MODE` if defined in the profile) inside `.agents/stg/stack.env`, preserving all command variables. *(Re-running `/stg-mode <preset>` also resyncs `stack.env` after a plugin update changes built-in preset defaults.)*
     - If the profile defines `L3_EXTERNAL_DEPS` or `L3_ALLOW_MUTATION_AUDIT`, apply them to `.agents/stg/layers/l3.env`.
     - Check every newly enabled layer in `STG_TEST_LAYERS`: verify `.agents/stg/layers/l<N>.env` exists and has a non-empty `L<N>_CMD`. If missing or blank, interactively collect that layer's settings via `UI.AskInteractive` (following `/stg-init` Mode C Step 3.2) and save `.agents/stg/layers/l<N>.env`.
   - **`create <name>`:**
     - Validate `<name>` is kebab-case and does NOT collide with reserved names: `lite`, `standard`, `full`, or `custom` (`custom` is reserved for unnamed `stack.env`-only overrides and MUST NOT be used for `.agents/stg/modes/<name>.env`).
     - Ask the user via `UI.AskInteractive` for:
       1. `STG_TEST_LAYERS` (any non-empty subset of `L1`, `L2`, `L3`)
       2. `STG_QUADRANTS` (any non-empty subset of `Q1`, `Q2`, `Q3`, `Q4`)
       3. `STG_TASK_GRANULARITY` (`coarse`, `balanced`, `atomic`)
       4. `STG_VERIFY_TIMING` (`end-of-phase` or `per-task`)
       5. `STG_AUDIT_REQUIRED` (`true` or `false`)
       6. Optional default `STG_REVIEW_MODE` (`gated`, `no-review`, or inherit)
       7. If `L3` is included, optional `L3_EXTERNAL_DEPS` (`mocked` | `live` | `mixed`) and `L3_ALLOW_MUTATION_AUDIT` (suggesting `false` for `live`/`mixed` without locking the user out of `true`)
     - Write `.agents/stg/modes/<name>.env` and ask whether to activate `<name>` immediately in `.agents/stg/stack.env`.
4. **Confirm:**
   - Print the updated active mode summary and note that existing epic queues keep their snapshotted mode unless explicitly updated by the user.

## Platform Capability Binding (Google Antigravity)

- **`UI.AskInteractive`:** Use Google Antigravity's native interactive prompt / confirmation UI when available to present `QUESTION [N]` items and linked `SUGGESTION [N.M]` options. When unavailable, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Dispatch an isolated Antigravity subagent (`test-author`, `implementer`, or `auditor`) with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections. Record its worker ID when returned. If subagents are unavailable or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card for a new session.
- **`Runtime.ResumeSubagent`:** Resume the recorded Antigravity worker for `T-[N]` with ONLY the targeted end-of-phase failure report when supported; otherwise spawn a focused single-task Fix worker (or emit a targeted Fix Handoff Card) carrying ONLY `T-[N]`'s prompt, diff, and exact error output.
- **`Command.Register`:** Phase skills under `plugins/spec-test-gate/skills/<name>/SKILL.md` inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`).
