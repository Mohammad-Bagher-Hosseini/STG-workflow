---
description: Interactively configure, inspect (--check), or non-destructively migrate (--migrate) .agents/stg/ config, layer files, manifest, and .gitignore.
argument-hint: "[--check | --migrate | --force]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Init (`/stg-init`)

Configure, inspect (`--check`), or non-destructively migrate (`--migrate`) STG project state under `.agents/stg/` in the CURRENT target project directory — **100% inside the host harness (zero terminal commands required)**. There are **NO hardcoded framework templates**.

## Syntax

```text
/stg-init [--check | --migrate | --force]
```

## Scope Guard & Zero-Terminal Contract

- Run ONLY inside a target project repository, never inside `STG-workflow`.
- Perform ALL checks, directory/file writes, non-destructive `.env` migrations, `.stg-manifest.json` updates, and `.gitignore` managed-block upserts directly via the harness's native file tools. NEVER tell the user to open a terminal or run `node`/`npx` scripts.
- Write ONLY under `.agents/stg/` plus the idempotent STG managed block inside `.gitignore` (for `.agents/stg/reports/`).
- Never copy plugin files into the project and never touch `AGENTS.md`.

## Mode A — Read-Only Health Check & Dry-Run (`/stg-init --check`)

When `--check` is passed, **DO NOT modify or create any file**. Inspect the project and output a concise status report:

1. **Manifest Check (`.agents/stg/.stg-manifest.json`):**
   - Report whether it exists and compare `stg_version` / `schema_version` against the active plugin core (`v2.1.1`, `schema_version: 2`).
2. **Global Config & Preset Drift Check (`.agents/stg/stack.env`):**
   - Report active `STG_MODE`, `STG_TEST_LAYERS`, `STG_REVIEW_MODE`, `STG_VERIFY_TIMING`, and any missing keys compared to `templates/stack.env.template` (flag any legacy v2.0 keys such as `L1_UNIT_TEST_CMD`, `L2_API_TEST_CMD`, `L3_E2E_TEST_CMD`, `MIGRATION_CMD` that can be migrated cleanly into `layers/`).
   - **Preset Drift Detection:** If `STG_MODE` is a built-in preset (`lite`, `standard`, or `full`), compare `STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_VERIFY_TIMING`, and `STG_AUDIT_REQUIRED` in `.agents/stg/stack.env` against the active plugin's built-in preset table. If any key differs, flag status **`DRIFT`** listing exact `current` vs. `preset` values.
3. **Active Layer Configs (`.agents/stg/layers/{l1,l2,l3}.env`):**
   - For every layer listed in `STG_TEST_LAYERS`, check that `l<N>.env` exists, its `L<N>_CMD` is non-empty, and no schema keys are missing compared to `templates/layers/l<N>.env.template`. Report `L<N>_RUNTIME`, `L<N>_REPORT_MODE`, and effective verify timing.
4. **Testing Rules & `.gitignore`:**
   - Check whether `.agents/stg/test-rules.md` exists.
   - Check whether `.gitignore` contains the managed block `# >>> STG-WORKFLOW MANAGED START` ... `# <<< STG-WORKFLOW MANAGED END` ignoring `.agents/stg/reports/`.
5. **Actionable Next Step (`UI.AskInteractive`):**
   - Print a clean summary table (`OK` | `MISSING` | `MIGRATE` | `DRIFT` | `WARN`).
   - If everything is healthy, confirm `STG v2.1.1 project state is up-to-date and ready.` and stop.
   - If anything is missing, outdated, or drifted, offer via `UI.AskInteractive` (or numbered choices) to run `/stg-init --migrate` (non-destructive) or `/stg-init` (full setup) — and **HALT** without changing files until the user confirms.

## Mode B — Idempotent Non-Destructive Migration (`/stg-init --migrate`)

When `--migrate` is passed (or selected interactively on an existing project), preserve 100% of existing user values while bringing `.agents/stg/` up to current schema (`v2.1.1`, `schema_version: 2`):

1. **Key-Preserving `.env` Merge:**
   - Never overwrite any existing non-empty key in `.agents/stg/stack.env` or `.agents/stg/layers/l*.env`.
   - Append only missing keys from `templates/stack.env.template` and `templates/layers/l*.env.template` with their documented comments and default values.
   - If legacy v2.0 keys exist in `stack.env` (`L1_UNIT_TEST_CMD`, `L2_API_TEST_CMD`, `L3_E2E_TEST_CMD`, `MIGRATION_CMD`), copy their values into the corresponding empty fields (`L1_CMD`, `L2_CMD`, `L3_CMD`, `L2_PREPARE_CMD`) in `.agents/stg/layers/l*.env` without deleting anything from `stack.env`.
2. **Interactive Preset Drift Resolution (No Silent Overwrites):**
   - If `STG_MODE` in `.agents/stg/stack.env` is a built-in preset (`lite`, `standard`, or `full`) and any mode key differs from the active plugin's preset definition, show the exact key diff (`current` vs. `updated preset`) and ask via `UI.AskInteractive`:
     1. **Sync to updated preset:** update ONLY the drifted mode keys in `.agents/stg/stack.env` to match the current plugin preset (preserving all commands and layer configs).
     2. **Keep current values as `custom`:** preserve every existing value and set `STG_MODE="custom"` (stack.env-only).
     3. **Keep current values as a named profile:** save them to `.agents/stg/modes/<name>.env` (rejecting reserved names `lite`, `standard`, `full`, `custom`) and set `STG_MODE="<name>"`.
3. **Ensure Supporting Files (Non-Destructive):**
   - Create `.agents/stg/test-rules.md` from `templates/test-rules.md.template` ONLY if missing.
   - Ensure `.agents/stg/modes/` and (when any layer uses `file` report mode) `.agents/stg/reports/{l1,l2,l3}/` exist.
4. **Update Manifest & Managed `.gitignore` Block:**
   - Perform Step 4 of Mode C below (idempotent `.stg-manifest.json` + `.gitignore` managed block).
5. **Prompt Only for Missing Required Layer Commands:**
   - If any active layer in `STG_TEST_LAYERS` still has a blank `L<N>_CMD`, ask ONLY for those missing values via `UI.AskInteractive` and save them.
6. **Report:** Print exact per-file status (`UNCHANGED` | `MIGRATED` | `CREATED`) so repeated runs are cleanly idempotent.

## Mode C — Interactive Setup (`/stg-init` or `/stg-init --force`)

1. **Existing Config Check:**
   - If `.agents/stg/stack.env` already exists and `--force` is absent:
     - Run Mode A's inspection first and show the current status.
     - If schema/manifest is outdated, missing keys, or preset drift is detected, offer via `UI.AskInteractive`:
       1. Run non-destructive migration (`/stg-init --migrate`, preserves all values and resolves any preset drift interactively).
       2. Re-initialize from scratch (`/stg-init --force`).
       3. Keep current config unchanged and stop.
     - If already up-to-date, show current config and **HALT** (reminding the user they can use `/stg-mode` to switch modes or `/stg-init --force` to overwrite).
2. **Light Project Inspection (Suggestions Only):**
   - Quickly inspect top-level project files (e.g., `go.mod`, `package.json`, `pyproject.toml`, `Makefile`, `docker-compose.yml`, `bruno.json`) purely to propose sensible default options. NEVER write config files without asking the user first.
3. **Interactive Variable Collection (`UI.AskInteractive`):**
   - Collect settings in concise logical rounds using `UI.AskInteractive` (or numbered `QUESTION [N]` / `SUGGESTION [N.M]` fallback):
     1. **Global Mode, Review & Verification Policy (`.agents/stg/stack.env`):**
        - `STG_MODE`: Choose a preset (`lite`, `standard`, `full`) or `custom` (if `custom`, also ask `STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_AUDIT_REQUIRED`, and optionally offer to either keep in `stack.env` only (`STG_MODE="custom"`) OR save as a reusable named profile under `.agents/stg/modes/<name>.env` — rejecting reserved names `lite`, `standard`, `full`, and `custom`).
        - `STG_REVIEW_MODE`: `gated` (human review HALT per task) or `no-review` (continuous queue).
        - `STG_VERIFY_TIMING`: `end-of-phase` (default — no intermediate builds/tests between tasks; verify once at phase end) or `per-task` (verify after each task).
        - `STG_SUBAGENT_MODE`: `auto` (use subagents when supported else fresh-session handoff), `force-subagent`, or `fresh-session`.
     2. **Per-Layer Configs (ask ONLY for layers active in `STG_TEST_LAYERS`):**
        - **If `L1` (Unit) is active -> `.agents/stg/layers/l1.env`:**
          - `L1_SCOPE` (suggest default pure unit philosophy), `L1_RUNTIME` (`local` | `docker`), `L1_EXEC_PREFIX` (only if `docker`), `L1_TOOL`, `L1_DIR`, `L1_CMD`, optional `L1_TARGET_CMD`, `L1_REPORT_MODE` (`terminal-auto` | `terminal-manual` | `file`), `L1_REPORT_DIR` (only if `file`), and optional `L1_VERIFY_TIMING` (`inherit` | `end-of-phase` | `per-task`).
        - **If `L2` (Integration) is active -> `.agents/stg/layers/l2.env`:**
          - `L2_SCOPE` (e.g., repository + real DB or in-process wiring), `L2_RUNTIME` (`in-process` | `local` | `docker` | `hybrid`), `L2_EXEC_PREFIX` (if needed), `L2_TOOL`, `L2_DIR`, `L2_CMD`, optional `L2_TARGET_CMD`.
          - Ask `L2_ENV_UP_CMD`, `L2_HEALTHCHECK_CMD`, `L2_PREPARE_CMD`, `L2_ENV_DOWN_CMD`, `L2_ENV_LIFECYCLE` (`per-run` | `per-task` | `manual`) ONLY when `L2_RUNTIME` is not `in-process` (skip lifecycle questions cleanly for `in-process`).
          - Ask `L2_REPORT_MODE` (`terminal-auto` | `terminal-manual` | `file`), `L2_REPORT_DIR` (if `file`), and optional `L2_VERIFY_TIMING` (`inherit` | `end-of-phase` | `per-task`).
        - **If `L3` (System / Acceptance) is active -> `.agents/stg/layers/l3.env`:**
          - `L3_SCOPE` (e.g., black-box Bruno HTTP/gRPC against Dockerized backend, or Playwright E2E), `L3_RUNTIME` (`local` | `docker` | `remote`), `L3_EXEC_PREFIX` (if needed), `L3_TOOL`, `L3_DIR`, `L3_CMD`, optional `L3_TARGET_CMD`.
          - `L3_EXTERNAL_DEPS`: `mocked` (System test), `live` (Acceptance test), or `mixed` (System + Acceptance).
          - If `live` or `mixed`: ask optional `L3_EXTERNAL_ENV_FILE` (path to gitignored env file; never store secrets in `l3.env`), and **interactively suggest** `L3_ALLOW_MUTATION_AUDIT="false"` while letting the user freely pick `"true"` (e.g., for local external stacks or non-sensitive staging).
          - Ask `L3_ENV_UP_CMD`, `L3_HEALTHCHECK_CMD`, `L3_PREPARE_CMD`, `L3_ENV_DOWN_CMD`, `L3_ENV_LIFECYCLE` (`per-run` | `per-task` | `manual`) when `L3_RUNTIME` manages an environment.
          - Ask `L3_REPORT_MODE` (`terminal-auto` | `terminal-manual` | `file`), `L3_REPORT_DIR` (if `file`), and optional `L3_VERIFY_TIMING` (`inherit` | `end-of-phase` | `per-task`).
     3. **Shared Quality, Build & Audit Commands (`.agents/stg/stack.env`, all optional — blank means skip):**
        - `BUILD_CHECK_CMD`, `LINT_CMD`, `FORMAT_CMD`, `REGRESSION_TEST_CMD`, `MUTATION_CMD`.
     4. **Qualitative Testing Rules (`.agents/stg/test-rules.md`):**
        - Ask whether the user wants to record specific layer conventions now (e.g., Bruno folder/env structure, seed/cleanup rules, or `L3_EXTERNAL_DEPS="mixed"` service map) or start from the clean template.
4. **Write State, Manifest & Idempotent `.gitignore` Block:**
   - Ensure `.agents/stg/`, `.agents/stg/layers/`, `.agents/stg/modes/`, and (if any layer uses `file` report mode) `.agents/stg/reports/` exist.
   - Write `.agents/stg/stack.env`, active `.agents/stg/layers/l*.env` files, and `.agents/stg/test-rules.md` using exact variable names from `core/templates/`.
   - Write or update `.agents/stg/.stg-manifest.json` (preserving `installed_at` if already present):
     ```json
     {
       "stg_version": "2.1.1",
       "schema_version": 2,
       "installed_via": "harness",
       "installed_at": "<ISO-8601 timestamp>",
       "updated_at": "<ISO-8601 timestamp>",
       "user_owned_files": [
         ".agents/stg/stack.env",
         ".agents/stg/layers/l1.env",
         ".agents/stg/layers/l2.env",
         ".agents/stg/layers/l3.env",
         ".agents/stg/test-rules.md"
       ]
     }
     ```
   - Upsert the following idempotent block in `<project-root>/.gitignore` (create `.gitignore` if missing; replace only between markers if already present; never duplicate lines or touch user rules):
     ```gitignore
     # >>> STG-WORKFLOW MANAGED START
     .agents/stg/reports/
     # <<< STG-WORKFLOW MANAGED END
     ```
   - Print a concise summary of written/migrated files and confirm the next step: run `/stg` to start an epic (or `/stg-mode` anytime to switch/create modes, or `/stg-init --check` anytime to verify health).

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
