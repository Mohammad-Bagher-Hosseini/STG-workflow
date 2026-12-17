---
description: "Interactively configure .agents/stg/stack.env, per-layer configs (.agents/stg/layers/{l1,l2,l3}.env), and test-rules.md."
argument-hint: "[--force]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Init (`/stg-init`)

Configure `.agents/stg/stack.env`, per-layer configs (`.agents/stg/layers/{l1,l2,l3}.env`), and `.agents/stg/test-rules.md` in the CURRENT target project directory by asking the user only for the workflow variables that matter. There are **NO hardcoded framework templates**.

## Syntax

```text
/stg-init [--force]
```

## Scope Guard

- Run ONLY inside a target project repository, never inside `STG-workflow`.
- Create or update ONLY files under `.agents/stg/` (plus optional managed `.agents/stg/reports/` entry in `.gitignore`).
- Never copy plugin files into the project and never touch `AGENTS.md`.

## Steps

1. **Existing Config Check:**
   - If `.agents/stg/stack.env` already exists and `--force` is absent, display its current contents and existing `.agents/stg/layers/*.env` files, then **HALT**, instructing the user to re-run `/stg-init --force` to overwrite (or `/stg-mode` to adjust mode settings only).
2. **Light Project Inspection (Suggestions Only):**
   - Quickly inspect top-level project files (e.g., `go.mod`, `package.json`, `pyproject.toml`, `Makefile`, `docker-compose.yml`, `bruno.json`) purely to propose sensible default options. NEVER write config files without asking the user first.
3. **Interactive Variable Collection (`UI.AskInteractive`):**
   - Collect settings in concise logical rounds using `UI.AskInteractive` (or numbered `QUESTION [N]` / `SUGGESTION [N.M]` fallback):
     1. **Global Mode, Review & Verification Policy (`.agents/stg/stack.env`):**
        - `STG_MODE`: Choose a preset (`lite`, `standard`, `full`) or `custom` (if `custom`, also ask `STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_AUDIT_REQUIRED`, and optionally save under `.agents/stg/modes/<name>.env`).
        - `STG_REVIEW_MODE`: `gated` (human review HALT per task) or `no-review` (continuous queue).
        - `STG_VERIFY_TIMING`: `end-of-phase` (default — no intermediate builds/tests between tasks; verify once at phase end) or `per-task` (verify after each task).
        - `STG_SUBAGENT_MODE`: `auto` (use subagents when supported else fresh-session handoff), `force-subagent`, or `fresh-session`.
     2. **Per-Layer Configs (ask ONLY for layers active in `STG_TEST_LAYERS`):**
        - **If `L1` (Unit) is active -> `.agents/stg/layers/l1.env`:**
          - `L1_SCOPE` (suggest default pure unit philosophy), `L1_RUNTIME` (`local` | `docker`), `L1_EXEC_PREFIX` (only if `docker`), `L1_TOOL`, `L1_DIR`, `L1_CMD`, optional `L1_TARGET_CMD`, `L1_REPORT_MODE` (`terminal-auto` | `terminal-manual` | `file`), `L1_REPORT_DIR` (only if `file`), and optional `L1_VERIFY_TIMING` (`inherit` | `end-of-phase` | `per-task`).
        - **If `L2` (Integration) is active -> `.agents/stg/layers/l2.env`:**
          - `L2_SCOPE` (e.g., repository + real DB or in-process wiring), `L2_RUNTIME` (`in-process` | `local` | `docker` | `hybrid`), `L2_EXEC_PREFIX` (if needed), `L2_TOOL`, `L2_DIR`, `L2_CMD`, optional `L2_TARGET_CMD`.
          - Ask `L2_ENV_UP_CMD`, `L2_HEALTHCHECK_CMD`, `L2_PREPARE_CMD`, `L2_ENV_DOWN_CMD`, `L2_ENV_LIFECYCLE` (`per-run` | `per-task` | `manual`) ONLY when `L2_RUNTIME` is not `in-process` (skip lifecycle questions cleanly for `in-process`).
          - Ask `L2_REPORT_MODE` (`terminal-auto` | `terminal-manual` | `file`), `L2_REPORT_DIR` (if `file`), and optional `L2_VERIFY_TIMING` (`inherit` | `end-of-phase` | `per-task`).
        - **If `L3` (System / Acceptance) is active -> `.agents/stg/layers/l3.env`:**
          - `L3_SCOPE` (e.g., black-box Bruno HTTP/gRPC against Dockerized backend, or Playwright E2E), `L3_RUNTIME` (`local` | `docker` | `remote`), `L3_EXEC_PREFIX` (if needed), `L3_TOOL`, `L3_DIR`, `L3_CMD`, optional `L3_TARGET_CMD`.
          - `L3_EXTERNAL_DEPS`: `mocked` (System test), `live` (Acceptance test), or `mixed` (System + Acceptance).
          - If `live` or `mixed`: ask optional `L3_EXTERNAL_ENV_FILE` (path to gitignored env file; never store secrets in `l3.env`), and **interactively suggest** `L3_ALLOW_MUTATION_AUDIT="false"` while letting the user freely pick `"true"` (e.g., for local external stacks or non-sensitive staging).
          - Ask `L3_ENV_UP_CMD`, `L3_HEALTHCHECK_CMD`, `L3_PREPARE_CMD`, `L3_ENV_DOWN_CMD`, `L3_ENV_LIFECYCLE` (`per-run` | `per-task` | `manual`) when `L3_RUNTIME` manages an environment.
          - Ask `L3_REPORT_MODE` (`terminal-auto` | `terminal-manual` | `file`), `L3_REPORT_DIR` (if `file`), and optional `L3_VERIFY_TIMING` (`inherit` | `end-of-phase` | `per-task`).
     3. **Shared Quality, Build & Audit Commands (`.agents/stg/stack.env`, all optional — blank means skip):**
        - `BUILD_CHECK_CMD`, `LINT_CMD`, `FORMAT_CMD`, `REGRESSION_TEST_CMD`, `MUTATION_CMD`.
     4. **Qualitative Testing Rules (`.agents/stg/test-rules.md`):**
        - Ask whether the user wants to record specific layer conventions now (e.g., Bruno folder/env structure, seed/cleanup rules, or `L3_EXTERNAL_DEPS="mixed"` service map) or start from the clean template.
4. **Write & Confirm:**
   - Ensure `.agents/stg/`, `.agents/stg/layers/`, and (if any layer uses `file` report mode) `.agents/stg/reports/` exist.
   - Write `.agents/stg/stack.env`, active `.agents/stg/layers/l*.env` files, and `.agents/stg/test-rules.md` using exact variable names from `core/templates/`.
   - Print a concise summary of written files and confirm the next step: run `/stg` to start an epic (or `/stg-mode` anytime to switch/create modes).

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
