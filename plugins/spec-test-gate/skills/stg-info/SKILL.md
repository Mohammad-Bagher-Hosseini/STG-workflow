---
name: stg-info
description: Ask questions about STG workflow concepts, rules, modes, or current project status (read-only).
argument-hint: "[question about STG or current project status]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow the core `spec-test-gate` workflow rules and the phase instructions below.

# Phase: Workflow Q&A & Status Guide (`/stg-info`)

Read-only interactive guide and project-aware assistant for Spec-Test-Gate (STG). Answers any question about STG philosophy, phases, test layers, modes, quadrants, gates, or configuration — AND inspects the current project's `.agents/stg/` state (read-only) to explain current workflow status, gate blocks, or the exact next step.

## Syntax

```text
/stg-info [question about STG or current project status]
```

## Strict Read-Only & Language Contract

- **100% Read-Only:** NEVER create, edit, or delete any file, and NEVER run mutating commands. If the user asks to change a setting or run a workflow phase, explain what it does and give the exact `/stg-config`, `/stg-mode`, or phase slash command to run instead.
- **Language-Adaptive & Jargon-Free:** Respond strictly in the **user's active conversation language**. Translate internal concepts (`Q1–Q4`, `gated` vs `no-review`, `end-of-phase` vs `per-task`, `Staged` vs `Red`, `STG_EXEC_MODE`, *mirage tests*) into concrete, everyday engineering behavior. Keep technical identifiers (slash command names, `.env` keys, file paths, task IDs like `T-01`) in English.
- **Harness-First Answers:** Answer directly from the STG core bundle and current project files — never tell the user to leave the harness or run terminal scripts to look up basic workflow info.

## Steps

1. **Silent Read-Only Project Inspection (Target Project Only):**
   - If the current working directory is a target project (not the `STG-workflow` plugin repo itself), silently inspect `.agents/stg/` using `Runtime.ProgrammaticExec` (`stg_project_state` with `action: "inspect"`) when available, or native read-only file reads as fallback:
     - Resolve effective config (`.agents/stg/stack.env` + `.agents/stg/layers/l*.env` + active `STG_MODE` preset/profile + `core/manifest.json` `defaults`).
     - Read `.agents/stg/.stg-manifest.json` (if present) for installed version/schema context.
     - Inspect any `.agents/stg/*/task_queue.md` files (if present) to see active epics and per-task layer/implementation statuses (`pending`, `Staged`, `Red`, `Implemented`, `Green`).
2. **Mode A — No Question Provided (`/stg-info`):**
   - Deliver a concise, friendly orientation in the **user's active conversation language**:
     1. **Why STG (and not STIG):** 1–2 sentences explaining that in AI-assisted coding, implementation (`I`) is cheap, while human-owned **Spec**, failing behavioral **Tests**, and strict **Gates** protect code quality.
     2. **The 5-Step Flow:** Brief 1-line summary of `/stg-init` -> `/stg` -> `/stg-test` -> `/stg-implement` -> `/stg-audit` (plus `/stg-config` for plain-language tweaks and `/stg-mode` for presets).
     3. **Current Project Snapshot:**
        - If `.agents/stg/` exists: summarize the effective setup in 2–3 plain-language lines (active mode, active test layers, review pauses, test timing, PTC execution mode), show any active epic's progress, and name the exact next recommended slash command.
        - If `.agents/stg/` does not exist yet: note that STG is not initialized in this repository yet and recommend `/stg-init`.
     4. Invite the user to ask any specific question via `/stg-info <your question>`.
3. **Mode B — Specific Question (`/stg-info <question>`):**
   - Ground the answer strictly in STG's real rules, phases, agents, presets, and (when relevant) the inspected `.agents/stg/` state — never invent unsupported commands, flags, or variables.
   - Tailor the response to the question type:
     - **Philosophy, Rules & Gates:** Explain user-owned specs, `QUESTION [N]` / `SUGGESTION [N.M]` interrogation, isolated subagents (`test-author`, `implementer`, `auditor`), Active-Layers-Red gate, frozen tests, `Runtime.ProgrammaticExec`, `Runtime.ResumeSubagent`, 2-strike Circuit Breaker, or Phase 4 mutation auditing & mirage tests.
     - **Layers, Modes & Settings:** Explain `L1` Unit / `L2` Integration / `L3` System-Acceptance boundaries, `lite` / `standard` / `full` presets, `Q1–Q4` quadrants, orthogonal `STG_REVIEW_MODE` vs `STG_VERIFY_TIMING`, Override-Only `.env` inheritance, `STG_EXEC_MODE` kill-switch, `L*_REPORT_MODE`, or `L3_EXTERNAL_DEPS` / `L3_ALLOW_MUTATION_AUDIT`.
     - **Project Status & Troubleshooting ("Where am I?", "What next?", "Why was I blocked?"):** Cite the exact epic (`<slug>`), task ID (`T-[N]`), layer (`L1`/`L2`/`L3`), or effective config value from `.agents/stg/` explaining what is happening and give the exact command to proceed.
   - **Actionable Handoff (without modifying files):**
     - If the user asks how to change a behavior, provide a ready-to-use `/stg-config ...` example in their language (and reference `docs/configuration.md` if they want the complete key catalog).

## Platform Capability Binding (Google Antigravity)

- **`UI.AskInteractive`:** Use Google Antigravity's native interactive prompt / confirmation UI when available (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items and linked `SUGGESTION [N.M]` options. When unavailable, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Dispatch an isolated Antigravity subagent (`test-author`, `implementer`, or `auditor`) with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections. Record its worker ID when returned. If subagents are unavailable or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card for a new session.
- **`Runtime.ResumeSubagent`:** Resume the recorded Antigravity worker for `T-[N]` with ONLY the targeted end-of-phase failure report when supported; otherwise spawn a focused single-task Fix worker (or emit a targeted Fix Handoff Card) carrying ONLY `T-[N]`'s prompt, diff, and exact error output.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer any configured `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch`), or execute the plugin's bundled self-contained runner `node "<plugin-root>/runtime/stg-exec.mjs" <operation> --input '<json>'`. If unavailable or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native Antigravity file and terminal tools.
- **`Command.Register`:** Phase skills under `plugins/spec-test-gate/skills/<name>/SKILL.md` inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`).
