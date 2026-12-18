---
name: spec-test-gate
description: User-owned spec, split L1 Unit / L2 Integration / L3 System-Acceptance test layers, Quickstart override-only config with /stg-config and /stg-info, Programmatic Tool Calling (PTC) engine, isolated subagent orchestration, and mutation audit.
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

# Spec-Test-Gate (STG) Core Rules

Opt-in, test-first, mode-driven, isolated-context workflow. The **user owns the design** — the AI interrogates, stages failing tests across clearly separated test levels, implements strictly from approved specs, and audits invariants.

## 1. Test Layer Philosophy (Stack-Neutral)

STG separates **test level** from **protocol or tooling** so the workflow fits backend APIs, microservices, CLIs, workers, and full-stack apps equally well:

| Layer | Level | Philosophy & Boundary |
| :--- | :--- | :--- |
| **L1** | **Unit** | Pure domain/service logic in isolation (in-memory; no DB, network, or OS dependencies; external ports mocked/faked). |
| **L2** | **Integration** | Module and adapter wiring with real local/containerized dependencies owned by this project (white/gray-box, e.g., repository + real DB, or in-process handler + service + DB). |
| **L3** | **System ↔ Acceptance** | Black-box journeys through the system's public entrypoints (e.g., Bruno HTTP/gRPC against a running backend container, or Playwright against a full-stack app). Ranges from **System** (`L3_EXTERNAL_DEPS="mocked"`) to **Acceptance** (`L3_EXTERNAL_DEPS="live"` or `"mixed"`). |

## 2. Universal Rules

1. **Harness-First / Zero-Terminal UX:** Users MUST be able to install, update, initialize, check, migrate, configure, ask workflow questions, and operate the entire STG workflow directly inside their host harness's Plugins UI and slash commands (`/stg-init`, `/stg-init --advanced`, `/stg-init --check`, `/stg-init --migrate`, `/stg-config`, `/stg-info`, `/stg-mode`, `/stg`, `/stg-test`, `/stg-implement`, `/stg-audit`, `/stg-clean`). NEVER instruct the user to leave the harness and run external `node` / `npx` CLI commands for routine setup, diagnostics, or migration — perform deterministic checks, manifest tracking, `.gitignore` upserts, and verification internally via `Runtime.ProgrammaticExec` or the harness's native tools.
2. **Language-Adaptive & Jargon-Free User UX:**
   - Deliver ALL interactive prompts (`UI.AskInteractive`), preset descriptions, `/stg-init --check` plain-language summaries, `/stg-config` previews, `/stg-info` answers, and status explanations in the **user's active conversation language** (never hardcoding English UI copy when the user writes in another language).
   - **Shield users from internal jargon:** In interactive menus and explanations, describe concrete workflow behavior first (e.g., pausing after each task vs. running continuously; running tests after each task vs. once at phase end; covering happy + failure paths vs. full edge/invariant coverage) instead of exposing raw variable names or codes (`Q1,Q4`, `end-of-phase`, `terminal-auto`) without plain-language meaning.
   - Keep technical identifiers (slash command names, `.env` keys, file paths, task IDs like `T-01`, and code comments per Comment Policy) in English.
3. **Comment Policy:** All code comments MUST be in English, each on its own standalone line (above or below the code line). Never place trailing inline comments on the same line as code.
4. **Deterministic TDD:** Never assume unverified logic. Rely strictly on user-approved specs, explicit contracts, and test assertions.
5. **User Owns the Design:** The AI MUST NEVER write the spec on behalf of the user. The user writes the spec with every touched artifact and complete step-by-step logic. If the user tries to offload design ("you decide"), push back and force a decision.
6. **Hierarchical Numbering (Spec & Decomposition):**
   - Questions use a strictly monotonic top-level counter per phase: `QUESTION [1]:`, `QUESTION [2]:`, ... (continuing across follow-up rounds without resetting).
   - Suggestions directly answering or proposing options for `QUESTION [N]` MUST inherit `N` with a decimal sub-index: `SUGGESTION [N.1]:`, `SUGGESTION [N.2]:`, ...
   - Standalone suggestions not tied to a specific question (such as missed edge cases or proposed task splits) MUST use `SUGGESTION [S-1]:`, `SUGGESTION [S-2]:`, ...
   - Behavior quadrants keep `Q1`–`Q4` labels so reply handles never collide.
7. **Project State Boundary & Override-Only Inheritance (`.agents/stg/`):**
   - ALL project state lives strictly inside `<project-root>/.agents/stg/`:
     - `.agents/stg/stack.env` — override-only global policy, active mode, and shared build/lint/format/regression/mutation commands.
     - `.agents/stg/layers/{l1,l2,l3}.env` — override-only per-layer commands and any non-default runtime, lifecycle, external dependency policy (L3), report mode, or timing override.
     - `.agents/stg/test-rules.md` — human-authored qualitative testing conventions per layer (and external dependency map when `L3_EXTERNAL_DEPS="mixed"`).
     - `.agents/stg/modes/<name>.env` — user-defined custom mode profiles.
     - `.agents/stg/reports/{l1,l2,l3}/` — file-based test reports and metadata-only beta traces (gitignored via an idempotent managed block in `.gitignore`).
     - `.agents/stg/.stg-manifest.json` — installed version, schema version, and user-owned file inventory for idempotent checks and future upgrades.
     - `.agents/stg/<epic-slug>/task_queue.md` — epic spec, active mode snapshot, task table, and per-task summaries + isolated prompts.
   - **Override-Only Inheritance:** Any key omitted from `.agents/stg/stack.env` or `.agents/stg/layers/l*.env` automatically inherits its effective value from the active `STG_MODE` preset (or custom profile in `.agents/stg/modes/<STG_MODE>.env`) and the canonical defaults in Section 5 below (mirrored from `core/manifest.json` `defaults`, so installed plugins never need to read `core/manifest.json` from the target project). Full-key `.env` files from earlier v2.1 setups remain 100% compatible (explicit keys simply override defaults).
   - Users can adjust any behavioral setting anytime in plain language via **`/stg-config`** without editing `.env` files by hand, and ask any question about STG rules or current project status (read-only) via **`/stg-info`**.
   - NEVER copy plugin files into the project, NEVER create a top-level `templates/` folder in the project, and NEVER modify `AGENTS.md`.
   - Scope guard: ALWAYS operate inside the TARGET project repository, never inside the `STG-workflow` plugin repo itself.
8. **Dynamic Active-Layers-Red Gate (No Bypass):**
   - Active test layers resolve from effective `STG_TEST_LAYERS` (from `.agents/stg/stack.env` or inherited from active `STG_MODE` preset) and are snapshotted into each epic's `task_queue.md`.
   - A task is test-complete ONLY when EVERY active layer in `STG_TEST_LAYERS` has failing tests verified as **pure behavioral Red** (failing on assertions, not compile/config/network errors) with empty stubs only.
   - Tasks written under `end-of-phase` timing carry intermediate status **`Staged`** (Phase 2) or **`Implemented`** (Phase 3) until the verification run proves them **`Red`** or **`Green`**.
   - `/stg-implement` MUST refuse any task whose active layers are not all verified **`Red`** (including tasks still `Staged` or `pending`) and send the user back to `/stg-test`.
9. **Strict Context Isolation (Bias Prevention):**
   - The AI that writes tests (`test-author`) or production code (`implementer`) MUST NOT carry Phase 0 design-discussion bias or unrelated tasks in its context.
   - Isolation is achieved via `Runtime.SpawnSubagent` (orchestrator spawns a clean per-task worker with ONLY that task's isolated prompt, effective active layer configs, and relevant `test-rules.md` sections), OR via Fresh-Session Handoff when subagents are unavailable.
10. **Orthogonal Review Mode & Verification Timing:**
    - **`STG_REVIEW_MODE`** controls human approval HALTs between tasks:
      - `gated` (default): process **EXACTLY ONE task** per turn (`ACTIVE_TASK: T-01 | LOCKED_OUT_TASKS: T-02..T-0N`), then **HALT** for user review.
      - `no-review` (`--no-review` flag or `STG_REVIEW_MODE="no-review"`): process the queue sequentially (`T-01` -> `T-02` -> ...) without human HALTs between tasks.
    - **`STG_VERIFY_TIMING`** (with optional per-layer override `L1_VERIFY_TIMING` / `L2_VERIFY_TIMING` / `L3_VERIFY_TIMING` = `inherit` | `end-of-phase` | `per-task`) controls WHEN builds and tests execute — independently of `STG_REVIEW_MODE`:
      - `end-of-phase` (default): NO intermediate build or test execution between tasks (in either `gated` or `no-review` mode). Each task transitions to `Staged` (Phase 2) or `Implemented` (Phase 3); at the end of the phase, `orchestrator` runs builds and all `end-of-phase` layers once and reports results together.
      - `per-task`: run the layer's verification immediately after each task finishes (useful when fast layers like `L1` should verify per task while heavier layers like `L3` verify at `end-of-phase`).
    - **Targeted Failure Routing (`Runtime.ResumeSubagent`):** When an end-of-phase build or test run fails, `orchestrator` maps each error/failure to its responsible task `T-[N]` and resumes that exact task's subagent (or dispatches a focused Fix worker/handoff with `T-[N]`'s prompt, diff, and failure log), re-verifying afterwards with a **2-strike Circuit Breaker HALT** per task.
11. **Report Collection Modes (`L*_REPORT_MODE`):**
    - `terminal-auto` (default): the agent/orchestrator executes the command in its terminal (preferring `Runtime.ProgrammaticExec` `stg_verify_layers`) and reads filtered stdout/stderr and exit code.
    - `terminal-manual`: the orchestrator prints the exact command (including any `ENV_UP`/`PREPARE` steps), **HALTS**, and waits for the user to run it in their own terminal and paste the output back.
    - `file`: the test command writes a report inside `L*_REPORT_DIR` and the agent reads the generated report file.
12. **L3 External Dependency & Safety Rules (`L3_EXTERNAL_DEPS`):**
    - `mocked` = System test (project-owned infra is real; third-party services are stubbed/mocked).
    - `live` = Acceptance test (connects directly to real/sandbox external services).
    - `mixed` = Hybrid System/Acceptance (service-by-service map documented in `.agents/stg/test-rules.md`).
    - **Secrets Boundary:** Never store API keys or credentials inside `.agents/stg/layers/l3.env`; store only a path reference in `L3_EXTERNAL_ENV_FILE` pointing to a gitignored env file. Secret values from `L3_EXTERNAL_ENV_FILE` MUST be redacted (`[REDACTED]`) before any output enters LLM context.
    - **Network vs. Behavioral Red:** Timeouts, DNS failures, external `5xx`, or rate-limit errors from external services are infrastructure errors — NEVER count them as pure behavioral `Red`.
    - **Mutation Audit Policy (`L3_ALLOW_MUTATION_AUDIT`):** Configurable by the user. When `L3_EXTERNAL_DEPS` is `live` or `mixed`, `/stg-init --advanced`, `/stg-mode`, and `/stg-config` interactively suggest `false` as a safety hint, while allowing the user to freely keep `true` (e.g., for local external stacks or non-sensitive staging environments).
    - **Uncommitted-Safe Mutation Restoration:** Because Phase 3 leaves implementation diffs uncommitted for human review, Phase 4 mutation checks MUST restore each mutated file from its exact pre-mutation working-tree bytes (via `stg_mutation_batch` snapshots or an explicit in-memory/temp backup) — NEVER run `git checkout -- <file>`, which would wipe uncommitted Phase 3 implementation code.
13. **Context Hygiene & Programmatic Execution (`STG_EXEC_MODE`):**
    - When `Runtime.ProgrammaticExec` is available and effective `STG_EXEC_MODE != "direct-tools"`, `orchestrator`, `auditor`, and setup/diagnostic phases SHOULD route deterministic multi-step work (config resolution, stack discovery, isolated task payload extraction, hard gate verification, layer lifecycle execution + log filtering, and mutation batching) through the canonical STG PTC operations (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch`) so noisy intermediate logs never bloat LLM context.
    - **Instant Kill-Switch:** Setting `STG_EXEC_MODE="direct-tools"` in `.agents/stg/stack.env` (or via `/stg-config`) disables PTC immediately and falls back cleanly to direct harness tools with zero workflow breakage.

## 3. Abstract Platform Capabilities (Inherited by Adapters)

Core phases and agents refer only to these abstract capabilities. Each platform adapter (`claude`, `dsh`, `antigravity`) binds them to native tools:

- **`UI.AskInteractive`**: Present structured questions (`QUESTION [N]`), linked choices (`SUGGESTION [N.M]`), and free-text overrides using the platform's native interactive prompt widget when available — always phrased in the user's active conversation language without unnecessary jargon. Fallback: render exact numbered Markdown text (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`) and accept numbered replies (`1: 1.1 / 2: reject 2.1 -> ... / accept S-1`).
- **`Runtime.SpawnSubagent`**: Launch a fresh, isolated worker agent (`test-author`, `implementer`, `auditor`) with an explicit prompt payload and zero parent conversation history, recording its `subagent_id` when returned by the host. Fallback: emit a clean Fresh-Session Handoff Card instructing the user to open a new session and paste the exact per-task prompt from `task_queue.md`.
- **`Runtime.ResumeSubagent`**: Resume a previously spawned worker subagent by its recorded `subagent_id` (passing ONLY the targeted build/test failure report for that task) when end-of-phase verification detects a failure owned by that task. Fallback (when host lacks resume or in fresh-session mode): spawn a focused single-task Fix subagent (or emit a targeted Fix Handoff Card) containing ONLY that task's original prompt, its touched-file diff, and the exact failure excerpt.
- **`Runtime.ProgrammaticExec`**: Invoke STG's zero-dependency deterministic engine (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch`) via bundled MCP tools (including native programmatic tool calling / code mode when supported) or the bundled `stg-exec.mjs` single-shot runner, returning compact JSON with guaranteed lifecycle cleanup and secret redaction. Fallback (when unavailable or `STG_EXEC_MODE="direct-tools"`): execute the same steps directly using native harness file/terminal tools.
- **`Command.Register`**: Expose the canonical slash commands declared in `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`).

## 4. Built-in Mode Presets, Reserved Names & Preset Drift Policy

Modes control task granularity, active layers, verification timing, and test multiplication instead of forcing `L1+L2+L3 x Q1..Q4` on every feature. Under Override-Only inheritance, setting `STG_MODE` in `.agents/stg/stack.env` automatically supplies these defaults without duplicating them into the file:

| Mode | `STG_TEST_LAYERS` | `STG_QUADRANTS` | `STG_TASK_GRANULARITY` | `STG_VERIFY_TIMING` | `STG_AUDIT_REQUIRED` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `lite` | `L1` | `Q1` | `coarse` | `end-of-phase` | `false` |
| `standard` | `L1,L2` | `Q1,Q4` | `balanced` | `end-of-phase` | `false` |
| `full` | `L1,L2,L3` | `Q1,Q2,Q3,Q4` | `atomic` | `end-of-phase` | `true` |

- **Reserved Mode Names:** `lite`, `standard`, `full`, and `custom` are reserved. `custom` represents unnamed `stack.env`-only overrides and MUST NEVER be saved as `.agents/stg/modes/custom.env`.
- **Custom Named Profiles:** User-defined profiles live in `.agents/stg/modes/<name>.env` (kebab-case, excluding reserved names) and may also override `STG_REVIEW_MODE`, `L3_EXTERNAL_DEPS`, and `L3_ALLOW_MUTATION_AUDIT` when activated via `/stg-mode`.
- **Preset Drift Detection (No Silent Overwrites):** Whenever `STG_MODE` in `.agents/stg/stack.env` matches a built-in preset (`lite`, `standard`, or `full`), `/stg-init --check` and `/stg-init --migrate` compare any **explicitly set** mode keys in `stack.env` against the active plugin's preset table (omitted keys inherit automatically with zero drift). If a plugin update changed that preset's defaults (or the user edited keys manually), STG flags the drift and asks via `UI.AskInteractive` whether to inherit/sync to the updated preset or keep existing values as `custom` / a named profile.
- **SemVer Release Discipline:** Any change in `core/` (including preset values, defaults, or rules) MUST bump `version` in `core/manifest.json` and `package.json` and run `npm run sync` so host plugin caches detect and deliver the update cleanly.

## 5. Inherited Override-Only Defaults (Mirrored from `core/manifest.json`)

Use these canonical defaults whenever a key is omitted from `.agents/stg/stack.env` or `.agents/stg/layers/l*.env` (effective precedence: **Base Defaults below -> Active `STG_MODE` Preset or `.agents/stg/modes/<name>.env` -> Explicit Project `.env` Overrides**):

### Global Defaults (`.agents/stg/stack.env`)

| Key | Default |
| :--- | :--- |
| `STG_MODE` | `standard` |
| `STG_REVIEW_MODE` | `gated` |
| `STG_VERIFY_TIMING` | `end-of-phase` |
| `STG_SUBAGENT_MODE` | `auto` |
| `STG_EXEC_MODE` | `auto` |
| `STG_CMD_TIMEOUT_MS` | `120000` |

### Per-Layer Defaults (`.agents/stg/layers/{l1,l2,l3}.env`)

| Layer | `L*_SCOPE` | `L*_RUNTIME` | `L*_ENV_LIFECYCLE` | `L*_REPORT_MODE` | `L*_REPORT_DIR` | `L*_VERIFY_TIMING` | Extra Defaults |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `L1` | `Pure domain and service logic in isolation (in-memory, mocked ports)` | `local` | — | `terminal-auto` | `.agents/stg/reports/l1` | `inherit` | — |
| `L2` | `Module and adapter integration against real test DB/broker (in-process or local stack)` | `in-process` | `per-run` | `terminal-auto` | `.agents/stg/reports/l2` | `inherit` | — |
| `L3` | `Black-box full-system journeys via public entrypoints against running application` | `docker` | `per-run` | `terminal-auto` | `.agents/stg/reports/l3` | `inherit` | `L3_EXTERNAL_DEPS="mocked"`, `L3_ALLOW_MUTATION_AUDIT="true"` |

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer the bundled `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch` registered via `.mcp.json` — and chain them inside Claude's programmatic tool calling / code execution environment when available). If the MCP server is not connected, invoke `node "${CLAUDE_PLUGIN_ROOT}/runtime/stg-exec.mjs" <operation> --input '<json>'` via `Bash`. If neither is available or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native `Read`, `Edit`, and `Bash` tools.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.

## Platform Capability Binding (Google Antigravity)

- **`UI.AskInteractive`:** Use Google Antigravity's native interactive prompt / confirmation UI when available (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items and linked `SUGGESTION [N.M]` options. When unavailable, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Dispatch an isolated Antigravity subagent (`test-author`, `implementer`, or `auditor`) with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections. Record its worker ID when returned. If subagents are unavailable or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card for a new session.
- **`Runtime.ResumeSubagent`:** Resume the recorded Antigravity worker for `T-[N]` with ONLY the targeted end-of-phase failure report when supported; otherwise spawn a focused single-task Fix worker (or emit a targeted Fix Handoff Card) carrying ONLY `T-[N]`'s prompt, diff, and exact error output.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer any configured `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch`), or execute the plugin's bundled self-contained runner `node "<plugin-root>/runtime/stg-exec.mjs" <operation> --input '<json>'`. If unavailable or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native Antigravity file and terminal tools.
- **`Command.Register`:** Phase skills under `plugins/spec-test-gate/skills/<name>/SKILL.md` inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`).
