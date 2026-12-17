# Phase: Implementation (`/stg-implement` — Phase 3)

Turn staged Red tasks into Green production code strictly from the user-approved spec using the `orchestrator` + isolated `implementer` architecture. Tests are **frozen**.

## Syntax

```text
/stg-implement [--epic <slug>] [--no-review]
```

## Precondition — Active-Layers-Red Gate (NO BYPASS)

1. Read `.agents/stg/stack.env` and resolve `.agents/stg/<slug>/task_queue.md` (if multiple epics exist and `--epic` is omitted, ask via `UI.AskInteractive` and HALT).
2. Read `STG_TEST_LAYERS` from the epic snapshot / `.agents/stg/stack.env`.
3. Determine effective review mode (`--no-review` overrides `STG_REVIEW_MODE`; default `gated`).
4. **ALL ACTIVE LAYERS MUST BE RED:**
   - In `gated` mode: check the next pending task (`Impl Status` != `Green`).
   - In `no-review` mode: check EVERY pending task in the queue before starting.
   - If ANY target task is missing `Red` in ANY active layer of `STG_TEST_LAYERS` — **REFUSE outright**: state exactly which task(s) and which layer(s) are not Red, and send the user back to `/stg-test`.
   - NEVER write production code for a task that fails this gate, and NEVER write missing tests inside `/stg-implement`.

## Execution Flow (Orchestrator + Subagents with Fallback)

Check `STG_SUBAGENT_MODE` in `.agents/stg/stack.env` and whether `Runtime.SpawnSubagent` is supported:

### Path A — Subagent Orchestration (`Runtime.SpawnSubagent` available and mode != `fresh-session`)

The current session acts strictly as **`orchestrator`** (it MUST NOT write production code or modify test files directly):

1. Select the next pending task `T-[N]` in queue order.
2. Extract ONLY `T-[N]`'s `Summary`, `Implementer Prompt`, relevant spec excerpt, frozen test file paths, and validation commands (`L1/L2/L3`, `REGRESSION_TEST_CMD`, `LINT_CMD`, `FORMAT_CMD`, `MIGRATION_CMD`) from `.agents/stg/stack.env`. Do NOT pass Phase 0 discussion history or unrelated tasks.
3. Spawn an isolated **`implementer`** subagent via `Runtime.SpawnSubagent` for ONLY `T-[N]`.
4. When the subagent finishes:
   - Verify via git diff / status that **ZERO test files were modified, deleted, or skipped**. If any test file was touched, revert the test file edit and fail the attempt.
   - Verify that all active test layers for `T-[N]`, `LINT_CMD` (if configured), and `REGRESSION_TEST_CMD` (or all active layers across the repo so prior Green tasks remain Green) pass.
   - If validation fails: retry the subagent at most once with the exact failure output. If it still fails (**Circuit Breaker**), **HALT** immediately on `T-[N]` and report to the user (even in `--no-review` mode).
   - Update `T-[N]`'s `Impl Status` to `Green` in `.agents/stg/<slug>/task_queue.md`. Keep all code changes **uncommitted** for human inspection.
5. **Gate Decision:**
   - **Gated Mode:** **HALT** — display a concise diff summary for `T-[N]` and wait for the user's approval before spawning the next subagent for `T-[N+1]` in this same session.
   - **No-Review Mode:** Automatically spawn a brand-new isolated `implementer` subagent for `T-[N+1]` until every task in the queue is `Green`. Then print the final per-task summary and recommend `/stg-audit --epic <slug>` (mandatory if `STG_AUDIT_REQUIRED="true"`).

### Path B — Fresh-Session Fallback (`Runtime.SpawnSubagent` unavailable or `STG_SUBAGENT_MODE="fresh-session"`)

1. If the current chat contains Phase 0 or Phase 2 design/test history, do NOT implement here — emit a **Fresh-Session Handoff Card** with the exact copy-ready `Implementer Prompt` for `T-[N]` and instruct the user to open a new chat and run it there.
2. Inside that fresh session, follow the `implementer` agent contract strictly for `T-[N]`, run lint + full active-layer regression, update `Impl Status` to `Green`, leave changes uncommitted, and **HALT** for user review before `T-[N+1]`.
