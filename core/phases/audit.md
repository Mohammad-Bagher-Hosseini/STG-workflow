# Phase: Audit (`/stg-audit` — Phase 4)

Follow the `auditor` agent contract to prove that the test suite actually guards core invariants across all active test layers and confirm a final All-Green state without disturbing uncommitted Phase 3 implementation changes.

## Syntax

```text
/stg-audit [--epic <slug>]
```

## Steps

1. Inspect effective config and epic state via `Runtime.ProgrammaticExec` (`stg_project_state` inspect) when available, or read `.agents/stg/stack.env`, active `.agents/stg/layers/l*.env`, `.agents/stg/test-rules.md`, and `.agents/stg/<slug>/task_queue.md` directly (resolving omitted override-only keys from the active `STG_MODE` preset/profile and `core/manifest.json` `defaults`).
2. Confirm every task in the epic has `Impl Status = Green`. If any task is still `pending` or `Implemented`, HALT and direct the user to finish `/stg-implement` verification first.
3. If `Runtime.SpawnSubagent` is available and effective `STG_SUBAGENT_MODE != "fresh-session"`, spawn an isolated **`auditor`** subagent with the epic spec, implemented file list, effective active layer configs, and `L3_ALLOW_MUTATION_AUDIT` policy. Otherwise execute the `auditor` contract directly.
4. **Mutation Verification (Uncommitted-Safe):**
   - Check effective `L3_ALLOW_MUTATION_AUDIT` (from `.agents/stg/layers/l3.env`, default `"true"`). If `L3` is active and `L3_ALLOW_MUTATION_AUDIT="false"`, do NOT inject mutations against `L3` (run mutation checks against active `L1`/`L2` layers and note this clearly in the audit report).
   - **Programmatic Batch (`Runtime.ProgrammaticExec` preferred):**
     - If `MUTATION_CMD` is configured in `.agents/stg/stack.env`, invoke `stg_mutation_batch` with `mode: "cmd"` to inspect surviving mutants cleanly without flooding context.
     - Select core domain invariants from the epic (boundary checks, auth gates, state locks, rollback rules), compose semantic patches (`{ id, invariant, file, find, replace }`), and invoke `stg_mutation_batch` with `mode: "patches"`. The engine snapshots exact working-tree bytes before mutating, runs eligible active layers, flags `KILLED` vs `MIRAGE`, and restores exact pre-mutation bytes in `finally`.
   - **Fallback (when `Runtime.ProgrammaticExec` is unavailable or `STG_EXEC_MODE="direct-tools"`):**
     - Save exact pre-mutation file contents before applying each controlled temporary mutation one by one, run mutation-eligible active layers honoring effective `L*_ENV_LIFECYCLE` and `L*_REPORT_MODE` (`FAIL` = guarded, `PASS` = **mirage test**), and restore exact pre-mutation bytes immediately after verifying. **NEVER** run `git checkout -- <file>`, which would discard uncommitted Phase 3 edits.
5. **Final All-Green Validation:**
   - Run `BUILD_CHECK_CMD` (if set), `LINT_CMD` (if set), every active layer in effective `STG_TEST_LAYERS` (including `L3` in non-mutated form even if `L3_ALLOW_MUTATION_AUDIT="false"`), and `REGRESSION_TEST_CMD` (preferring `stg_verify_layers` with `phase: "green"` when available).
   - Report explicit PASS/FAIL per active layer, confirm zero temporary mutations remain and uncommitted Phase 3 implementation is intact, and list any mirage tests found.
   - NEVER modify test files to match broken code.
