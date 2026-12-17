---
description: Implement Red tasks to Green via isolated implementer subagents with configurable review mode, end-of-phase or per-task verification, and targeted failure routing.
argument-hint: "[--epic slug] [--no-review]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Implementation (`/stg-implement` — Phase 3)

Turn verified Red tasks into Green production code strictly from the user-approved spec using the `orchestrator` + isolated `implementer` architecture. Tests are **frozen**.

## Syntax

```text
/stg-implement [--epic <slug>] [--no-review]
```

## Precondition — Active-Layers-Red Gate (NO BYPASS)

1. Read `.agents/stg/stack.env`, active `.agents/stg/layers/l*.env` files, `.agents/stg/test-rules.md`, and resolve `.agents/stg/<slug>/task_queue.md` (if multiple epics exist and `--epic` is omitted, ask via `UI.AskInteractive` and HALT). Resolve any omitted override-only keys from the active `STG_MODE` preset (or `.agents/stg/modes/<STG_MODE>.env`) and `core/manifest.json` `defaults`.
2. Read effective `STG_TEST_LAYERS` from the epic snapshot / resolved config.
3. Determine effective review mode (`--no-review` overrides effective `STG_REVIEW_MODE`; default `gated`) and effective verification timing per active layer (`L*_VERIFY_TIMING` overriding effective `STG_VERIFY_TIMING`, default `end-of-phase`).
4. **ALL ACTIVE LAYERS MUST BE VERIFIED `Red`:**
   - In `gated` mode: check the next pending task (`Impl Status` != `Green` and != `Implemented`).
   - In `no-review` mode: check EVERY pending task in the queue before starting.
   - If ANY target task is missing verified **`Red`** in ANY active layer of `STG_TEST_LAYERS` (including tasks still `pending` or `Staged`) — **REFUSE outright**: state exactly which task(s) and which layer(s) are not Red, and send the user back to `/stg-test`.
   - NEVER write production code for a task that fails this gate, and NEVER write missing tests inside `/stg-implement`.

## Execution Flow (Orchestrator + Subagents with Fallback)

Check effective `STG_SUBAGENT_MODE` and whether `Runtime.SpawnSubagent` is supported:

### Path A — Subagent Orchestration (`Runtime.SpawnSubagent` available and mode != `fresh-session`)

The current session acts strictly as **`orchestrator`** (it MUST NOT write production code or modify test files directly):

1. **Per-Task Implementation Loop:** Select the next pending task `T-[N]` in queue order:
   - Extract ONLY `T-[N]`'s `Summary`, `Implementer Prompt`, relevant spec excerpt, frozen test file paths, effective active layer configs (from `.agents/stg/layers/l*.env` + manifest defaults), and matching sections of `.agents/stg/test-rules.md`. Do NOT pass Phase 0 discussion history or unrelated tasks.
   - Instruct the subagent explicitly on verification timing (`per-task` layers vs `end-of-phase` layers where intermediate build/test execution is skipped).
   - Spawn an isolated **`implementer`** subagent via `Runtime.SpawnSubagent` for ONLY `T-[N]` and record its `subagent_id` and touched production file paths.
   - When the subagent finishes:
     - Verify via `git status` / `git diff` that **ZERO test files were modified, deleted, or skipped**. If any test file was touched, revert the test file edit and fail the attempt.
     - If ALL active layers use `per-task` timing: verify lint + active layers + regression passed, update `Impl Status` to **`Green`**.
     - If ANY active layer uses `end-of-phase` timing: do NOT run intermediate builds/tests for `end-of-phase` layers; update `Impl Status` to **`Implemented`** and record `Touched Production Files` in `task_queue.md`.
     - Keep all code changes **uncommitted** for human inspection.
   - **Gate Decision After Task `T-[N]`:**
     - **Gated Mode:** Display a concise diff summary for `T-[N]` and **HALT** for user review before spawning the next subagent for `T-[N+1]`. Once the final task in the queue reaches `Implemented` (and is reviewed), proceed to Step 2 (**End-of-Phase Verification**).
     - **No-Review Mode:** Immediately spawn a brand-new isolated `implementer` subagent for `T-[N+1]` until every pending task reaches `Implemented` (or `Green` if all layers are `per-task`), then proceed to Step 2.
2. **End-of-Phase Verification (when any active layer uses `end-of-phase` timing):**
   - Run `FORMAT_CMD` (if configured), `BUILD_CHECK_CMD` (if configured), and `LINT_CMD` (if configured) once.
   - For each active `end-of-phase` layer (`L1`, `L2`, `L3`):
     - Honor effective `L*_ENV_LIFECYCLE` (`per-run`: run `L*_ENV_UP_CMD` -> `L*_HEALTHCHECK_CMD` -> `L*_PREPARE_CMD` once).
     - Execute according to effective `L*_REPORT_MODE`:
       - `terminal-auto`: execute `L*_EXEC_PREFIX` + `L*_CMD` and read stdout/stderr + exit code.
       - `terminal-manual`: print the exact command(s), **HALT**, and wait for the user to run them and paste the terminal output back.
       - `file`: execute the command and read the report inside `L*_REPORT_DIR`.
     - Run `L*_ENV_DOWN_CMD` once (if configured and effective `L*_ENV_LIFECYCLE="per-run"`).
   - Run `REGRESSION_TEST_CMD` (if configured).
   - **Targeted Failure Routing (`Runtime.ResumeSubagent`):**
     - If ANY compile error, lint error, or test failure appears in the report:
       - Map each failure cleanly to its responsible task `T-[N]` using file paths, test names, and `Touched Production Files`.
       - Resume `T-[N]`'s recorded **`implementer`** subagent via **`Runtime.ResumeSubagent`** with ONLY the exact failure output and affected files (or spawn a focused single-task Fix subagent / handoff card if Resume is unavailable).
       - Verify again that **ZERO test files were edited** and re-run verification.
       - Apply a **2-strike Circuit Breaker HALT** on `T-[N]` if it fails twice in a row (even in `--no-review` mode).
   - Once all checks pass, update every verified task's `Impl Status` from `Implemented` -> **`Green`** in `.agents/stg/<slug>/task_queue.md`.
   - Print the final per-task Green summary and recommend `/stg-audit --epic <slug>` (mandatory if effective `STG_AUDIT_REQUIRED="true"`).

### Path B — Fresh-Session Fallback (`Runtime.SpawnSubagent` unavailable or `STG_SUBAGENT_MODE="fresh-session"`)

1. If the current chat contains Phase 0 or Phase 2 design/test history, do NOT implement here — emit a **Fresh-Session Handoff Card** with the exact copy-ready `Implementer Prompt` for `T-[N]` (including active `.agents/stg/layers/l*.env` details and timing policy) and instruct the user to open a new chat and run it there.
2. Inside that fresh session, follow the `implementer` contract strictly for `T-[N]`, update `Impl Status` (`Green` if `per-task`, or `Implemented` if `end-of-phase`), leave changes uncommitted, and **HALT** for user review. Once all tasks are `Implemented`, execute Step 2 (**End-of-Phase Verification**) and route any failing task back via a targeted Fix Handoff Card.

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
