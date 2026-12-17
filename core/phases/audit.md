# Phase: Audit (`/stg-audit` — Phase 4)

Follow the `auditor` agent contract to prove that the test suite actually guards core invariants across all active test layers and confirm a final All-Green state.

## Syntax

```text
/stg-audit [--epic <slug>]
```

## Steps

1. Read `.agents/stg/stack.env`, active `.agents/stg/layers/l*.env` files, `.agents/stg/test-rules.md`, and resolve `.agents/stg/<slug>/task_queue.md`.
2. Confirm every task in the epic has `Impl Status = Green`. If any task is still `pending` or `Implemented`, HALT and direct the user to finish `/stg-implement` verification first.
3. If `Runtime.SpawnSubagent` is available and `STG_SUBAGENT_MODE != "fresh-session"`, spawn an isolated **`auditor`** subagent with the epic spec, implemented file list, active layer configs, and `L3_ALLOW_MUTATION_AUDIT` policy. Otherwise execute the `auditor` contract directly.
4. **Mutation Verification:**
   - Check `L3_ALLOW_MUTATION_AUDIT` in `.agents/stg/layers/l3.env`. If `L3` is active and `L3_ALLOW_MUTATION_AUDIT="false"`, do NOT inject mutations against `L3` (run mutation checks against active `L1`/`L2` layers and note this clearly in the audit report).
   - If `MUTATION_CMD` is configured in `.agents/stg/stack.env`, run it and inspect surviving mutants.
   - Additionally (or when `MUTATION_CMD` is blank), select core domain invariants from the epic (boundary checks, auth gates, state locks, rollback rules) and inject controlled temporary mutations one by one (invert conditionals, bypass validation, alter return codes).
   - Run all mutation-eligible active layers honoring each layer's `L*_ENV_LIFECYCLE` and `L*_REPORT_MODE` (`terminal-auto`, `terminal-manual`, or `file`):
     - **FAIL** = invariant genuinely guarded (good).
     - **PASS** = **mirage test** detected — flag exact invariant and test file for reinforcement.
   - Cleanly revert each temporary mutation (`git checkout -- <file>`) immediately after verifying.
5. **Final All-Green Validation:**
   - Run `BUILD_CHECK_CMD` (if set), `LINT_CMD` (if set), every active layer in `STG_TEST_LAYERS` (including `L3` in non-mutated form even if `L3_ALLOW_MUTATION_AUDIT="false"`), and `REGRESSION_TEST_CMD`.
   - Report explicit PASS/FAIL per active layer, confirm zero temporary mutations remain, and list any mirage tests found.
   - NEVER modify test files to match broken code.
