---
description: Remove STG project state under .agents/stg/ (stack.env, layers, one epic, a custom mode, reports, or all). Always confirms first.
argument-hint: "[--epic slug | --mode name | --reports | --all]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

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

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer the bundled `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch` registered via `.mcp.json` — and chain them inside Claude's programmatic tool calling / code execution environment when available). If the MCP server is not connected, invoke `node "${CLAUDE_PLUGIN_ROOT}/runtime/stg-exec.mjs" <operation> --input '<json>'` via `Bash`. If neither is available or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native `Read`, `Edit`, and `Bash` tools.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
