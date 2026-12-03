---
name: spec-test-gate
description: User-owned spec, dynamic mode-driven test-first gates, isolated subagent orchestration, and mutation audit.
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

# Spec-Test-Gate (STG) Core Rules

Opt-in, test-first, mode-driven, isolated-context workflow. The **user owns the design** — the AI interrogates, stages failing tests, implements strictly from approved specs, and audits invariants.

## 1. Universal Rules

1. **Comment Policy:** All code comments MUST be in English, each on its own line (above or below the code line). Never place trailing inline comments on the same line as code.
2. **Deterministic TDD:** Never assume unverified logic. Rely strictly on user-approved specs, explicit contracts, and test assertions.
3. **User Owns the Design:** The AI MUST NEVER author the spec on behalf of the user. The user writes the spec with every touched artifact and complete step-by-step logic. If the user tries to offload design ("you decide"), push back and force a decision.
4. **Hierarchical Numbering (Spec & Decomposition):**
   - Questions use a strictly monotonic top-level counter per phase: `QUESTION [1]:`, `QUESTION [2]:`, ... (continuing across follow-up rounds without resetting).
   - Suggestions directly answering or proposing options for `QUESTION [N]` MUST inherit `N` with a decimal sub-index: `SUGGESTION [N.1]:`, `SUGGESTION [N.2]:`, ...
   - Standalone suggestions not tied to a specific question (such as missed edge cases or proposed task splits) MUST use `SUGGESTION [S-1]:`, `SUGGESTION [S-2]:`, ...
   - Behavior quadrants keep `Q1`–`Q4` labels so reply handles never collide.
5. **Project State Boundary (`.agents/stg/`):**
   - ALL project state lives strictly inside `<project-root>/.agents/stg/`:
     - `.agents/stg/stack.env` — workflow commands and active mode settings.
     - `.agents/stg/modes/<name>.env` — user-defined custom mode profiles.
     - `.agents/stg/<epic-slug>/task_queue.md` — epic spec, active mode snapshot, task table, and per-task summaries + isolated prompts.
   - NEVER copy plugin files into the project, NEVER create a top-level `templates/` folder in the project, and NEVER modify `AGENTS.md`.
   - Scope guard: ALWAYS operate inside the TARGET project repository, never inside the `STG-workflow` plugin repo itself.
6. **Dynamic Active-Layers-Red Gate (No Bypass):**
   - Active test layers come from `STG_TEST_LAYERS` in `.agents/stg/stack.env` (subset of `L1`, `L2`, `L3`) and are snapshotted into each epic's `task_queue.md`.
   - A task is test-complete ONLY when EVERY active layer in `STG_TEST_LAYERS` has failing tests verified as **pure behavioral Red** (failing on assertions, not compile/config errors) with empty stubs only.
   - `/stg-implement` MUST refuse any task missing `Red` in any active layer and send the user back to `/stg-test`.
7. **Strict Context Isolation (Bias Prevention):**
   - The AI that writes tests (`test-author`) or production code (`implementer`) MUST NOT carry Phase 0 design-discussion bias or unrelated tasks in its context.
   - Isolation is achieved via `Runtime.SpawnSubagent` (orchestrator spawns a clean per-task worker with ONLY that task's isolated prompt from Section 3 of `task_queue.md`), OR via Fresh-Session Handoff when the host platform does not support subagents.
8. **Single-Task Scope Lock vs. `--no-review`:**
   - **Gated Mode (default, `STG_REVIEW_MODE="gated"`):** Both `/stg-test` and `/stg-implement` process **EXACTLY ONE task** per turn (`ACTIVE_TASK: T-01 | LOCKED_OUT_TASKS: T-02..T-0N`), then **HALT** for user review. Writing tests or code for multiple tasks in gated mode is a hard protocol violation.
   - **No-Review Mode (`--no-review` flag or `STG_REVIEW_MODE="no-review"`):** Removes human approval HALTs between tasks so the orchestrator processes the queue continuously (`T-01` -> `T-02` -> ...). Every STG standard remains enforced: one isolated subagent per task, pure behavioral Red verification per task, frozen tests during implementation, full regression checks per task, and a **Circuit Breaker HALT** if any task fails to reach Red or Green after 2 attempts.

## 2. Abstract Platform Capabilities (Inherited by Adapters)

Core phases and agents refer only to these abstract capabilities. Each platform adapter (`claude`, `dsh`, `antigravity`) binds them to native tools:

- **`UI.AskInteractive`**: Present structured questions (`QUESTION [N]`), linked choices (`SUGGESTION [N.M]`), and free-text overrides using the platform's native interactive prompt widget when available. Fallback: render exact numbered Markdown text (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`) and accept numbered replies (`1: 1.1 / 2: reject 2.1 -> ... / accept S-1`).
- **`Runtime.SpawnSubagent`**: Launch a fresh, isolated worker agent (`test-author`, `implementer`, `auditor`) with an explicit prompt payload and zero parent conversation history. Fallback: emit a clean handoff block instructing the user to open a fresh session and paste the exact per-task prompt from `task_queue.md`.
- **`Command.Register`**: Expose the canonical slash commands declared in `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`).

## 3. Built-in Mode Presets

Modes control task granularity and test multiplication instead of forcing `L1+L2+L3 x Q1..Q4` on every feature:

| Mode | `STG_TEST_LAYERS` | `STG_QUADRANTS` | `STG_TASK_GRANULARITY` | `STG_AUDIT_REQUIRED` |
| :--- | :--- | :--- | :--- | :--- |
| `lite` | `L1` | `Q1` | `coarse` | `false` |
| `standard` | `L1,L2` | `Q1,Q4` | `balanced` | `false` |
| `full` | `L1,L2,L3` | `Q1,Q2,Q3,Q4` | `atomic` | `true` |

Custom named modes live in `.agents/stg/modes/<name>.env` and override these keys cleanly when activated via `/stg-mode`.

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md` and relevant `.agents/stg/stack.env` commands — zero Phase 0 transcript. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.

## Platform Capability Binding (Google Antigravity)

- **`UI.AskInteractive`:** Use Google Antigravity's native interactive prompt / confirmation UI when available to present `QUESTION [N]` items and linked `SUGGESTION [N.M]` options. When unavailable, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Dispatch an isolated Antigravity subagent (`test-author`, `implementer`, or `auditor`) with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md` and `.agents/stg/stack.env` commands. If subagents are unavailable or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card for a new session.
- **`Command.Register`:** Phase skills under `plugins/spec-test-gate/skills/<name>/SKILL.md` inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`).
