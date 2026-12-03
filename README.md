# Spec-Test-Gate (STG) v2.0

Core-driven, test-first, mode-configurable, subagent-isolated workflow for AI-assisted software engineering — with a **single source of truth (`core/`)** inherited by **Claude Code**, **DeepSeek Harness (`dsh`)**, and **Google Antigravity (`agy`)**.

STG enforces a clean division of labor: **the human owns the design; the AI interrogates, stages failing tests in isolated contexts, implements strictly from the approved spec, and audits invariants.**

## What's New in v2.0

1. **Core + Platform Adapters Architecture (`core/` + `adapters/`):** All rules, phases, agents, templates, and canonical command names (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) live once in `core/`. Platform adapters bind abstract capabilities (`UI.AskInteractive`, `Runtime.SpawnSubagent`, `Command.Register`) to each host agent's native UI and subagent tools.
2. **Project State Under `.agents/stg/` & Interactive `stack.env`:** `/stg-init` has no hardcoded framework templates — it asks for only the workflow variables that matter via `UI.AskInteractive` and stores everything strictly inside `.agents/stg/`.
3. **Hierarchical Interrogation Numbering (`N` / `N.M` / `S-K`):** `QUESTION [1]:` carries linked `SUGGESTION [1.1]:`, `SUGGESTION [1.2]:`, while standalone proposals use `SUGGESTION [S-1]:`.
4. **Configurable Rigor Modes (`/stg-mode`):** Switch between built-in presets (`lite`, `standard`, `full`) or create named custom profiles saved under `.agents/stg/modes/<name>.env` so simple features don't suffer `3 layers x 4 quadrants` test explosion.
5. **Orchestrator + Isolated Subagents (with Fresh-Session Fallback):** Phase 1 writes a concise **Summary** plus bias-free **Test Author Prompt** and **Implementer Prompt** for each task inside `.agents/stg/<slug>/task_queue.md`. The current session acts as a lightweight `orchestrator` spawning clean per-task subagents (or handing off copy-ready fresh-session prompts if subagents aren't supported).
6. **Gated Single-Task Lock & `--no-review` Mode:** Gated mode strictly locks `/stg-test` and `/stg-implement` to ONE task at a time; `--no-review` removes human HALTs between tasks while preserving isolated per-task subagents, Active-Layers-Red gates, frozen tests, regression checks, and a 2-strike Circuit Breaker.

---

## Install

### Claude Code

```bash
/plugin marketplace add Mohammad-Bagher-Hosseini/STG-workflow
/plugin install spec-test-gate@spec-test-gate-marketplace
```

Local dev / validation:

```bash
claude --plugin-dir ./plugins/spec-test-gate
claude plugin validate ./plugins/spec-test-gate
claude plugin validate .
```

### DeepSeek Harness (`dsh`)

```bash
dsh plugin --profile web add github:Mohammad-Bagher-Hosseini/STG-workflow
```

Restart `dsh web`. `lib/index.js` loads `core/manifest.json`, `core/**`, and `adapters/dsh/capabilities.md` dynamically at runtime.

### Google Antigravity (`agy`)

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
| `/stg-init [--force]` | Setup | Interactively collects workflow variables and writes `.agents/stg/stack.env`. |
| `/stg-mode [list \| <name> \| create <name>]` | Config | Switches built-in presets (`lite`, `standard`, `full`) or creates/activates custom profiles in `.agents/stg/modes/<name>.env`. |
| `/stg [context]` | Phase 0 + 1 | User writes spec; AI interrogates (`QUESTION [N]` / `SUGGESTION [N.M]` / `SUGGESTION [S-K]`); user decomposes tasks; writes `.agents/stg/<slug>/task_queue.md` with per-task Summaries & isolated prompts. |
| `/stg-test [T-01] [--epic slug] [--no-review]` | Phase 2 | Orchestrator spawns isolated `test-author` subagent(s) to stage failing behavioral Red tests across active `STG_TEST_LAYERS` + empty stubs only. |
| `/stg-implement [--epic slug] [--no-review]` | Phase 3 | Enforces Active-Layers-Red gate, then orchestrator spawns isolated `implementer` subagent(s) to turn Red tests Green with frozen test files. |
| `/stg-audit [--epic slug]` | Phase 4 | Runs mutation audit across active test layers, detects mirage tests, reverts mutations, and confirms All-Green. |
| `/stg-clean [--epic slug \| --mode name \| --all]` | Cleanup | Previews and removes scoped state inside `.agents/stg/` after explicit confirmation. |

---

## Modes (`/stg-mode`)

| Preset | `STG_TEST_LAYERS` | `STG_QUADRANTS` | `STG_TASK_GRANULARITY` | `STG_AUDIT_REQUIRED` |
| :--- | :--- | :--- | :--- | :--- |
| `lite` | `L1` | `Q1` | `coarse` | `false` |
| `standard` | `L1,L2` | `Q1,Q4` | `balanced` | `false` |
| `full` | `L1,L2,L3` | `Q1,Q2,Q3,Q4` | `atomic` | `true` |

Create reusable project profiles anytime:

```text
/stg-mode create hotfix
/stg-mode hotfix
```

Custom profiles are saved to `.agents/stg/modes/<name>.env`.

---

## Project State Layout (Target Repository)

STG only ever writes inside `.agents/stg/` in your target project (never modifying `AGENTS.md` and never creating a project-level `templates/` directory):

```text
your-project/
  .agents/
    stg/
      stack.env                  # Workflow commands + active mode policy
      modes/
        hotfix.env               # Optional custom user-defined mode profiles
      login-api/
        task_queue.md            # Final spec, mode snapshot, task table, per-task summaries & isolated prompts
```

---

## Repository Architecture & Syncing Adapters

```text
core/                            # Single Source of Truth
  manifest.json                  # Canonical metadata, presets, command names & hints
  rules/workflow.md              # Universal rules, gates, capabilities
  phases/*.md                    # Phase specifications (init, mode, spec, test, implement, audit, clean)
  agents/*.md                    # Personas (orchestrator, spec-reviewer, test-author, implementer, auditor)
  templates/                     # stack.env.template & task_queue.md

adapters/                        # Platform capability bindings (UI.AskInteractive, Runtime.SpawnSubagent)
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
