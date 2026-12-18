---
description: Stage failing Red tests for active layers (L1 Unit, L2 Integration, L3 System/Acceptance) via isolated test-author subagents with configurable review and verification timing.
argument-hint: "[T-01] [--epic slug] [--no-review]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Test Staging (`/stg-test` — Phase 2)

Stage failing behavioral Red tests (and minimal empty stubs only) for tasks in `.agents/stg/<slug>/task_queue.md` using the `orchestrator` + isolated `test-author` architecture, respecting per-layer configs (`.agents/stg/layers/l*.env`), `Runtime.ProgrammaticExec`, and effective verification timing (`end-of-phase` vs `per-task`).

## Syntax

```text
/stg-test [T-01] [--epic <slug>] [--no-review]
```

## Argument Contract & Scope Lock

- Prefer `Runtime.ProgrammaticExec` (`stg_project_state` inspect + `stg_queue_ops` `list_epics` / `next_pending`) when available and effective `STG_EXEC_MODE != "direct-tools"` to resolve config and epic state in minimal turns:
  - If `--epic <slug>` is given, use `.agents/stg/<slug>/task_queue.md`.
  - If omitted and exactly one `.agents/stg/*/task_queue.md` exists, use it.
  - If several exist, ask the user which epic via `UI.AskInteractive` (or text) and HALT.
- Resolve effective config from `.agents/stg/stack.env`, active `.agents/stg/layers/l*.env` files, `.agents/stg/test-rules.md`, active `STG_MODE` preset/profile, and `core/manifest.json` `defaults`.
- Determine effective review mode:
  - `--no-review` flag -> `no-review` mode.
  - Otherwise inherit effective `STG_REVIEW_MODE` (default `gated`).
- Determine effective verification timing per active layer:
  - For each active layer `L*`, use `L*_VERIFY_TIMING` if `per-task` or `end-of-phase`; otherwise inherit effective `STG_VERIFY_TIMING` (default `end-of-phase`).
- **STRICT SINGLE-TASK LOCK (Gated Mode):**
  - When effective review mode is `gated`, this command MUST process **EXACTLY ONE task** per turn:
    - If `T-[N]` is supplied, target ONLY `T-[N]`.
    - If `T-[N]` is omitted, select ONLY the single next pending task in the queue (confirming its ID explicitly).
  - Declare the scope lock explicitly before doing any work:
    `ACTIVE_TASK: T-[N] | LOCKED_OUT_TASKS: <all other task IDs>`
  - Writing tests or updating statuses for ANY task other than `ACTIVE_TASK` in gated mode is a **hard protocol violation**.
- **NO-REVIEW MODE (`--no-review` or `STG_REVIEW_MODE="no-review"`):**
  - If a specific `T-[N]` is passed alongside `--no-review`, reject the combination and explain: pass `T-[N]` for single-task gated mode OR omit `T-[N]` with `--no-review` to process all pending tasks sequentially.
  - Processes all remaining pending tasks **strictly one by one in queue order** (`T-01` -> `T-02` -> ...), spawning a SEPARATE isolated `test-author` subagent for EACH task. Never dump multiple tasks into a single subagent prompt.

## HARD RULE — Tests Before Logic

- `test-author` MUST NOT write production/business logic.
- Only failing tests for the active layers (`L1` Unit, `L2` Integration, `L3` System/Acceptance) respecting each layer's effective `L*_SCOPE`, `L*_TOOL`, `L*_DIR`, and `.agents/stg/test-rules.md`, plus minimal empty compilable stubs (`TODO` / empty return).
- If any test passes because of stub content, delete that logic and re-verify pure behavioral Red.

## Execution Flow (Orchestrator + Subagents with Fallback)

Check effective `STG_SUBAGENT_MODE` (`auto`, `force-subagent`, `fresh-session`) and whether `Runtime.SpawnSubagent` is supported by the host platform:

### Path A — Subagent Orchestration (`Runtime.SpawnSubagent` available and mode != `fresh-session`)

The current session acts strictly as **`orchestrator`** (it MUST NOT write test files or source files directly):

1. **Per-Task Staging Loop:** For the target task `T-[N]`:
   - Extract ONLY `T-[N]`'s isolated payload via `Runtime.ProgrammaticExec` (`stg_queue_ops` with `op: "extract_task"`, `role: "test-author"`) when available — or read ONLY `T-[N]`'s `Summary`, `Test Author Prompt`, effective active layer configs, and matching sections of `.agents/stg/test-rules.md`. Do NOT pass other tasks' prompts or Phase 0 chat history.
   - Tell the subagent explicitly which active layers are `per-task` (verify immediately) and which are `end-of-phase` (skip intermediate build/test execution).
   - Spawn an isolated **`test-author`** subagent via `Runtime.SpawnSubagent` for ONLY `T-[N]` and record its `subagent_id` plus staged test/stub file paths.
   - Update `T-[N]`'s row and `Staged Test Files` atomically via `stg_queue_ops` (`op: "update_status"`) or direct edit in `.agents/stg/<slug>/task_queue.md`:
     - Layers verified `per-task` as pure behavioral Red -> mark `Red`.
     - Layers using `end-of-phase` timing -> mark `Staged` (never mark `Red` before actual test execution).
   - **Gate Decision After Task `T-[N]`:**
     - **Gated Mode:** If more pending tasks remain (or `T-[N]` is not the final task), **CRITICAL HALT** — report `T-[N]`'s staged files and layer statuses (`Red` or `Staged`) and wait for user review before continuing to `T-[N+1]`. Once the final task in the queue is staged, report its staged files and **HALT** for user review/approval first, then proceed directly to Step 2 (**End-of-Phase Verification**).
     - **No-Review Mode:** Immediately spawn a brand-new isolated `test-author` subagent for `T-[N+1]` until every task in the queue has been staged, then proceed to Step 2.
2. **End-of-Phase Verification (for all active layers with effective timing `end-of-phase`):**
   - Prefer a single `Runtime.ProgrammaticExec` call (`stg_verify_layers` with `phase: "red"`, `timingFilter: "end-of-phase"`) to execute `BUILD_CHECK_CMD` and each `end-of-phase` layer inside a guaranteed `try/finally` lifecycle with secret redaction, failure classification, and automatic failure-to-task mapping.
   - Fallback (when `Runtime.ProgrammaticExec` is unavailable or `STG_EXEC_MODE="direct-tools"`): run `BUILD_CHECK_CMD` once, then for each active `end-of-phase` layer honor effective `L*_ENV_LIFECYCLE` (`ENV_UP` -> `HEALTHCHECK` -> `PREPARE` -> test -> `ENV_DOWN`) and effective `L*_REPORT_MODE` (`terminal-auto`, `terminal-manual`, or `file`).
   - If any layer uses `terminal-manual` (reported in `manualRequired`), print the exact command(s), **HALT**, and pass the pasted output to `stg_parse_report` (or inspect directly).
   - **Verify Pure Behavioral Red:**
     - Every staged task's tests must fail on **behavioral assertions** (`behavioral_red`) — NOT compile errors, missing imports, or external-service network/DNS/5xx/rate-limit errors (when `L3_EXTERNAL_DEPS` is `live` or `mixed`), and NOT pass unexpectedly due to stub logic.
     - If any task fails to reach pure behavioral Red: map the exact error/file to its owner `T-[N]` (using `mappedTasks` when available) and resume `T-[N]`'s recorded worker via **`Runtime.ResumeSubagent`** with the compact error excerpt (or dispatch a focused Fix worker if Resume is unavailable). Re-run verification. Apply a **2-strike Circuit Breaker HALT** per task if it still fails.
   - Transition every verified task's active layers from `Staged` -> **`Red`** via `stg_queue_ops` (`update_status`) or direct edit in `.agents/stg/<slug>/task_queue.md`.
   - Print the full per-task Red summary and **HALT** (handing off to `/stg-implement --epic <slug>` — never jumping into implementation automatically).

### Path B — Fresh-Session Fallback (`Runtime.SpawnSubagent` unavailable or `STG_SUBAGENT_MODE="fresh-session"`)

To prevent context bias when subagents cannot be spawned:

1. Do NOT run multiple tasks in the same biased spec chat.
2. Output a clean **Fresh-Session Handoff Card** instructing the user to open a new chat and run the isolated `Test Author Prompt` for `T-[N]` (copy-ready block straight from Section 3 of `.agents/stg/<slug>/task_queue.md`, plus active `.agents/stg/layers/l*.env` details and whether timing is `end-of-phase` or `per-task`).
3. Inside that dedicated fresh chat, follow the `test-author` contract strictly for `T-[N]` ONLY, update `T-[N]`'s row (`Red` or `Staged`), and **CRITICAL HALT**. Once all tasks are `Staged`, run End-of-Phase Verification (Step 2) to promote all active layers to verified `Red`.

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer the bundled `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch` registered via `.mcp.json` — and chain them inside Claude's programmatic tool calling / code execution environment when available). If the MCP server is not connected, invoke `node "${CLAUDE_PLUGIN_ROOT}/runtime/stg-exec.mjs" <operation> --input '<json>'` via `Bash`. If neither is available or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native `Read`, `Edit`, and `Bash` tools.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
