# Spec-Test-Gate (STG) v2.1

Core-driven, test-first, mode-configurable, subagent-isolated workflow for AI-assisted software engineering — with a **single source of truth (`core/`)** inherited by **Claude Code**, **DeepSeek Harness (`dsh`)**, and **Google Antigravity (`agy`)**.

STG enforces a clean division of labor: **the human owns the design; the AI interrogates, stages failing tests in isolated contexts, implements strictly from the approved spec, and audits invariants.**

## What's New in v2.1

1. **Stack-Neutral Test Layer Philosophy (`L1 Unit`, `L2 Integration`, `L3 System ↔ Acceptance`):**
   - Decoupled test level from protocol/tooling so pure backend APIs (e.g., Bruno on L3 Docker containers), CLIs, workers, and full-stack apps fit naturally.
   - Split per-layer settings into `.agents/stg/layers/{l1,l2,l3}.env` plus qualitative rules in `.agents/stg/test-rules.md`.
   - Configurable L3 external dependency policy (`L3_EXTERNAL_DEPS`: `mocked` = System, `live` = Acceptance, `mixed` = hybrid with service map) and user-controlled `L3_ALLOW_MUTATION_AUDIT` (interactively suggested as `false` for live/mixed without hard-locking `true`).
2. **Orthogonal Review Mode & Verification Timing (`STG_REVIEW_MODE` vs `STG_VERIFY_TIMING`):**
   - `STG_VERIFY_TIMING` (`end-of-phase` default | `per-task`) is independent of `STG_REVIEW_MODE` (`gated` | `no-review`) and can be overridden per layer (`L1_VERIFY_TIMING`, `L2_VERIFY_TIMING`, `L3_VERIFY_TIMING`).
   - In `end-of-phase` timing (even in `gated` mode), no intermediate builds or tests run between tasks: tasks become `Staged` (Phase 2) or `Implemented` (Phase 3), then verify together once at phase end before transitioning to `Red` or `Green`.
3. **Flexible Report Modes (`L*_REPORT_MODE`) & Targeted Failure Routing (`Runtime.ResumeSubagent`):**
   - Per-layer report collection supports `terminal-auto` (agent executes & reads stdout), `terminal-manual` (agent prints commands and HALTs for user to run and paste output), and `file` (agent reads report from `L*_REPORT_DIR`).
   - When end-of-phase build/test verification fails, the `orchestrator` maps errors to the responsible task `T-[N]` and resumes that exact subagent via `Runtime.ResumeSubagent` (with focused single-task Fix fallback and 2-strike Circuit Breaker).
4. **GitHub-First Idempotent Installer & Updater CLI (`bin/stg.mjs`):**
   - Zero-dependency Node ESM CLI runnable directly via `npx github:Mohammad-Bagher-Hosseini/STG-workflow <cmd>` (`install`, `update`, `init`, `doctor`).
   - Tracks `.agents/stg/.stg-manifest.json` (`stg_version`, `schema_version`, template hashes) and performs non-destructive key-preserving `.env` migrations without ever overwriting user values.

---

## Install & Update (GitHub-First CLI)

Run directly from GitHub without publishing to npm (pin to a release tag with `#v2.1.0` if desired):

```bash
# Detect installed hosts (claude, dsh, agy) and install idempotently
npx github:Mohammad-Bagher-Hosseini/STG-workflow install

# Preview planned changes without modifying anything
npx github:Mohammad-Bagher-Hosseini/STG-workflow update --check

# Update installed host plugins + non-destructively migrate current project's .agents/stg/
npx github:Mohammad-Bagher-Hosseini/STG-workflow update --project

# Scaffold or migrate .agents/stg/ in the current target project
npx github:Mohammad-Bagher-Hosseini/STG-workflow init

# Verify hosts, manifest version, active layer configs, and .gitignore block
npx github:Mohammad-Bagher-Hosseini/STG-workflow doctor
```

### Manual Host Installation

#### Claude Code

```bash
/plugin marketplace add Mohammad-Bagher-Hosseini/STG-workflow
/plugin install spec-test-gate@spec-test-gate-marketplace
```

Local validation:

```bash
claude --plugin-dir ./plugins/spec-test-gate
claude plugin validate ./plugins/spec-test-gate
claude plugin validate .
```

#### DeepSeek Harness (`dsh`)

```bash
dsh plugin --profile web add github:Mohammad-Bagher-Hosseini/STG-workflow
```

Restart `dsh web`. `lib/index.js` loads `core/manifest.json`, `core/**`, and `adapters/dsh/capabilities.md` dynamically at runtime.

#### Google Antigravity (`agy`)

```bash
agy plugin install Mohammad-Bagher-Hosseini/STG-workflow
```

Local validation:

```bash
agy plugin validate ./plugins/spec-test-gate
```

---

## Canonical Command Map (Inherited Across All Adapters)

All platforms inherit their canonical command names, descriptions, and argument hints from `core/manifest.json` (in Claude Code, namespaced under `/spec-test-gate:<name>`):

| Command | Phase | What happens |
| :--- | :--- | :--- |
| `/stg-init [--force]` | Setup | Interactively configures `.agents/stg/stack.env`, active `.agents/stg/layers/{l1,l2,l3}.env`, and `.agents/stg/test-rules.md`. |
| `/stg-mode [list \| <name> \| create <name>]` | Config | Switches built-in presets (`lite`, `standard`, `full`) or creates/activates custom profiles in `.agents/stg/modes/<name>.env`. |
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

---

## Project State Layout (Target Repository)

STG only writes inside `.agents/stg/` in your target project (plus an optional idempotent `.agents/stg/reports/` block in `.gitignore`), never modifying `AGENTS.md`:

```text
your-project/
  .agents/
    stg/
      .stg-manifest.json         # Installed version, schema_version, template hashes
      stack.env                  # Global mode, review mode, verify timing & shared commands
      layers/
        l1.env                   # L1 Unit runtime, tool, dir, command, report mode, timing
        l2.env                   # L2 Integration runtime, env lifecycle, command, report mode, timing
        l3.env                   # L3 System/Acceptance + external deps policy & mutation flag
      test-rules.md              # Qualitative testing rules per layer (+ mixed external dep map)
      modes/
        hotfix.env               # Optional custom user-defined mode profiles
      reports/                   # File-based test reports (gitignored by default)
        l1/ l2/ l3/
      login-api/
        task_queue.md            # Final spec, mode snapshot, task table, per-task summaries & prompts
```

---

## Repository Architecture & Syncing Adapters

```text
bin/stg.mjs                      # Zero-dep GitHub-first idempotent installer/updater/doctor CLI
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
scripts/sync-adapters.mjs        # Syncs static Claude & Antigravity files from core/ + adapters/
plugins/spec-test-gate/          # Synced Claude Code & Google Antigravity plugin bundle
```

After editing anything in `core/` or `adapters/`, regenerate and verify static adapters with:

```bash
npm run sync
npm run sync:check
```
