---
description: Stage failing Red tests for active layers via isolated test-author subagents (single task with review by default, or all tasks with --no-review).
argument-hint: "[T-01] [--epic slug] [--no-review]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Test Staging (`/stg-test` — Phase 2)

Stage failing behavioral Red tests (and minimal empty stubs only) for tasks in `.agents/stg/<slug>/task_queue.md` using the `orchestrator` + isolated `test-author` architecture.

## Syntax

```text
/stg-test [T-01] [--epic <slug>] [--no-review]
```

## Argument Contract & Scope Lock

- Resolve the epic queue file first:
  - If `--epic <slug>` is given, use `.agents/stg/<slug>/task_queue.md`.
  - If omitted and exactly one `.agents/stg/*/task_queue.md` exists, use it.
  - If several exist, ask the user which epic via `UI.AskInteractive` (or text) and HALT.
- Determine effective review mode:
  - `--no-review` flag -> `no-review` mode.
  - Otherwise inherit `STG_REVIEW_MODE` from `.agents/stg/stack.env` (default `gated`).
- **STRICT SINGLE-TASK LOCK (Gated Mode):**
  - When effective review mode is `gated`, this command MUST process **EXACTLY ONE task**:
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
- Only failing tests for the active layers (`STG_TEST_LAYERS` from `.agents/stg/stack.env` / epic snapshot) plus minimal empty compilable stubs (`TODO` / empty return).
- If any test passes because of stub content, delete that logic and re-verify pure behavioral Red.

## Execution Flow (Orchestrator + Subagents with Fallback)

Check `STG_SUBAGENT_MODE` in `.agents/stg/stack.env` (`auto`, `force-subagent`, `fresh-session`) and whether `Runtime.SpawnSubagent` is supported by the host platform:

### Path A — Subagent Orchestration (`Runtime.SpawnSubagent` available and mode != `fresh-session`)

The current session acts strictly as **`orchestrator`** (it MUST NOT write test files or source files directly):

1. Read `.agents/stg/stack.env` and `.agents/stg/<slug>/task_queue.md`.
2. For the current target task `T-[N]`:
   - Extract ONLY `T-[N]`'s `Summary`, `Test Author Prompt`, and active test layer commands. Do NOT pass other tasks' prompts or Phase 0 chat history.
   - Spawn an isolated **`test-author`** subagent via `Runtime.SpawnSubagent` with:
     - The `test-author` agent contract.
     - `ACTIVE_TASK: T-[N]` scope lock.
     - `T-[N]`'s `Test Author Prompt` and active `STG_TEST_LAYERS` commands (`L1_UNIT_TEST_CMD`, `L2_API_TEST_CMD`, `L3_E2E_TEST_CMD`, `BUILD_CHECK_CMD`).
3. When the subagent finishes:
   - Verify its report confirms EVERY layer in `STG_TEST_LAYERS` exists, compiles (`BUILD_CHECK_CMD` if configured), and fails on **behavior (assertion mismatch)** with zero production logic.
   - If any active layer failed to reach pure Red: retry the subagent at most once with the specific missing/broken layer feedback. If it still fails (**Circuit Breaker**), **HALT** immediately and report the exact layer failure to the user (even in `--no-review` mode).
   - Update ONLY `T-[N]`'s active layer columns to `Red` in `.agents/stg/<slug>/task_queue.md` and record the staged test file paths in `T-[N]`'s block if helpful for Phase 3.
4. **Gate Decision:**
   - **Gated Mode:** **CRITICAL HALT** — output:
     `Task T-[N] test harness staged (<active layers all Red>). Ready for review.`
     Do NOT touch `T-[N+1]`. Wait for the user to approve before running the next task in this same session (or next `/stg-test T-[N+1]`).
   - **No-Review Mode:** Proceed automatically to spawn a brand-new isolated `test-author` subagent for `T-[N+1]` until all pending tasks are `Red` in all active layers. Then print the full per-task Red summary and **HALT** (handing off to `/stg-implement --epic <slug> --no-review` — never jumping into implementation automatically).

### Path B — Fresh-Session Fallback (`Runtime.SpawnSubagent` unavailable or `STG_SUBAGENT_MODE="fresh-session"`)

To prevent context bias when subagents cannot be spawned:

1. Do NOT run multiple tasks in the same biased spec chat.
2. Output a clean **Fresh-Session Handoff Card** instructing the user to open a new chat and run the isolated `Test Author Prompt` for `T-[N]` (copy-ready block straight from Section 3 of `.agents/stg/<slug>/task_queue.md`), followed by the exact command to record/continue to `T-[N+1]`.
3. If the user is ALREADY inside a dedicated fresh chat executing that single `T-[N]` prompt directly, follow the `test-author` agent contract strictly for `T-[N]` ONLY, update `T-[N]`'s row to `Red`, and **CRITICAL HALT** with `Task T-[N] test harness staged (<active layers all Red>). Ready for review.`

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md` and relevant `.agents/stg/stack.env` commands — zero Phase 0 transcript. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
