---
description: Change any STG behavior in plain language without memorizing or manually editing .env keys.
argument-hint: "[describe what to change in plain language]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Natural-Language Config (`/stg-config`)

Adjust any STG workflow behavior in plain language — in whatever language the user speaks — without having to remember `.env` variable names or file paths. Under STG's Override-Only model, `/stg-config` translates user intent into minimal, transparent key overrides inside `.agents/stg/stack.env` or `.agents/stg/layers/l*.env`.

## Syntax

```text
/stg-config [describe what you want to change in plain language]
```

## Scope Guard & Language Contract

- Run ONLY inside a target project repository, never inside `STG-workflow`.
- Write ONLY under `.agents/stg/stack.env` and `.agents/stg/layers/{l1,l2,l3}.env` (and `.agents/stg/test-rules.md` only if the user explicitly asks to update qualitative testing rules or a mixed L3 external service map).
- **Language-Adaptive UX:** Conduct the entire interaction, behavioral explanation, preview, and confirmation in the **user's active conversation language**; keep `.env` key names and file paths in English.
- Never silently write changes without showing a clear preview and obtaining user confirmation.

## Steps

1. **Precondition & Effective State Resolution:**
   - Prefer a single `Runtime.ProgrammaticExec` call (`stg_project_state` with `action: "inspect"`) when available; otherwise read `.agents/stg/stack.env` and existing `.agents/stg/layers/l*.env` files directly and merge them over `core/manifest.json` `defaults` (mirrored in `workflow.md` Section 5) and the active `STG_MODE` preset (or `.agents/stg/modes/<STG_MODE>.env`).
   - Verify `.agents/stg/stack.env` exists. If not, **HALT** and tell the user to run `/stg-init` first.
2. **Collect Intent (when invoked with no arguments):**
   - If the user passed a plain-language request after `/stg-config`, go straight to Step 3.
   - If invoked with no arguments:
     - Show a brief 2–3 line plain-language summary of how STG is currently configured to behave.
     - Ask via `UI.AskInteractive` what the user wants to adjust, offering common plain-language choices (e.g., change review pauses between tasks, change when tests run, add/remove a test layer, adjust mutation audit, toggle PTC execution mode / kill-switch, or type any custom request in plain language).
3. **Translate Intent to Minimal Overrides:**
   Map the user's request to the exact minimal `.env` key(s):

   - **Global workflow behavior (`.agents/stg/stack.env`):**
     - Review pauses between tasks -> `STG_REVIEW_MODE` (`gated` | `no-review`)
     - Global test/build verification timing -> `STG_VERIFY_TIMING` (`end-of-phase` | `per-task`)
     - Rigor preset switch -> `STG_MODE` (`lite` | `standard` | `full` | `<custom-profile>`, following `/stg-mode`'s Override-Only Clean Switch so stale mode keys are removed from `stack.env`)
     - Active test layers -> `STG_TEST_LAYERS` (subset of `L1,L2,L3`)
     - Test scenario breadth -> `STG_QUADRANTS` (subset of `Q1,Q2,Q3,Q4`)
     - Task sizing -> `STG_TASK_GRANULARITY` (`coarse` | `balanced` | `atomic`)
     - Mandatory Phase 4 mutation audit -> `STG_AUDIT_REQUIRED` (`true` | `false`)
     - Subagent isolation strategy -> `STG_SUBAGENT_MODE` (`auto` | `force-subagent` | `fresh-session`)
     - Programmatic Tool Calling engine / kill-switch -> `STG_EXEC_MODE` (`auto` | `mcp` | `script` | `direct-tools`) and `STG_CMD_TIMEOUT_MS`
     - Shared commands -> `BUILD_CHECK_CMD`, `LINT_CMD`, `FORMAT_CMD`, `REGRESSION_TEST_CMD`, `MUTATION_CMD`
   - **Per-layer behavior (`.agents/stg/layers/l{1,2,3}.env`):**
     - Layer scope, runtime, container prefix, tool, test dir, command, target command -> `L<N>_SCOPE`, `L<N>_RUNTIME`, `L<N>_EXEC_PREFIX`, `L<N>_TOOL`, `L<N>_DIR`, `L<N>_CMD`, `L<N>_TARGET_CMD`
     - Per-layer verification timing override -> `L<N>_VERIFY_TIMING` (`inherit` | `end-of-phase` | `per-task`)
     - Report collection (agent runs automatically, user runs manually and pastes output, or read report file) -> `L<N>_REPORT_MODE` (`terminal-auto` | `terminal-manual` | `file`) and `L<N>_REPORT_DIR`
     - Environment setup/teardown (L2/L3) -> `L<N>_ENV_UP_CMD`, `L<N>_HEALTHCHECK_CMD`, `L<N>_PREPARE_CMD`, `L<N>_ENV_DOWN_CMD`, `L<N>_ENV_LIFECYCLE` (`per-run` | `per-task` | `manual`)
     - L3 external dependencies & audit safety -> `L3_EXTERNAL_DEPS` (`mocked` | `live` | `mixed`), `L3_EXTERNAL_ENV_FILE`, `L3_ALLOW_MUTATION_AUDIT` (`true` | `false`). (If switching `L3_EXTERNAL_DEPS` to `live` or `mixed`, interactively suggest `L3_ALLOW_MUTATION_AUDIT="false"` as a safety hint without locking out `true`.)

   **Smart Rules During Translation:**
   - **Ambiguity Guard:** If a request could reasonably map to more than one setting (e.g., "run tests faster" could mean `STG_VERIFY_TIMING="end-of-phase"` or switching to `lite`), ask one concise plain-language clarifying question via `UI.AskInteractive` before proposing edits.
   - **Clean Reset-to-Default:** If the user asks to revert a setting back to default (or sets a value identical to the inherited preset/manifest default), propose **removing** that redundant override line from the `.env` file so the file stays minimal and inherits cleanly.
   - **Preset Override Awareness (`DRIFT` Prevention):** If the requested change modifies a preset-controlled key (`STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_VERIFY_TIMING`, `STG_AUDIT_REQUIRED`) while `STG_MODE` is a built-in preset (`lite`, `standard`, or `full`), transparently note that keeping `STG_MODE` on a built-in preset with an explicit overriding key will be flagged as **`DRIFT`** by `/stg-init --check` and `stg doctor`. Offer three clear options via `UI.AskInteractive`:
     1. Switch to `STG_MODE="custom"` *(recommended for project-local overrides — zero `DRIFT`)* and materialize the active preset's other required mode keys (`STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_TASK_GRANULARITY`, `STG_AUDIT_REQUIRED`, plus non-default `STG_VERIFY_TIMING`) into `.agents/stg/stack.env` so nothing is lost when leaving the preset.
     2. Save as a reusable named profile via `/stg-mode create <name>` and set `STG_MODE="<name>"` (inherits cleanly from `.agents/stg/modes/<name>.env` with zero `DRIFT`).
     3. Keep `STG_MODE` on the built-in preset as an explicit local override (acknowledging that `/stg-init --check` will report `DRIFT` until reset or converted).
   - **Newly Enabled Layer Check:** If the request activates a test layer (e.g., adding `L2` or `L3`) whose `.agents/stg/layers/l<N>.env` does not exist or lacks `L<N>_CMD`, inspect the project (via `stg_discover_stack` when available) for a suggested command and collect the required `L<N>_CMD` before writing.

4. **Transparent Preview & Confirmation Gate (`UI.AskInteractive`):**
   - When `Runtime.ProgrammaticExec` is available, generate the exact diff preview using `stg_project_state` (`action: "apply_override"`, `dryRun: true`).
   - Present a crisp preview in the user's conversation language showing:
     1. Exact target file(s) (`.agents/stg/stack.env` and/or `.agents/stg/layers/l<N>.env`).
     2. Exact key change(s): `KEY: <effective before> -> <new value>` (or `remove override -> inherit <default>`).
     3. One plain-language sentence explaining how STG will behave after the change.
   - Ask for confirmation via `UI.AskInteractive` (Apply / Adjust / Cancel) and **HALT** until confirmed.
5. **Apply & Confirm:**
   - Apply ONLY the confirmed targeted key(s) via `stg_project_state` (`action: "apply_override"`, `dryRun: false`) or native file edit, preserving the Override-Only header comments and all unrelated user keys.
   - Confirm what was updated, remind the user that existing `.agents/stg/<slug>/task_queue.md` epics keep their snapshotted mode unless updated, and reference `/stg-info` or `docs/configuration.md` if they ever want the full option catalog.

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Runtime.ProgrammaticExec`:** When effective `STG_EXEC_MODE != "direct-tools"`, prefer the bundled `stg` MCP server tools (`stg_project_state`, `stg_discover_stack`, `stg_queue_ops`, `stg_check_gate`, `stg_verify_layers`, `stg_parse_report`, `stg_mutation_batch` registered via `.mcp.json` — and chain them inside Claude's programmatic tool calling / code execution environment when available). If the MCP server is not connected, invoke `node "${CLAUDE_PLUGIN_ROOT}/runtime/stg-exec.mjs" <operation> --input '<json>'` via `Bash`. If neither is available or `STG_EXEC_MODE="direct-tools"`, fall back cleanly to native `Read`, `Edit`, and `Bash` tools.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
