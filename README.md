# Spec-Test-Gate (STG) v2.2

Core-driven, test-first, subagent-isolated workflow for AI-assisted software engineering — with a **single source of truth (`core/`)** inherited by **Claude Code / Claude Desktop**, **DeepSeek Harness (`dsh`)**, and **Google Antigravity (`agy`)**.

> **Why `STG` and not `STIG`?**
> Implementation (`I`) is intentionally omitted from the name. In the age of AI coding agents, generating implementation code has become the cheapest, most effortless step — almost a commodity. What actually protects your codebase from silent bugs and cognitive debt is **Spec** (human-owned design), **Test** (failing behavioral contracts first), and **Gate** (isolated execution, human review, and adversarial mutation audit).

---

## How STG Works (3-Minute Quickstart)

Every feature moves through five clear steps inside your AI harness — zero terminal setup required:

1. **Init (`/stg-init`)** — Auto-detects your project's test/build commands and lets you pick a rigor level (`lite`, `standard`, or `full`) in 2 quick steps. Writes minimal **override-only** config files under `.agents/stg/`.
2. **Spec (`/stg`)** — You describe the feature; the AI challenges ambiguities with numbered questions (`QUESTION [1]` / `SUGGESTION [1.1]`) and breaks the approved spec into independent tasks.
3. **Test (`/stg-test`)** — Isolated worker subagents write failing behavioral tests (**Red**) and empty stubs — zero production logic yet.
4. **Implement (`/stg-implement`)** — Refuses to run until active test layers are verified Red. Isolated workers write minimal production code to turn tests **Green** while test files remain frozen.
5. **Gate (`/stg-audit` + Human Review)** — Injects controlled temporary bugs to verify your tests actually catch failures (flagging weak *mirage tests*), restores clean code, and leaves uncommitted diffs ready for your review.

> **Have a question or want to tweak behavior without touching `.env` files?**
> - Run **`/stg-info`** anytime to ask questions about STG concepts, rules, or your current project status (100% read-only, in your conversation language) — e.g. `/stg-info What is the difference between L2 and L3?` or `/stg-info Where am I right now and what should I run next?`
> - Run **`/stg-config`** and describe any behavior change in plain language (in English, Persian, or whatever language you chat in) — e.g. `/stg-config My L2 Docker tests are slow — only run them at the end of the phase` or `/stg-config Don't pause after every task; run continuously`. STG previews the exact minimal override and asks for confirmation before touching any file.

---

## Installation & Updates

Install directly inside your AI harness — no manual cloning required.

### DeepSeek Harness (`dsh`)

**Recommended — Install from npm (enables automatic update checks & 1-click updates in the DSH Plugins page):**

1. Open the **Plugins** page in DeepSeek Harness and click **Add plugin**.
2. Enter **`dsh-spec-test-gate`** and click **Install**.
3. Once enabled, invoke `/stg-init`, `/stg-config`, `/stg-info`, `/stg-mode`, `/stg`, `/stg-test`, `/stg-implement`, `/stg-audit`, and `/stg-clean` directly in any project session (`lib/index.js` loads `core/` dynamically at runtime).

Or install from your terminal via the DSH CLI:

```bash
dsh plugin --profile web add dsh-spec-test-gate
```

- **Updating:** Open the **Plugins** page and refresh — DSH checks npm automatically, displays an **Update available** badge for newer releases, and lets you upgrade with one click.
- **Migrating from an older GitHub URL install:** DSH does not check for updates on GitHub-URL installs (`github:Mohammad-Bagher-Hosseini/STG-workflow`). Remove the old GitHub copy once from the **Plugins** page, then reinstall **`dsh-spec-test-gate`** so all future releases update in one click.
- **GitHub URL fallback (manual updates only):** If you cannot reach npm, you can still install `github:Mohammad-Bagher-Hosseini/STG-workflow`, but you will need to uninstall and reinstall it manually for each new version.

### Claude Code (Terminal CLI & Desktop App)

#### Claude Code Terminal (CLI)

Install from inside a `claude` session:

```text
/plugin marketplace add Mohammad-Bagher-Hosseini/STG-workflow
/plugin install spec-test-gate@spec-test-gate-marketplace
```

Or directly from your shell:

```bash
claude plugin marketplace add Mohammad-Bagher-Hosseini/STG-workflow
claude plugin install spec-test-gate@spec-test-gate-marketplace
```

To update later (in-session or from your shell):

```text
/plugin marketplace update spec-test-gate-marketplace
/plugin update spec-test-gate@spec-test-gate-marketplace
```

```bash
claude plugin marketplace update spec-test-gate-marketplace
claude plugin update spec-test-gate@spec-test-gate-marketplace
```

#### Claude Desktop (Code Tab)

1. Open the **Code** tab in Claude Desktop.
2. In a session (or via the **Plugins** menu), add the marketplace and install the plugin:

```text
/plugin marketplace add Mohammad-Bagher-Hosseini/STG-workflow
/plugin install spec-test-gate@spec-test-gate-marketplace
```

3. To update later in Claude Desktop, run `/plugin marketplace update spec-test-gate-marketplace` followed by `/plugin update spec-test-gate@spec-test-gate-marketplace`.

After installing or updating in either Claude Code CLI or Claude Desktop, run `/spec-test-gate:stg-init` (or `/spec-test-gate:stg-init --check` / `--migrate`) inside your target project to initialize or upgrade `.agents/stg/`.

### Google Antigravity (`agy`)

**Antigravity UI (Plugins Manager):**

1. Open the **Plugins** manager in Google Antigravity.
2. Install **`Mohammad-Bagher-Hosseini/STG-workflow`** (loads `plugins/spec-test-gate/.antigravity-plugin/plugin.json` with all synced phase skills, agents, and templates).
3. Run `/stg-init` inside your workspace to configure `.agents/stg/`.

**Antigravity Terminal (CLI):**

```bash
agy plugin install Mohammad-Bagher-Hosseini/STG-workflow
```

- **Updating:** Update from the Antigravity **Plugins** manager or re-run `agy plugin install Mohammad-Bagher-Hosseini/STG-workflow`, then run `/stg-init --check` (or `--migrate`) in your project.

---

## Canonical Command Map (Inherited Across All Adapters)

All platforms inherit their canonical command names, descriptions, and argument hints from `core/manifest.json` (in Claude Code / Claude Desktop, namespaced under `/spec-test-gate:<name>`):

| Command | Phase | What happens |
| :--- | :--- | :--- |
| `/stg-init [--advanced \| --check \| --migrate \| --force]` | Setup & Health | **Default:** 2-step Quickstart (auto-detects commands + writes minimal override-only config). `--advanced` exposes every layer/policy option; `--check` prints health diagnostics + plain-language summary; `--migrate` upgrades non-destructively. |
| `/stg-config [plain-language request]` | Natural Config | Translates any plain-language preference into minimal `.env` overrides with a clear before/after preview and confirmation gate. |
| `/stg-info [question]` | Q&A & Status | Read-only interactive guide: answers questions about STG philosophy, rules, layers, and settings, or inspects `.agents/stg/` to explain current epic status and next steps. |
| `/stg-mode [list \| <name> \| create <name>]` | Rigor Modes | Switches built-in presets (`lite`, `standard`, `full`) or creates/activates custom profiles in `.agents/stg/modes/<name>.env`. |
| `/stg [context]` | Phase 0 + 1 | User writes spec; AI interrogates (`QUESTION [N]` / `SUGGESTION [N.M]` / `SUGGESTION [S-K]`); user decomposes tasks into `.agents/stg/<slug>/task_queue.md`. |
| `/stg-test [T-01] [--epic slug] [--no-review]` | Phase 2 | Orchestrator spawns isolated `test-author` subagent(s) to stage failing behavioral Red tests across active layers. |
| `/stg-implement [--epic slug] [--no-review]` | Phase 3 | Enforces Active-Layers-Red gate, spawns isolated `implementer` subagent(s), runs verification, and routes failures via `Runtime.ResumeSubagent`. |
| `/stg-audit [--epic slug]` | Phase 4 | Runs mutation audit across eligible active layers, flags mirage tests, reverts mutations, and confirms final All-Green. |
| `/stg-clean [--epic slug \| --mode name \| --reports \| --all]` | Cleanup | Previews and removes scoped state inside `.agents/stg/` after explicit confirmation. |

---

## Choosing a Rigor Mode

Pick the level that matches the risk of your feature (and switch anytime with `/stg-mode` or fine-tune with `/stg-config`):

| Mode | Best for | What runs |
| :--- | :--- | :--- |
| **`lite`** | Small features, prototypes, quick tries | **L1 Unit** tests on main happy paths, grouped into fewer tasks, optional audit. |
| **`standard`** *(Recommended)* | Everyday feature & API development | **L1 Unit + L2 Integration** tests on happy and failure paths, balanced tasks. |
| **`full`** | Critical modules & production releases | **L1 Unit + L2 Integration + L3 System** tests across all 4 quadrants, atomic tasks, mandatory mutation audit. |

Need full control over **override-only `.env` inheritance**, **L1/L2/L3 layer boundaries**, **quadrants (`Q1–Q4`)**, **orthogonal review vs. verify timing**, **report modes (`terminal-auto`, `terminal-manual`, `file`)**, or **L3 external dependency policies**?

Ask `/stg-info <your question>` inside your harness or see the complete reference in **[`docs/configuration.md`](docs/configuration.md)**.

---

## What's New in v2.2

1. **2-Step Quickstart `/stg-init` (with `--advanced` Opt-In):** Auto-discovers project commands and gets you running in 2 prompts instead of walking through 30+ settings up front.
2. **Override-Only `.env` Inheritance:** Omitted keys in `.agents/stg/stack.env` and `.agents/stg/layers/l*.env` inherit cleanly from your active preset and `core/manifest.json` — keeping project config files tiny and eliminating unnecessary preset drift.
3. **Plain-Language `/stg-config`:** Describe any workflow tweak in your own words and language; STG maps it to exact override keys, previews the diff, and asks before saving.
4. **Read-Only `/stg-info` Skill & Command:** Ask any question about STG rules, test layers, gates, or your current project's workflow progress directly inside your harness without touching files.
5. **Language-Adaptive & Jargon-Free UX:** Interactive menus, preset explanations, `--check` summaries, and `/stg-info` answers automatically match the user's active conversation language and explain concrete behavior instead of raw internal codes.

---

## Optional Headless / Automation CLI (`bin/stg.mjs`)

For CI, scripting, or managing multiple hosts from one command (completely optional — regular users do everything inside their harness):

```bash
npx dsh-spec-test-gate install
npx dsh-spec-test-gate update --project --check
npx dsh-spec-test-gate init
npx dsh-spec-test-gate doctor
```

(You can also substitute `github:Mohammad-Bagher-Hosseini/STG-workflow` in place of `dsh-spec-test-gate`.)

---

## Repository Architecture, SemVer Discipline & Syncing Adapters

```text
core/                            # Single Source of Truth
  manifest.json                  # Canonical metadata, defaults, layers, presets, commands
  rules/workflow.md              # Universal rules, language-adaptive UX, gates, capabilities
  phases/*.md                    # Phase specs (init, config, info, mode, spec, test, implement, audit, clean)
  agents/*.md                    # Personas (orchestrator, spec-reviewer, test-author, implementer, auditor)
  templates/                     # stack.env, layers/{l1,l2,l3}.env, test-rules.md, task_queue.md

adapters/                        # Platform capability bindings (UI.AskInteractive, Spawn/ResumeSubagent)
  claude/
  dsh/
  antigravity/

docs/configuration.md            # Full configuration, layer, mode & advanced tuning reference
lib/index.js                     # DeepSeek Harness runtime loader (reads core/ directly)
bin/stg.mjs                      # Optional zero-dep GitHub-first CLI for automation/headless workflows
scripts/sync-adapters.mjs        # Syncs static Claude & Antigravity files from core/ + adapters/
plugins/spec-test-gate/          # Synced Claude Code & Google Antigravity plugin bundle
```

**SemVer Release Discipline:** Any change in `core/` (including preset values, defaults, or rules) MUST bump `version` in `core/manifest.json` and `package.json`, then regenerate and verify static adapters so host plugin caches deliver the update cleanly:

```bash
npm run sync
npm run sync:check
```

**Publishing to npm (DSH Auto-Updates):** Publishing a GitHub Release (e.g. tag `v2.2.2` matching `package.json` and `core/manifest.json`) automatically triggers `.github/workflows/publish.yml` to verify adapter sync, syntax, and version alignment before publishing `dsh-spec-test-gate` to npm with provenance.

---

## How to Contribute

Contributions — bug fixes, adapter improvements, documentation polish, and workflow enhancements — are welcome!

### 1. Branching & Pull Request Flow

- Always branch off **`beta`** (never commit directly to `main`):
  ```bash
  git fetch origin
  git checkout -b fix/short-description origin/beta
  ```
- Open your Pull Request targeting **`beta`**. Releases are promoted from `beta` into `main` via PR after GitHub Actions checks pass.

### 2. Editing Rules & Single Source of Truth

- Edit canonical workflow definitions under `core/`, platform bindings under `adapters/`, or runtime/CLI code in `lib/index.js`, `bin/stg.mjs`, and `scripts/sync-adapters.mjs`.
- **Never hand-edit generated files under `plugins/spec-test-gate/`.** Run `npm run sync` to regenerate them from `core/` + `adapters/` + `assets/`.
- **Comment style:** Write all code comments in English on standalone lines above or below the code (no trailing inline comments).
- **Scope guard:** Never run `/stg-init` or commit `.agents/stg/` project state inside the `STG-workflow` repository itself.

### 3. Local Verification Before Opening a PR

Run the same checks enforced by GitHub Actions (`.github/workflows/sync-check.yml`):

```bash
npm run sync
npm run sync:check
node --check lib/index.js && node --check bin/stg.mjs && node --check scripts/sync-adapters.mjs
npm pack --dry-run
```

### 4. Version Bumps (Maintainers)

- For releases, bump the SemVer version across `core/manifest.json`, `package.json`, `.claude-plugin/marketplace.json`, and `core/phases/init.md`, run `npm run sync`, and verify `npm run sync:check`.
- Merge `beta` → `main` once `Verify adapter sync & packaging` is green (keep the `beta` branch intact), then publish a matching GitHub Release tag (e.g. `v2.2.3`) to trigger `.github/workflows/publish.yml`.

---

## License

MIT
