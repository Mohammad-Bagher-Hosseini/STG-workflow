# Spec-Test-Gate (STG) v2.1.1

Core-driven, test-first, mode-configurable, subagent-isolated workflow for AI-assisted software engineering — with a **single source of truth (`core/`)** inherited by **Claude Code / Claude Desktop**, **DeepSeek Harness (`dsh`)**, and **Google Antigravity (`agy`)**.

STG enforces a clean division of labor: **the human owns the design; the AI interrogates, stages failing tests in isolated contexts, implements strictly from the approved spec, and audits invariants.**

## What's New in v2.1

1. **Harness-First, Zero-Terminal Experience:**
   - Install and update STG straight from each harness's Plugins UI or slash commands — no terminal commands required for routine setup, health checks, or upgrades.
   - `/stg-init` supports `--check` (read-only health check, **preset drift detection**, and dry-run migration preview), `--migrate` (non-destructive key-preserving `.env` migration + interactive preset drift resolution + legacy v2.0 key carryover), automatic `.agents/stg/.stg-manifest.json` tracking, and idempotent `.gitignore` management directly via the harness's native tools.
2. **Stack-Neutral Test Layer Philosophy (`L1 Unit`, `L2 Integration`, `L3 System ↔ Acceptance`):**
   - Decoupled test level from protocol/tooling so pure backend APIs (e.g., Bruno on L3 Docker containers), CLIs, workers, and full-stack apps fit naturally.
   - Split per-layer settings into `.agents/stg/layers/{l1,l2,l3}.env` plus qualitative rules in `.agents/stg/test-rules.md`.
   - Configurable L3 external dependency policy (`L3_EXTERNAL_DEPS`: `mocked` = System, `live` = Acceptance, `mixed` = hybrid with service map) and user-controlled `L3_ALLOW_MUTATION_AUDIT` (interactively suggested as `false` for live/mixed without hard-locking `true`).
3. **Orthogonal Review Mode & Verification Timing (`STG_REVIEW_MODE` vs `STG_VERIFY_TIMING`):**
   - `STG_VERIFY_TIMING` (`end-of-phase` default | `per-task`) is independent of `STG_REVIEW_MODE` (`gated` | `no-review`) and can be overridden per layer (`L1_VERIFY_TIMING`, `L2_VERIFY_TIMING`, `L3_VERIFY_TIMING`).
   - In `end-of-phase` timing (even in `gated` mode), no intermediate builds or tests run between tasks: tasks become `Staged` (Phase 2) or `Implemented` (Phase 3), then verify together once at phase end before transitioning to `Red` or `Green`.
4. **Flexible Report Modes (`L*_REPORT_MODE`) & Targeted Failure Routing (`Runtime.ResumeSubagent`):**
   - Per-layer report collection supports `terminal-auto` (agent executes & reads stdout), `terminal-manual` (agent prints commands and HALTs for user to run and paste output), and `file` (agent reads report from `L*_REPORT_DIR`).
   - When end-of-phase build/test verification fails, the `orchestrator` maps errors to the responsible task `T-[N]` and resumes that exact subagent via `Runtime.ResumeSubagent` (with focused single-task Fix fallback and 2-strike Circuit Breaker).

---

## Install & Update (Harness-First — No Terminal Needed)

### Claude Desktop (Code Tab) & Claude Code

Install and update directly inside your session or the Plugins tab:

```text
/plugin marketplace add Mohammad-Bagher-Hosseini/STG-workflow
/plugin install spec-test-gate@spec-test-gate-marketplace
```

To update later inside Claude:

```text
/plugin marketplace update spec-test-gate-marketplace
/plugin update spec-test-gate@spec-test-gate-marketplace
```

Then inside your project run `/spec-test-gate:stg-init --check` (or `--migrate`) to inspect schema/preset drift or migrate `.agents/stg/` without leaving the harness.

### DeepSeek Harness (`dsh`)

Add `github:Mohammad-Bagher-Hosseini/STG-workflow` from the **Plugins** page (or via `dsh plugin --profile web add github:Mohammad-Bagher-Hosseini/STG-workflow`), restart the harness, and use `/stg-init`, `/stg-mode`, `/stg`, `/stg-test`, `/stg-implement`, `/stg-audit`, `/stg-clean` directly. `lib/index.js` loads `core/manifest.json`, `core/**`, and `adapters/dsh/capabilities.md` dynamically at runtime.

### Google Antigravity (`agy`)

Install `Mohammad-Bagher-Hosseini/STG-workflow` from the Antigravity Plugins manager (or via `agy plugin install Mohammad-Bagher-Hosseini/STG-workflow`) and invoke the synced phase skills directly in your workspace.

---

## Canonical Command Map (Inherited Across All Adapters)

All platforms inherit their canonical command names, descriptions, and argument hints from `core/manifest.json` (in Claude Code / Claude Desktop, namespaced under `/spec-test-gate:<name>`):

| Command | Phase | What happens |
| :--- | :--- | :--- |
| `/stg-init [--check \| --migrate \| --force]` | Setup & Health | Interactively configures `.agents/stg/stack.env`, active `.agents/stg/layers/{l1,l2,l3}.env`, `.agents/stg/test-rules.md`, `.stg-manifest.json`, and managed `.gitignore` block; `--check` runs read-only diagnostics + preset drift detection; `--migrate` upgrades schema non-destructively and resolves preset drift interactively. |
| `/stg-mode [list \| <name> \| create <name>]` | Config | Switches built-in presets (`lite`, `standard`, `full`) or creates/activates custom profiles in `.agents/stg/modes/<name>.env` (`lite`, `standard`, `full`, and `custom` are reserved names). |
| `/stg [context]` | Phase 0 + 1 | User writes spec; AI interrogates (`QUESTION [N]` / `SUGGESTION [N.M]` / `SUGGESTION [S-K]`); user decomposes tasks; writes `.agents/stg/<slug>/task_queue.md` with per-task Summaries & isolated prompts. |
| `/stg-test [T-01] [--epic slug] [--no-review]` | Phase 2 | Orchestrator spawns isolated `test-author` subagent(s) to stage failing behavioral Red tests across active layers with orthogonal review & verify timing. |
| `/stg-implement [--epic slug] [--no-review]` | Phase 3 | Enforces Active-Layers-Red gate, spawns isolated `implementer` subagent(s), runs end-of-phase or per-task verification, and routes failures via `Runtime.ResumeSubagent`. |
| `/stg-audit [--epic slug]` | Phase 4 | Runs mutation audit across eligible active layers (respecting `L3_ALLOW_MUTATION_AUDIT`), flags mirage tests, reverts mutations, and confirms All-Green. |
| `/stg-clean [--epic slug \| --mode name \| --reports \| --all]` | Cleanup | Previews and removes scoped state inside `.agents/stg/` after explicit confirmation. |

---

## Test Layers & Modes

| Layer | Level | Scope & Runtime |
| :--- | :--- | :--- |
| **L1** | **Unit** | Pure in-memory domain/service logic (`local` or `docker`). |
| **L2** | **Integration** | Module/adapter wiring with real project-owned dependencies (`in-process`, `local`, `docker`, or `hybrid`). |
| **L3** | **System ↔ Acceptance** | Black-box journeys via public entrypoints (`mocked` = System, `live` = Acceptance, `mixed` = hybrid). |

| Preset | `STG_TEST_LAYERS` | `STG_QUADRANTS` | `STG_TASK_GRANULARITY` | `STG_VERIFY_TIMING` | `STG_AUDIT_REQUIRED` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `lite` | `L1` | `Q1` | `coarse` | `end-of-phase` | `false` |
| `standard` | `L1,L2` | `Q1,Q4` | `balanced` | `end-of-phase` | `false` |
| `full` | `L1,L2,L3` | `Q1,Q2,Q3,Q4` | `atomic` | `end-of-phase` | `true` |

`lite`, `standard`, `full`, and `custom` are reserved mode names (`custom` is reserved for unnamed `stack.env`-only settings and must not be saved as `.agents/stg/modes/custom.env`).

---

## Project State Layout (Target Repository)

STG only writes inside `.agents/stg/` in your target project (plus an idempotent `.agents/stg/reports/` block in `.gitignore`), never modifying `AGENTS.md`:

```text
your-project/
  .agents/
    stg/
      .stg-manifest.json         # Installed version, schema_version, user-owned file list
      stack.env                  # Global mode, review mode, verify timing & shared commands
      layers/
        l1.env                   # L1 Unit runtime, tool, dir, command, report mode, timing
        l2.env                   # L2 Integration runtime, env lifecycle, command, report mode, timing
        l3.env                   # L3 System/Acceptance + external deps policy & mutation flag
      test-rules.md              # Qualitative testing rules per layer (+ mixed external dep map)
      modes/
        hotfix.env               # Optional custom user-defined mode profiles
      reports/                   # File-based test reports (gitignored via managed block)
        l1/ l2/ l3/
      login-api/
        task_queue.md            # Final spec, mode snapshot, task table, per-task summaries & prompts
```

---

## Optional Headless / Automation CLI (`bin/stg.mjs`)

For CI, scripting, or managing multiple hosts from one command (completely optional — regular users do everything inside their harness):

```bash
npx github:Mohammad-Bagher-Hosseini/STG-workflow install
npx github:Mohammad-Bagher-Hosseini/STG-workflow update --project --check
npx github:Mohammad-Bagher-Hosseini/STG-workflow init
npx github:Mohammad-Bagher-Hosseini/STG-workflow doctor
```

---

## Repository Architecture, SemVer Discipline & Syncing Adapters

```text
core/                            # Single Source of Truth
  manifest.json                  # Canonical metadata, layers, presets, command names & hints
  rules/workflow.md              # Universal rules, gates, capabilities
  phases/*.md                    # Phase specifications (init, mode, spec, test, implement, audit, clean)
  agents/*.md                    # Personas (orchestrator, spec-reviewer, test-author, implementer, auditor)
  templates/                     # stack.env, layers/{l1,l2,l3}.env, test-rules.md, task_queue.md

adapters/                        # Platform capability bindings (UI.AskInteractive, Spawn/ResumeSubagent)
  claude/
  dsh/
  antigravity/

lib/index.js                     # DeepSeek Harness runtime loader (reads core/ directly)
bin/stg.mjs                      # Optional zero-dep GitHub-first CLI for automation/headless workflows
scripts/sync-adapters.mjs        # Syncs static Claude & Antigravity files from core/ + adapters/
plugins/spec-test-gate/          # Synced Claude Code & Google Antigravity plugin bundle
```

**SemVer Release Discipline:** Any change in `core/` (including preset values or rules) MUST bump `version` in `core/manifest.json` and `package.json`, then regenerate and verify static adapters so host plugin caches deliver the update cleanly:

```bash
npm run sync
npm run sync:check
```
