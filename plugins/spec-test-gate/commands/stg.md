---
description: "Start an STG epic: user writes the spec, AI interrogates with N / N.M numbering, user decomposes into tasks with per-task summaries and isolated prompts."
argument-hint: "[optional context]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Spec & Decomposition (`/stg` — Phase 0 + Phase 1)

Follow the `spec-reviewer` agent contract. The user owns the design; the AI interrogates with linked hierarchical numbering and produces a task queue containing both concise summaries and self-contained isolated prompts for every task.

## Syntax

```text
/stg [optional context]
```

## Precondition

- Read `.agents/stg/stack.env`, active `.agents/stg/layers/l*.env` files, and `.agents/stg/test-rules.md`, resolving any omitted override-only keys from the active `STG_MODE` preset (or `.agents/stg/modes/<STG_MODE>.env`) and `core/manifest.json` `defaults` to obtain effective `STG_MODE`, `STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_VERIFY_TIMING`, `STG_AUDIT_REQUIRED`, `STG_REVIEW_MODE`, and each active layer's scope/philosophy.
- If `.agents/stg/stack.env` does not exist, **HALT** and instruct the user to run `/stg-init` first.

## Phase 0 — User-Authored Spec + Interrogation

1. **Request User Spec:**
   - NEVER write the spec for the user. Ask the USER to write the full spec covering every touched artifact with complete step-by-step logic:
     - Backend routes/RPCs (method, path, inputs, outputs, error codes, step-by-step logic).
     - DB tables/migrations/constraints, background jobs, frontend components/routes, or config changes as applicable.
   - Reject vague one-liners (e.g., "Add login") and push back if the user tries to offload design ("you decide").
2. **Interrogate with Strict `N` / `N.M` / `S-K` Numbering:**
   - Analyze the user's spec for ambiguities, missing edge cases, contracts, and invariants relevant to the active `STG_QUADRANTS` and active test layers (`L1 Unit`, `L2 Integration`, `L3 System/Acceptance`).
   - Format EVERY interrogation round using strict hierarchical numbering:
     - Top-level questions: `QUESTION [1]:`, `QUESTION [2]:`, ... (strictly incrementing across all rounds in Phase 0; never reset or reuse numbers).
     - Suggestions linked to Question `N`: `SUGGESTION [N.1]:`, `SUGGESTION [N.2]:`, ... (MUST always share the parent question's number `N`).
     - Standalone suggestions (not tied to a question): `SUGGESTION [S-1]:`, `SUGGESTION [S-2]:`, ...
   - **Interactive Delivery (`UI.AskInteractive`):**
     - When the host platform provides `UI.AskInteractive`, present each `QUESTION [N]` (in the user's conversation language) as an interactive prompt where its linked `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... appear as labeled selectable options alongside a free-text custom answer option, and present standalone `SUGGESTION [S-K]` items with accept/reject choices.
     - Fallback (when no interactive UI tool exists): output the exact structured text block:
       ```text
       QUESTION [1]: What status code should unknown phone return?
       SUGGESTION [1.1]: Return 404 with error code PHONE_NOT_FOUND.
       SUGGESTION [1.2]: Return 401 with generic INVALID_CREDENTIALS to avoid enumeration.

       QUESTION [2]: What rate limit applies to login attempts?
       SUGGESTION [2.1]: 5 attempts per minute per phone with 60s lockout.

       SUGGESTION [S-1]: Add a composite index on (phone, created_at) for login_attempts.

       Reply by number, e.g.: `1: 1.2 / 2: 2.1 / accept S-1`
       ```
3. **HALT for Spec Finalization:**
   - Repeat interrogation rounds until zero ambiguities remain, then summarize the finalized user-authored spec and **HALT** for explicit user confirmation before entering Phase 1.

## Phase 1 — Task Decomposition & Isolated Prompt Generation

1. **Mode-Aware Decomposition:**
   - Respect effective `STG_TASK_GRANULARITY`, `STG_QUADRANTS`, and `STG_TEST_LAYERS` (from `.agents/stg/stack.env` merged with preset/manifest defaults):
     - `coarse`: group by primary endpoint/feature behavior (minimal task count).
     - `balanced`: separate main happy paths from failure/edge groups.
     - `atomic`: one indivisible behavior per boundary and active quadrant.
   - Ask the USER to decompose the finalized spec into `T-01`, `T-02`, ... You MAY propose a breakdown labeled `SUGGESTION [S-K]:` (using `UI.AskInteractive` when available) — the user decides and approves the final task list.
2. **Confirm Epic Slug:**
   - Derive a kebab-case epic slug (e.g., `login-api`) and confirm it with the user via `UI.AskInteractive` (or text). Ensure it does not accidentally overwrite an existing `.agents/stg/<slug>/task_queue.md` without confirmation.
3. **Write `.agents/stg/<slug>/task_queue.md`:**
   - Only after explicit user confirmation of the task list and slug, write `.agents/stg/<slug>/task_queue.md` following `templates/task_queue.md`:
     - **Section 0 & 1:** Epic Metadata + Active Mode Snapshot (`STG_MODE`, `STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_VERIFY_TIMING`, `STG_AUDIT_REQUIRED`, `STG_REVIEW_MODE`, `L3_EXTERNAL_DEPS`) + Final User Spec.
     - **Section 2:** Task Queue Table with ONLY the active test-layer columns from `STG_TEST_LAYERS` (`L1 Unit`, `L2 Integration`, `L3 System`) plus `Impl Status`.
     - **Section 3 (Per-Task Summaries & Isolated Prompts):** For EVERY task `T-01`, `T-02`, ..., write a dedicated block containing:
       1. **`Summary`:** 1–3 concise sentences stating the exact behavior, boundary, and expected outcome of this task.
       2. **`Test Author Prompt`:** A completely self-contained, bias-free worker prompt containing ONLY the spec excerpt relevant to `T-[N]`, exact interfaces/contracts, target quadrant, active test layers with their effective `L*_SCOPE`/`L*_TOOL`/`L*_DIR` and matching `test-rules.md` rules, empty-stub rule, and verification timing note — so an isolated `test-author` subagent (or fresh chat) needs zero Phase 0 history.
       3. **`Implementer Prompt`:** A completely self-contained, bias-free worker prompt containing ONLY the spec excerpt relevant to `T-[N]`, expected production files/boundaries, frozen-test rule, and validation rules — so an isolated `implementer` subagent (or fresh chat) needs zero Phase 0 or Phase 2 discussion history.
4. **HALT for Queue Confirmation:**
   - Show the created file path and task table, then **HALT** and tell the user the next step:
     - Gated test review: `/stg-test T-01 --epic <slug>`
     - Continuous no-review test staging: `/stg-test --no-review --epic <slug>`

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer the bundled `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch` registered via `.mcp.json` — and chain them inside Claude's programmatic tool calling / code execution environment when available). If the MCP server is not connected, invoke `node "${CLAUDE_PLUGIN_ROOT}/runtime/stg-exec.mjs" <operation> --input '<json>'` via `Bash`. If neither is available or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native `Read`, `Edit`, and `Bash` tools.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
