---
description: Quickstart setup (auto-detect + minimal override-only config), --advanced full setup, --check diagnostics, or --migrate.
argument-hint: "[--advanced | --check | --migrate | --force]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Init (`/stg-init`)

Configure, inspect (`--check`), or non-destructively migrate (`--migrate`) STG project state under `.agents/stg/` in the CURRENT target project directory — **100% inside the host harness (zero terminal commands required for the user)**.

By default, `/stg-init` runs a fast **2-step Quickstart** (auto-detecting project commands via `Runtime.ProgrammaticExec` `stg_discover_stack` when available and writing minimal **override-only** `.env` files that inherit defaults from the active preset and `core/manifest.json`). Pass `--advanced` for full granular control over every policy and layer option. There are **NO hardcoded framework templates**.

## Syntax

```text
/stg-init [--advanced | --check | --migrate | --force]
```

## Scope Guard, Language & Zero-Terminal Contract

- Run ONLY inside a target project repository, never inside `STG-workflow`.
- **Language-Adaptive & Jargon-Free UX:** Present ALL prompts, preset descriptions, health summaries, and tips in the **user's active conversation language**. Explain concrete behavior rather than raw variable names; keep technical identifiers (command names, `.env` keys, file paths) in English.
- Perform ALL checks, directory/file writes, non-destructive `.env` migrations, `.stg-manifest.json` updates, and `.gitignore` managed-block upserts internally via `Runtime.ProgrammaticExec` (when available) or the harness's native file tools. NEVER tell the user to open a terminal or run `node`/`npx` scripts.
- Write ONLY under `.agents/stg/` plus the idempotent STG managed block inside `.gitignore` (for `.agents/stg/reports/`).
- Never copy plugin files into the project and never touch `AGENTS.md`.

## Mode A — Read-Only Health Check & Dry-Run (`/stg-init --check`)

When `--check` is passed, **DO NOT modify or create any file**. Prefer calling `Runtime.ProgrammaticExec` (`stg_project_state` with `action: "inspect"`) in a single pass (falling back to native file reads if unavailable), then output a concise status report:

1. **Manifest Check (`.agents/stg/.stg-manifest.json`):**
   - Report whether it exists and compare `stg_version` / `schema_version` against the active plugin core (`v2.3.0-beta.1`, `schema_version: 2`).
2. **Global Config, Inheritance & Preset Drift Check (`.agents/stg/stack.env`):**
   - Resolve effective values by layering: `core/manifest.json` `defaults.global` -> active `STG_MODE` preset (or `.agents/stg/modes/<STG_MODE>.env`) -> explicit keys in `.agents/stg/stack.env`.
   - **Override-Only Awareness:** Keys omitted from `.agents/stg/stack.env` that cleanly inherit from the active preset or `core/manifest.json` defaults are **`OK (inherited)`** — NEVER flag omitted default keys as `MISSING`.
   - Flag any legacy v2.0 keys (`L1_UNIT_TEST_CMD`, `L2_API_TEST_CMD`, `L3_E2E_TEST_CMD`, `MIGRATION_CMD`) that can be migrated cleanly into `layers/`.
   - **Preset Drift Detection:** If `STG_MODE` is a built-in preset (`lite`, `standard`, or `full`), compare ONLY **explicitly set** mode keys (`STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_VERIFY_TIMING`, `STG_AUDIT_REQUIRED`) in `.agents/stg/stack.env` against the active plugin's built-in preset table. If any explicitly set key differs, flag status **`DRIFT`** listing exact `current` vs. `preset` values.
3. **Active Layer Configs (`.agents/stg/layers/{l1,l2,l3}.env`):**
   - For every layer in effective `STG_TEST_LAYERS`, check that `l<N>.env` exists and its `L<N>_CMD` is non-empty. Resolve omitted layer keys from `core/manifest.json` `defaults.layers.L<N>` (never flag inherited defaults as missing). Report effective runtime, report mode, and verify timing.
4. **Testing Rules & `.gitignore`:**
   - Check whether `.agents/stg/test-rules.md` exists.
   - Check whether `.gitignore` contains the managed block `# >>> STG-WORKFLOW MANAGED START` ... `# <<< STG-WORKFLOW MANAGED END` ignoring `.agents/stg/reports/`.
5. **Plain-Language Summary, `/stg-config` & `/stg-info` Tips & Actionable Next Step (`UI.AskInteractive`):**
   - Print a clean status table (`OK` | `MISSING` | `MIGRATE` | `DRIFT` | `WARN`).
   - Right below the table, add a **2-line plain-language summary** (in the user's conversation language) describing how the current configuration actually behaves in practice (active test layers, whether STG pauses after each task for review, when tests run, execution mode, and whether mutation audit runs).
   - Add a **1-line discovery tip** (in the user's conversation language) reminding the user they can change any part of this behavior in plain language via `/stg-config` (with one concrete example) or ask questions about how STG works via `/stg-info`.
   - If everything is healthy, confirm `STG v2.3.0-beta.1` project state is up-to-date and ready, and stop.
   - If anything is missing, outdated, or drifted, offer via `UI.AskInteractive` (or numbered choices) to run `/stg-init --migrate` (non-destructive) or `/stg-init` (setup) — and **HALT** without changing files until the user confirms.

## Mode B — Idempotent Non-Destructive Migration (`/stg-init --migrate`)

When `--migrate` is passed (or selected interactively on an existing project), preserve 100% of existing user values while bringing `.agents/stg/` up to current schema (`v2.3.0-beta.1`, `schema_version: 2`):

1. **Key-Preserving `.env` Compatibility:**
   - Prefer `Runtime.ProgrammaticExec` (`stg_project_state` with `action: "migrate"`) when available, or perform the equivalent non-destructive updates with native file tools.
   - Never overwrite any existing non-empty key in `.agents/stg/stack.env` or `.agents/stg/layers/l*.env`.
   - Do NOT bloat minimal override-only `.env` files by appending default keys that are already cleanly inherited from `core/manifest.json`.
   - If legacy v2.0 keys exist in `stack.env` (`L1_UNIT_TEST_CMD`, `L2_API_TEST_CMD`, `L3_E2E_TEST_CMD`, `MIGRATION_CMD`), copy their values into the corresponding empty fields (`L1_CMD`, `L2_CMD`, `L3_CMD`, `L2_PREPARE_CMD`) in `.agents/stg/layers/l*.env` without deleting anything from `stack.env`.
2. **Interactive Preset Drift Resolution (No Silent Overwrites):**
   - If `STG_MODE` in `.agents/stg/stack.env` is a built-in preset (`lite`, `standard`, or `full`) and any explicitly set mode key differs from the active plugin's preset definition, show the exact key diff (`current` vs. `updated preset`) and ask via `UI.AskInteractive` (in the user's conversation language):
     1. **Inherit updated preset defaults:** remove the drifted mode overrides (or sync them) so `.agents/stg/stack.env` cleanly inherits the current preset while preserving all commands and layer configs.
     2. **Keep current values as `custom`:** preserve every existing value and set `STG_MODE="custom"` (stack.env-only).
     3. **Keep current values as a named profile:** save them to `.agents/stg/modes/<name>.env` (rejecting reserved names `lite`, `standard`, `full`, `custom`) and set `STG_MODE="<name>"`.
3. **Ensure Supporting Files (Non-Destructive):**
   - Create `.agents/stg/test-rules.md` from `templates/test-rules.md.template` ONLY if missing.
   - Ensure `.agents/stg/modes/` and (when any layer uses `file` report mode) `.agents/stg/reports/{l1,l2,l3}/` exist.
4. **Update Manifest & Managed `.gitignore` Block:**
   - Perform Step 4 of Mode C below (idempotent `.stg-manifest.json` + `.gitignore` managed block).
5. **Prompt Only for Missing Required Layer Commands:**
   - If any active layer in effective `STG_TEST_LAYERS` still has a blank `L<N>_CMD`, ask ONLY for those missing values via `UI.AskInteractive` and save them.
6. **Report:** Print exact per-file status (`UNCHANGED` | `MIGRATED` | `CREATED`) so repeated runs are cleanly idempotent, plus a short reminder that `/stg-config` adjusts behavior in plain language and `/stg-info` answers workflow questions.

## Mode C — Interactive Setup (`/stg-init` Quickstart Default vs. `/stg-init --advanced`)

1. **Existing Config Check:**
   - If `.agents/stg/stack.env` already exists and `--force` is absent:
     - Run Mode A's inspection first and show the current status + plain-language summary.
     - If schema/manifest is outdated, missing required commands, or explicit preset drift is detected, offer via `UI.AskInteractive`:
       1. Run non-destructive migration (`/stg-init --migrate`, preserves all values and resolves any preset drift interactively).
       2. Adjust specific settings in plain language (`/stg-config`).
       3. Re-initialize from scratch (`/stg-init --force` or `/stg-init --advanced --force`).
       4. Keep current config unchanged and stop.
     - If already up-to-date, show current status and **HALT** (reminding the user they can use `/stg-config` for plain-language tweaks, `/stg-info` for questions, `/stg-mode` to switch modes, or `/stg-init --force` to overwrite).
2. **Project Auto-Discovery (Zero Hardcoded Templates):**
   - Prefer a single `Runtime.ProgrammaticExec` call (`stg_discover_stack`) when available; otherwise inspect top-level project files and test layout (`package.json`, `go.mod`, `pyproject.toml`, `Cargo.toml`, `pom.xml`, `build.gradle`, `Makefile`, `docker-compose.yml`, `bruno.json`, `playwright.config.*`, existing test folders) to infer the most likely:
     - L1 Unit test tool, directory, and command.
     - L2 Integration test tool, directory, and command (if present/applicable).
     - L3 System/Acceptance test tool, directory, and command (if present/applicable).
     - Optional build/type-check (`BUILD_CHECK_CMD`) and lint (`LINT_CMD`) commands.
   - NEVER write any config file before the user confirms.
3. **Interactive Setup Track:**

   ### Track 3A — Quickstart Path (DEFAULT when `--advanced` is omitted — max 2 steps!)

   Keep onboarding effortless for any developer while relying on clean override-only defaults from `core/manifest.json`:

   - **Step 1 — Choose Rigor Level (`UI.AskInteractive`, in user's conversation language):**
     Present the three built-in presets with clear, practical descriptions of what each level actually runs (avoiding unexplained jargon like `Q1,Q4` or `atomic`):
     - **`lite`:** Fast & light — runs unit tests only on main happy paths, grouped into fewer tasks, no mandatory mutation audit. Best for small features, spikes, or trying STG quickly.
     - **`standard` *(Recommended)*:** Balanced — runs unit + integration tests covering happy paths and key failure cases, pauses after each task for your review, verifies once at the end of each phase. Best default for everyday development.
     - **`full`:** Maximum confidence — runs unit + integration + full-system tests across happy, boundary, invariant, and failure scenarios, breaks work into fine-grained tasks, and requires a final mutation audit. Best for critical or high-risk modules.
     - Include a concise reference note pointing the user to **`README.md`**, **`docs/configuration.md`**, or **`/stg-info`** for full details, and note that they can switch to `/stg-init --advanced` anytime if they want to customize every setting now.
   - **Step 2 — Confirm Auto-Detected Commands (`UI.AskInteractive`, in user's conversation language):**
     Show the auto-detected test command(s) ONLY for the layers enabled by the chosen preset (plus optional `BUILD_CHECK_CMD` and `LINT_CMD` if detected) in a single clean confirmation prompt so the user can approve everything in one click or edit any command before saving.
     - If an active layer's command could not be detected from project files, ask only for that missing command (and optional tool/directory hint).
   - **Minimal Override-Only Output:**
     - Write `.agents/stg/stack.env` containing ONLY the 2-line Override-Only + `/stg-config` tip header, `STG_MODE="<chosen>"`, and any non-empty shared commands (`BUILD_CHECK_CMD`, `LINT_CMD`, etc.). Omit all policy keys (`STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_REVIEW_MODE`, `STG_VERIFY_TIMING`, `STG_AUDIT_REQUIRED`, `STG_SUBAGENT_MODE`, `STG_EXEC_MODE`) so they inherit cleanly from the preset and `core/manifest.json`!
     - For each active layer only, write `.agents/stg/layers/l<N>.env` containing ONLY the 2-line Override-Only + `/stg-config` tip header plus project-specific keys (`L<N>_TOOL`, `L<N>_DIR`, `L<N>_CMD`, and `L<N>_RUNTIME` only if different from default).

   ### Track 3B — Advanced Path (`/stg-init --advanced`)

   When `--advanced` is passed, collect full granular settings in concise logical rounds using `UI.AskInteractive` (still phrasing options in plain, jargon-free language matching the user's conversation language, and only writing non-default overrides + configured commands):
   1. **Global Mode, Review & Verification Policy (`.agents/stg/stack.env`):**
      - Mode: `lite`, `standard`, `full`, or `custom` (if `custom`, ask layers, coverage breadth/quadrants, task granularity, audit requirement, and offer saving as `stack.env`-only `STG_MODE="custom"` or a reusable named profile under `.agents/stg/modes/<name>.env` — rejecting reserved names `lite`, `standard`, `full`, `custom`).
      - Review pauses (`STG_REVIEW_MODE`): pause after every task for human review (`gated`, default) vs. run the queue continuously (`no-review`).
      - Verification timing (`STG_VERIFY_TIMING`): run builds/tests once at end of phase (`end-of-phase`, default) vs. after every single task (`per-task`).
      - Subagent isolation (`STG_SUBAGENT_MODE`): `auto` (default), `force-subagent`, or `fresh-session`.
      - Programmatic execution engine (`STG_EXEC_MODE`): `auto` (default — use bundled PTC MCP/script engine with automatic fallback), `mcp`, `script`, or `direct-tools` (kill-switch to disable PTC).
   2. **Per-Layer Configs (ask ONLY for layers active in effective `STG_TEST_LAYERS`):**
      - **If `L1` (Unit) is active -> `.agents/stg/layers/l1.env`:** scope, runtime (`local` | `docker`), exec prefix (if `docker`), tool, dir, command, optional target command, report mode (`terminal-auto` | `terminal-manual` | `file`), report dir (if `file`), and optional timing override.
      - **If `L2` (Integration) is active -> `.agents/stg/layers/l2.env`:** scope, runtime (`in-process` | `local` | `docker` | `hybrid`), exec prefix (if needed), tool, dir, command, optional target command; ask env lifecycle commands (`ENV_UP`, `HEALTHCHECK`, `PREPARE`, `ENV_DOWN`, `ENV_LIFECYCLE`) ONLY when runtime is not `in-process`; report mode and optional timing override.
      - **If `L3` (System / Acceptance) is active -> `.agents/stg/layers/l3.env`:** scope, runtime (`local` | `docker` | `remote`), exec prefix, tool, dir, command, optional target command; external dependency policy (`mocked` = System, `live` = Acceptance, `mixed` = hybrid); if `live` or `mixed`, ask optional gitignored `L3_EXTERNAL_ENV_FILE` (never store secrets in `l3.env`) and interactively suggest `L3_ALLOW_MUTATION_AUDIT="false"` while allowing `true`; env lifecycle commands when managed; report mode and optional timing override.
   3. **Shared Build, Quality & Audit Commands (`.agents/stg/stack.env`, optional):** `BUILD_CHECK_CMD`, `LINT_CMD`, `FORMAT_CMD`, `REGRESSION_TEST_CMD`, `MUTATION_CMD`.
   4. **Qualitative Testing Rules (`.agents/stg/test-rules.md`):** ask whether to record project-specific layer conventions now (e.g., Bruno layout, fixtures, mixed L3 service map) or start from the clean template.

4. **Write State, Manifest, Managed `.gitignore` Block & Discovery Tips:**
   - Ensure `.agents/stg/`, `.agents/stg/layers/`, `.agents/stg/modes/`, and (if any layer uses `file` report mode) `.agents/stg/reports/` exist.
   - Always include this 2-line header at the top of `.agents/stg/stack.env` and every generated `.agents/stg/layers/l*.env`:
     ```bash
     # Override-only STG config (unspecified keys inherit defaults from active preset and core/manifest.json).
     # Tip: Run /stg-config and describe any behavior change in plain language instead of editing keys manually.
     ```
   - Create `.agents/stg/test-rules.md` from `templates/test-rules.md.template` (unless already customized or created in Track 3B).
   - Write or update `.agents/stg/.stg-manifest.json` (preserving `installed_at` if already present):
     ```json
     {
       "stg_version": "2.3.0-beta.1",
       "schema_version": 2,
       "config_style": "override-only",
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
   - Print a concise summary in the **user's conversation language** showing written files, the next step (`/stg` to start your first feature/epic), AND a **1-line discovery tip** explaining that anytime they want to change test timing, review pauses, execution mode, or layers in plain language they can run `/stg-config` — and anytime they have a question about how STG works or their current status, they can ask `/stg-info`.

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer the bundled `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch` registered via `.mcp.json` — and chain them inside Claude's programmatic tool calling / code execution environment when available). If the MCP server is not connected, invoke `node "${CLAUDE_PLUGIN_ROOT}/runtime/stg-exec.mjs" <operation> --input '<json>'` via `Bash`. If neither is available or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native `Read`, `Edit`, and `Bash` tools.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
