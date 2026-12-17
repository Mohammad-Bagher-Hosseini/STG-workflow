---
description: "Run mutation audit and final All-Green verification across active test layers (respecting L3_ALLOW_MUTATION_AUDIT and L*_REPORT_MODE)."
argument-hint: "[--epic slug]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow `skills/spec-test-gate/SKILL.md` core rules and the phase instructions below.

# Phase: Audit (`/stg-audit` — Phase 4)

Follow the `auditor` agent contract to prove that the test suite actually guards core invariants across all active test layers and confirm a final All-Green state.

## Syntax

```text
/stg-audit [--epic <slug>]
```

## Steps

1. Read `.agents/stg/stack.env`, active `.agents/stg/layers/l*.env` files, `.agents/stg/test-rules.md`, and resolve `.agents/stg/<slug>/task_queue.md`. Resolve any omitted override-only keys from the active `STG_MODE` preset (or `.agents/stg/modes/<STG_MODE>.env`) and `core/manifest.json` `defaults`.
2. Confirm every task in the epic has `Impl Status = Green`. If any task is still `pending` or `Implemented`, HALT and direct the user to finish `/stg-implement` verification first.
3. If `Runtime.SpawnSubagent` is available and effective `STG_SUBAGENT_MODE != "fresh-session"`, spawn an isolated **`auditor`** subagent with the epic spec, implemented file list, effective active layer configs, and `L3_ALLOW_MUTATION_AUDIT` policy. Otherwise execute the `auditor` contract directly.
4. **Mutation Verification:**
   - Check effective `L3_ALLOW_MUTATION_AUDIT` (from `.agents/stg/layers/l3.env`, default `"true"`). If `L3` is active and `L3_ALLOW_MUTATION_AUDIT="false"`, do NOT inject mutations against `L3` (run mutation checks against active `L1`/`L2` layers and note this clearly in the audit report).
   - If `MUTATION_CMD` is configured in `.agents/stg/stack.env`, run it and inspect surviving mutants.
   - Additionally (or when `MUTATION_CMD` is blank), select core domain invariants from the epic (boundary checks, auth gates, state locks, rollback rules) and inject controlled temporary mutations one by one (invert conditionals, bypass validation, alter return codes).
   - Run all mutation-eligible active layers honoring each layer's effective `L*_ENV_LIFECYCLE` and `L*_REPORT_MODE` (`terminal-auto`, `terminal-manual`, or `file`):
     - **FAIL** = invariant genuinely guarded (good).
     - **PASS** = **mirage test** detected — flag exact invariant and test file for reinforcement.
   - Cleanly revert each temporary mutation (`git checkout -- <file>`) immediately after verifying.
5. **Final All-Green Validation:**
   - Run `BUILD_CHECK_CMD` (if set), `LINT_CMD` (if set), every active layer in effective `STG_TEST_LAYERS` (including `L3` in non-mutated form even if `L3_ALLOW_MUTATION_AUDIT="false"`), and `REGRESSION_TEST_CMD`.
   - Report explicit PASS/FAIL per active layer, confirm zero temporary mutations remain, and list any mirage tests found.
   - NEVER modify test files to match broken code.

## Platform Capability Binding (Claude Code)

- **`UI.AskInteractive`:** Prefer Claude Code's native `AskUserQuestion` tool (phrased in the user's active conversation language without unexplained jargon) to present `QUESTION [N]` items with `SUGGESTION [N.1]`, `SUGGESTION [N.2]`, ... as selectable choices (plus free-text custom reply) and `SUGGESTION [S-K]` accept/reject prompts. If unavailable or if a batch exceeds widget limits, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Use Claude Code's native `Agent` / `Task` subagent tool to spawn an isolated `test-author`, `implementer`, or `auditor` worker with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md`, effective active `.agents/stg/layers/l*.env` configs, and matching `.agents/stg/test-rules.md` sections — zero Phase 0 transcript. Record the returned agent ID per task. If subagent execution is disabled or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card.
- **`Runtime.ResumeSubagent`:** Use Claude Code's native `Agent` / `Task` resume parameter with the recorded per-task agent ID to route end-of-phase compile, lint, or test failures directly back to the exact worker that authored `T-[N]`. If resume is unavailable, spawn a single-task Fix subagent (or emit a targeted Fix Handoff Card) with ONLY `T-[N]`'s prompt, diff, and failure log.
- **`Command.Register`:** Slash commands inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-config`, `stg-info`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`) via `plugins/spec-test-gate/commands/<name>.md`.
