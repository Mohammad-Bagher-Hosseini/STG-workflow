# Spec-Test-Gate (STG) v2.3.0-beta.1

Core-driven, test-first, subagent-isolated workflow for AI-assisted software engineering — with a **single source of truth (`core/`)** and a zero-dependency **Programmatic Tool Calling (PTC)** engine inherited by **Claude Code / Claude Desktop**, **DeepSeek Harness (`dsh`)**, and **Google Antigravity (`agy`)**.

> **Why `STG` and not `STIG`?**
> Implementation (`I`) is intentionally omitted from the name. In the age of AI coding agents, generating implementation code has become the cheapest, most effortless step — almost a commodity. What actually protects your codebase from silent bugs and cognitive debt is **Spec** (human-owned design), **Test** (failing behavioral contracts first), and **Gate** (isolated execution, deterministic gatekeepers, human review, and uncommitted-safe mutation audit).

---

## How STG Works (3-Minute Quickstart)

Every feature moves through five clear steps inside your AI harness — zero terminal setup required:

1. **Init (`/stg-init`)** — Auto-detects your project's test/build commands in one pass (`stg_discover_stack`) and lets you pick a rigor level (`lite`, `standard`, or `full`) in 2 quick steps. Writes minimal **override-only** config files under `.agents/stg/`.
2. **Spec (`/stg`)** — You describe the feature; the AI challenges ambiguities with numbered questions (`QUESTION [1]` / `SUGGESTION [1.1]`) and breaks the approved spec into independent tasks.
3. **Test (`/stg-test`)** — Isolated worker subagents write failing behavioral tests (**Red**) and empty stubs — zero production logic yet.
4. **Implement (`/stg-implement`)** — Deterministically enforces the Active-Layers-Red gate (`stg_check_gate`), spawns isolated workers to turn tests **Green**, guards frozen tests, and routes end-of-phase failures directly to the responsible task.
5. **Gate (`/stg-audit` + Human Review)** — Runs uncommitted-safe mutation batches (`stg_mutation_batch`) that snapshot exact working-tree bytes before injecting temporary faults, flags weak *mirage tests*, restores clean code, and leaves uncommitted diffs ready for your review.

> **Have a question or want to tweak behavior without touching `.env` files?**
> - Run **`/stg-info`** anytime to ask questions about STG concepts, rules, or your current project status (100% read-only, in your conversation language).
> - Run **`/stg-config`** and describe any behavior change in plain language — e.g. `/stg-config Disable the PTC engine and use direct tools` (`STG_EXEC_MODE="direct-tools"` instant kill-switch).

---

## Install & Update (Harness-First — No Terminal Needed)

### Claude Desktop (Code Tab) & Claude Code

Install and update directly inside your session or the Plugins tab:

```text
/plugin marketplace add Mohammad-Bagher-Hosseini/STG-workflow
/plugin install spec-test-gate@spec-test-gate-marketplace
```

To test the `beta` branch locally without touching your stable install:

```bash
claude --plugin-dir ./plugins/spec-test-gate
```

### DeepSeek Harness (`dsh`)

Add `github:Mohammad-Bagher-Hosseini/STG-workflow` from the **Plugins** page (or test the isolated beta channel on a dedicated profile):

```bash
dsh plugin --profile stg-beta add github:Mohammad-Bagher-Hosseini/STG-workflow#beta
```

### Google Antigravity (`agy`)

Install `Mohammad-Bagher-Hosseini/STG-workflow` from the Antigravity Plugins manager (or validate locally with `agy plugin validate ./plugins/spec-test-gate`).

---

## Canonical Command Map (Inherited Across All Adapters)

All platforms inherit their canonical command names, descriptions, and argument hints from `core/manifest.json` (in Claude Code / Claude Desktop, namespaced under `/spec-test-gate:<name>`):

| Command | Phase | What happens |
| :--- | :--- | :--- |
| `/stg-init [--advanced \| --check \| --migrate \| --force]` | Setup & Health | **Default:** 2-step Quickstart (single-pass `stg_discover_stack` + minimal override-only config). `--advanced` exposes every layer/policy option; `--check` prints health diagnostics via `stg_project_state` + plain-language summary; `--migrate` upgrades non-destructively. |
| `/stg-config [plain-language request]` | Natural Config | Translates any plain-language preference into minimal `.env` overrides with a dry-run diff preview and confirmation gate. |
| `/stg-info [question]` | Q&A & Status | Read-only interactive guide: answers questions about STG philosophy, rules, layers, and settings, or inspects `.agents/stg/` to explain current epic status and next steps. |
| `/stg-mode [list \| <preset\|custom-name> \| create <name>]` | Rigor Modes | Switches built-in presets (`lite`, `standard`, `full`) or creates/activates custom profiles in `.agents/stg/modes/<name>.env`. |
| `/stg [context]` | Phase 0 + 1 | User writes spec; AI interrogates (`QUESTION [N]` / `SUGGESTION [N.M]` / `SUGGESTION [S-K]`); user decomposes tasks into `.agents/stg/<slug>/task_queue.md`. |
| `/stg-test [T-01] [--epic slug] [--no-review]` | Phase 2 | Orchestrator extracts isolated task payloads (`stg_queue_ops`), spawns `test-author` subagent(s), and runs end-of-phase or per-task verification (`stg_verify_layers`). |
| `/stg-implement [--epic slug] [--no-review]` | Phase 3 | Enforces Active-Layers-Red gate (`stg_check_gate`), spawns isolated `implementer` subagent(s), checks frozen tests & comment policy, runs verification, and routes failures via `Runtime.ResumeSubagent`. |
| `/stg-audit [--epic slug]` | Phase 4 | Runs uncommitted-safe mutation batches (`stg_mutation_batch`, respecting `L3_ALLOW_MUTATION_AUDIT`), flags mirage tests, restores exact working-tree bytes, and confirms final All-Green. |
| `/stg-clean [--epic slug \| --mode name \| --reports \| --all]` | Cleanup | Previews and removes scoped state inside `.agents/stg/` after explicit confirmation. |

---

## Choosing a Rigor Mode

Pick the level that matches the risk of your feature (and switch anytime with `/stg-mode` or fine-tune with `/stg-config`):

| Mode | Best for | What runs |
| :--- | :--- | :--- |
| **`lite`** | Small features, prototypes, quick tries | **L1 Unit** tests on main happy paths, grouped into fewer tasks, optional audit. |
| **`standard`** *(Recommended)* | Everyday feature & API development | **L1 Unit + L2 Integration** tests on happy and failure paths, balanced tasks. |
| **`full`** | Critical modules & production releases | **L1 Unit + L2 Integration + L3 System** tests across all 4 quadrants, atomic tasks, mandatory mutation audit. |

Need full control over **override-only `.env` inheritance**, **Programmatic Tool Calling (`STG_EXEC_MODE`)**, **L1/L2/L3 layer boundaries**, **quadrants (`Q1–Q4`)**, **orthogonal review vs. verify timing**, **report modes (`terminal-auto`, `terminal-manual`, `file`)**, or **L3 external dependency policies**?

Ask `/stg-info <your question>` inside your harness or see the complete reference in **[`docs/configuration.md`](docs/configuration.md)**.

---

## What's New in v2.3.0-beta.1 (Programmatic Tool Calling)

1. **Zero-Dependency PTC Core Engine (`core/engine/`):** Shared deterministic modules (`config`, `discovery`, `queue`, `gates`, `runner`, `mutator`, `dispatch`) exposed via both a bundled zero-dependency **stdio MCP server** (`bin/stg-mcp.mjs` / `plugins/spec-test-gate/.mcp.json`) and a single-shot **script runner** (`bin/stg-exec.mjs` / `plugins/spec-test-gate/runtime/stg-exec.mjs`).
2. **Hard Gates in Code (`stg_check_gate`):** Active-Layers-Red gate, Frozen-Tests git diff guard, and standalone-line Comment Policy check are verified deterministically instead of relying on LLM text inspection alone.
3. **Filtered Verification & Guaranteed Cleanup (`stg_verify_layers`):** Runs `ENV_UP` -> `HEALTHCHECK` -> `PREPARE` -> `CMD` -> guaranteed `try/finally` `ENV_DOWN`, redacts secrets from `L3_EXTERNAL_ENV_FILE`, filters out noisy passing output, and maps failures directly to `T-[N]`.
4. **Uncommitted-Safe Phase 4 Mutations (`stg_mutation_batch`):** Snapshots exact working-tree bytes before injecting temporary faults and restores them in `finally` — fixing the risk of losing uncommitted Phase 3 edits under `git checkout`.
5. **Instant Kill-Switch & Beta Trace (`STG_EXEC_MODE`):** Set `STG_EXEC_MODE="direct-tools"` anytime (or via `/stg-config`) to fall back immediately to native harness tools; metadata-only beta traces log to gitignored `.agents/stg/reports/beta-trace.jsonl`.

---

## Optional Headless / Automation CLI (`bin/stg.mjs`)

For CI, scripting, or managing multiple hosts from one command (completely optional — regular users do everything inside their harness):

```bash
npx github:Mohammad-Bagher-Hosseini/STG-workflow#beta install
npx github:Mohammad-Bagher-Hosseini/STG-workflow#beta update --project --check
npx github:Mohammad-Bagher-Hosseini/STG-workflow#beta init
npx github:Mohammad-Bagher-Hosseini/STG-workflow#beta doctor
```

---

## Repository Architecture, SemVer Discipline & Syncing Adapters

```text
core/                            # Single Source of Truth
  manifest.json                  # Canonical metadata, defaults, layers, presets, commands
  rules/workflow.md              # Universal rules, PTC capability, gates, defaults
  phases/*.md                    # Phase specs (init, config, info, mode, spec, test, implement, audit, clean)
  agents/*.md                    # Personas (orchestrator, spec-reviewer, test-author, implementer, auditor)
  templates/                     # stack.env, layers/{l1,l2,l3}.env, test-rules.md, task_queue.md
  engine/                        # Zero-dep PTC core modules (config, discovery, queue, gates, runner, mutator, dispatch, mcp-server)

adapters/                        # Platform capability bindings (UI.AskInteractive, Spawn/ResumeSubagent, ProgrammaticExec)
  claude/
  dsh/
  antigravity/

docs/configuration.md            # Full configuration, layer, mode, PTC & advanced tuning reference
lib/index.js                     # DeepSeek Harness runtime loader (reads core/ directly)
bin/stg.mjs                      # Optional zero-dep GitHub-first CLI (shares core/engine/config.mjs)
bin/stg-exec.mjs                 # Single-shot PTC CLI runner
bin/stg-mcp.mjs                  # Zero-dep JSON-RPC 2.0 stdio MCP server
tests/engine.test.mjs            # Zero-dep node:test sandbox test suite
scripts/sync-adapters.mjs        # Syncs static Claude & Antigravity bundles + runtime/ + .mcp.json
plugins/spec-test-gate/          # Synced self-contained Claude Code & Google Antigravity plugin bundle
```

**SemVer Release Discipline:** Any change in `core/` (including preset values, defaults, engine modules, or rules) MUST bump `version` in `core/manifest.json` and `package.json`, then regenerate and verify static adapters so host plugin caches deliver the update cleanly:

```bash
npm run sync
npm run sync:check
npm test
```

## License

MIT
