---
name: stg-clean
description: Remove STG project state under .agents/stg/ (stack.env, layers, one epic, a custom mode, reports, or all). Always confirms first.
argument-hint: "[--epic slug | --mode name | --reports | --all]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow the core `spec-test-gate` workflow rules and the phase instructions below.

# Phase: Clean (`/stg-clean`)

Safely remove STG project state under `.agents/stg/` in the CURRENT target project directory.

## Syntax

```text
/stg-clean [--epic <slug> | --mode <name> | --reports | --all]
```

## Scope Guard

- Run ONLY inside a target project repository, never inside `STG-workflow`.
- Touch ONLY files under `.agents/stg/` (and on `--all`, optionally remove ONLY the STG-managed block `# >>> STG-WORKFLOW MANAGED START` ... `# <<< STG-WORKFLOW MANAGED END` in `.gitignore` if present — never modifying any other `.gitignore` rules).
- NEVER touch plugin files, `AGENTS.md`, source code, or test files.

## Targets

- No args: `.agents/stg/stack.env` and `.agents/stg/layers/`
- `--epic <slug>`: `.agents/stg/<slug>/`
- `--mode <name>`: `.agents/stg/modes/<name>.env`
- `--reports`: `.agents/stg/reports/`
- `--all`: the entire `.agents/stg/` directory (plus optional removal of the managed STG block in `.gitignore` if present)

## Steps

1. Inspect the scoped target inside `.agents/stg/` and print exactly what will be removed (file contents for single files, directory listing for folders). When `--all` is passed, also check whether `.gitignore` contains the managed block `# >>> STG-WORKFLOW MANAGED START` ... `# <<< STG-WORKFLOW MANAGED END` and include it in the preview.
2. If the target does not exist, report that cleanly and stop without error.
3. **HALT** and ask the user for explicit confirmation (in the user's active conversation language via `UI.AskInteractive` when available, or yes/no text prompt) before deleting anything — and on `--all`, confirm whether to also remove the managed `.gitignore` block if present.
4. Only after explicit confirmation, delete ONLY the confirmed target (and remove only the managed block lines from `.gitignore` if confirmed, leaving all other `.gitignore` rules untouched) and confirm what was removed.

## Platform Capability Binding (Google Antigravity)

- **`UI.AskInteractive`:** Use Google Antigravity's native interactive prompt / confirmation UI when available (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items and linked `SUGGESTION [N.M]` options. When unavailable, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Dispatch an isolated Antigravity subagent (`test-author`, `implementer`, or `auditor`) with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections. Record its worker ID when returned. If subagents are unavailable or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card for a new session.
- **`Runtime.ResumeSubagent`:** Resume the recorded Antigravity worker for `T-[N]` with ONLY the targeted end-of-phase failure report when supported; otherwise spawn a focused single-task Fix worker (or emit a targeted Fix Handoff Card) carrying ONLY `T-[N]`'s prompt, diff, and exact error output.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer any configured `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch`), or execute the plugin's bundled self-contained runner `node "<plugin-root>/runtime/stg-exec.mjs" <operation> --input '<json>'`. If unavailable or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native Antigravity file and terminal tools.
- **`Command.Register`:** Phase skills under `plugins/spec-test-gate/skills/<name>/SKILL.md` inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`).
