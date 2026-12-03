---
name: stg-audit
description: Run mutation audit and final All-Green verification across active test layers.
argument-hint: "[--epic slug]"
---

<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->

Follow the core `spec-test-gate` workflow rules and the phase instructions below.

# Phase: Audit (`/stg-audit` — Phase 4)

Follow the `auditor` agent contract to prove that the test suite actually guards core invariants across all active test layers and confirm a final All-Green state.

## Syntax

```text
/stg-audit [--epic <slug>]
```

## Steps

1. Read `.agents/stg/stack.env` and resolve `.agents/stg/<slug>/task_queue.md`.
2. Confirm every task in the epic has `Impl Status = Green`. If any task is still pending, HALT and direct the user to finish `/stg-implement` first.
3. If `Runtime.SpawnSubagent` is available and `STG_SUBAGENT_MODE != "fresh-session"`, spawn an isolated **`auditor`** subagent with the epic spec, implemented file list, and active test commands. Otherwise execute the `auditor` contract directly.
4. **Mutation Verification:**
   - If `MUTATION_CMD` is configured in `.agents/stg/stack.env`, run it and inspect surviving mutants.
   - Additionally (or when `MUTATION_CMD` is blank), select core domain invariants from the epic (boundary checks, auth gates, state locks, rollback rules) and inject controlled temporary mutations one by one (invert conditionals, bypass validation, alter return codes).
   - Run all active layers in `STG_TEST_LAYERS` (`L1_UNIT_TEST_CMD`, `L2_API_TEST_CMD`, `L3_E2E_TEST_CMD`):
     - **FAIL** = invariant genuinely guarded (good).
     - **PASS** = **mirage test** detected — flag exact invariant and test file for reinforcement.
   - Cleanly revert each temporary mutation (`git checkout -- <file>`) immediately after verifying.
5. **Final All-Green Validation:**
   - Run `LINT_CMD` (if set) and full validation across every active layer in `STG_TEST_LAYERS` plus `REGRESSION_TEST_CMD`.
   - Report explicit PASS/FAIL per active layer, confirm zero temporary mutations remain, and list any mirage tests found.
   - NEVER modify test files to match broken code.

## Platform Capability Binding (Google Antigravity)

- **`UI.AskInteractive`:** Use Google Antigravity's native interactive prompt / confirmation UI when available to present `QUESTION [N]` items and linked `SUGGESTION [N.M]` options. When unavailable, fall back to the exact numbered Markdown format (`QUESTION [N]:`, `SUGGESTION [N.M]:`, `SUGGESTION [S-K]:`).
- **`Runtime.SpawnSubagent`:** Dispatch an isolated Antigravity subagent (`test-author`, `implementer`, or `auditor`) with ONLY that task's isolated prompt from Section 3 of `.agents/stg/<slug>/task_queue.md` and `.agents/stg/stack.env` commands. If subagents are unavailable or `STG_SUBAGENT_MODE="fresh-session"`, emit a copy-ready Fresh-Session Handoff Card for a new session.
- **`Command.Register`:** Phase skills under `plugins/spec-test-gate/skills/<name>/SKILL.md` inherit their canonical names, descriptions, and argument hints directly from `core/manifest.json` (`stg-init`, `stg-mode`, `stg`, `stg-test`, `stg-implement`, `stg-audit`, `stg-clean`).
