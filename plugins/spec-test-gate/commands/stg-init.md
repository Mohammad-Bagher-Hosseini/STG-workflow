---
description: Interactively configure .agents/stg/stack.env variables for the target project (no hardcoded framework templates).
argument-hint: "[--force]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Init (`/stg-init`)

Configure `.agents/stg/stack.env` in the CURRENT target project directory by asking the user for the workflow variables that matter. There are **NO hardcoded framework templates**.

## Syntax

```text
/stg-init [--force]
```

## Scope Guard

- Run ONLY inside a target project repository, never inside `STG-workflow`.
- Create or update ONLY `.agents/stg/stack.env` (and ensure `.agents/stg/` exists).
- Never copy plugin files into the project and never touch `AGENTS.md`.

## Steps

1. **Existing Config Check:**
   - If `.agents/stg/stack.env` already exists and `--force` is absent, display its current contents and **HALT**, instructing the user to re-run `/stg-init --force` if they want to overwrite it (or `/stg-mode` to change mode settings only).
2. **Light Project Inspection (Suggestions Only):**
   - Quickly inspect top-level project files (e.g., `go.mod`, `package.json`, `pyproject.toml`, `Makefile`, `bruno.json`) purely to propose sensible default values as options. NEVER write `.agents/stg/stack.env` without asking the user first.
3. **Interactive Variable Collection (`UI.AskInteractive`):**
   - Ask the user for the STG workflow variables using `UI.AskInteractive` (or numbered `QUESTION [N]` / `SUGGESTION [N.M]` text fallback). Group logically so it takes minimal turns:
     1. **Mode & Execution Policy:**
        - `STG_MODE`: Choose a preset (`lite`, `standard`, `full`) or `custom`.
          - If `custom`, also ask for `STG_TEST_LAYERS` (subset of `L1,L2,L3`), `STG_QUADRANTS` (subset of `Q1,Q2,Q3,Q4`), `STG_TASK_GRANULARITY` (`coarse`, `balanced`, `atomic`), and `STG_AUDIT_REQUIRED` (`true`/`false`), and optionally save it as a named profile under `.agents/stg/modes/<name>.env`.
        - `STG_REVIEW_MODE`: Default review policy (`gated` = review HALT per task, or `no-review` = run queue continuously).
        - `STG_SUBAGENT_MODE`: Subagent preference (`auto` = use subagents when supported else fresh-chat handoff, `force-subagent`, or `fresh-session`).
     2. **Test Layer Commands (ask only required layers + optional ones):**
        - `L1_UNIT_TEST_CMD`: Command to run L1 Unit tests (required if `L1` is active).
        - `L2_API_TEST_CMD`: Command to run L2 API/Integration tests (required if `L2` is active; optional otherwise).
        - `L3_E2E_TEST_CMD`: Command to run L3 E2E tests (required if `L3` is active; optional otherwise).
        - `REGRESSION_TEST_CMD`: Full regression test command (optional; defaults to running all active layer commands sequentially).
     3. **Quality, Build & Audit Commands (all optional — blank means skip):**
        - `BUILD_CHECK_CMD`: Compile/type-check command used to verify Red tests fail on behavior, not syntax/types.
        - `LINT_CMD`: Linter command run after each implemented task.
        - `FORMAT_CMD`: Formatter command.
        - `MIGRATION_CMD`: Database/schema migration command if required before L2/L3 tests.
        - `MUTATION_CMD`: Automated mutation testing command (if blank, Phase 4 auditor performs controlled manual mutations).
4. **Write & Confirm:**
   - Create `.agents/stg/` if missing and write `.agents/stg/stack.env` using the exact variable names from `templates/stack.env.template`.
   - Print the written `.agents/stg/stack.env` and confirm next step: run `/stg` to start an epic (or `/stg-mode` anytime to switch/create modes).

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md` and relevant `.agents/stg/stack.env` commands — zero Phase 0 transcript. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
