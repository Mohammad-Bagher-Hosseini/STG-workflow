# Epic Specification & Task Queue

> **Ownership:** The spec below is USER-AUTHORED. The AI only interrogated with `QUESTION [N]` / `SUGGESTION [N.M]` / `SUGGESTION [S-K]`. Never silently redesign it.

## 0. Epic Metadata & Mode Snapshot

- **Epic Slug:** `<slug>`
- **Mode:** `<STG_MODE>`
- **Active Test Layers:** `<STG_TEST_LAYERS>`
- **Active Quadrants:** `<STG_QUADRANTS>`
- **Task Granularity:** `<STG_TASK_GRANULARITY>`
- **Audit Required:** `<STG_AUDIT_REQUIRED>`
- **Default Review Mode:** `<STG_REVIEW_MODE>`

## 1. Final User Spec (Touched Artifacts & Complete Logic)

- **Artifacts & Logic:**
- **Boundaries:**
- **Interfaces & Signatures:**
- **Invariants:**

## 2. Task Queue (User-Approved)

A task is test-complete ONLY when EVERY active layer in `Active Test Layers` above is verified as pure behavioral `Red`. Include ONLY the active test-layer columns (`L1`, `L2`, `L3`) in the table below.

| Task ID | Boundary / Component | Invariant / Assertion | Quadrant | L1 | L2 | L3 | Impl Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |

## 3. Per-Task Summaries & Isolated Worker Prompts

Each task below has a concise summary plus two self-contained, bias-free prompts used by the orchestrator (to spawn isolated subagents) or by the user (in fresh-session fallback).

### T-01: `<short task title>`

- **Summary:** `<1-3 concise sentences describing exact behavior, boundary, and expected outcome>`
- **Staged Test Files:** `<filled by orchestrator after Phase 2>`

#### Test Author Prompt (Isolated — Phase 2)

```text
ACTIVE_TASK: T-01
Role: Execute the STG test-author worker contract for ONLY T-01.
Spec Slice: <exact user-approved spec slice relevant to T-01>
Boundary & Contract: <exact signature/route/table/component>
Invariant & Quadrant: <exact assertion + Q1/Q2/Q3/Q4>
Active Test Layers: <STG_TEST_LAYERS>
Commands: <relevant commands from .agents/stg/stack.env>
Hard Rules: Write failing tests for active layers FIRST; scaffold minimal empty stubs only; zero production logic; verify pure behavioral Red on every active layer; do not touch any other task.
```

#### Implementer Prompt (Isolated — Phase 3)

```text
ACTIVE_TASK: T-01
Role: Execute the STG implementer worker contract for ONLY T-01.
Spec Slice: <exact user-approved spec slice relevant to T-01>
Target Production Files / Boundaries: <expected source files>
Frozen Test Files: <filled from Staged Test Files>
Validation Commands: <active test layers + REGRESSION_TEST_CMD + LINT_CMD from .agents/stg/stack.env>
Hard Rules: Write minimal production logic strictly from the spec slice to turn T-01 Green; NEVER modify/delete/skip test files; pass lint + full regression; leave changes uncommitted.
```
