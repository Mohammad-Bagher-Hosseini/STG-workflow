# STG Configuration & Advanced Reference

This guide covers every configuration option, layer boundary, mode preset, Programmatic Tool Calling (PTC) engine setting, and execution policy in **Spec-Test-Gate (STG) v2.3 Beta**.

> **Prefer not to memorize keys or read docs manually?**
> - Run **`/stg-info <question>`** inside your harness to ask anything about STG rules, layers, modes, or your current project's workflow status (read-only, in your conversation language).
> - Run **`/stg-config`** and describe what you want to change in plain language. STG translates your request into minimal overrides, shows a clear preview, and asks for confirmation before editing any file.

---

## 1. Override-Only Configuration & Inheritance

Starting in **v2.2**, `.agents/stg/stack.env` and `.agents/stg/layers/{l1,l2,l3}.env` follow an **Override-Only** model:

1. **Base layer:** `core/manifest.json` `defaults` supplies safe global and per-layer defaults.
2. **Mode layer:** Your active `STG_MODE` preset (`lite`, `standard`, `full`, or custom profile in `.agents/stg/modes/<name>.env`) sets layers, quadrants, task granularity, verify timing, and audit policy.
3. **Project override layer:** Any key explicitly written in `.agents/stg/stack.env` or `.agents/stg/layers/l*.env` overrides the inherited value.

Existing full-key `.env` files from v2.1 remain **100% compatible** — explicit keys simply act as overrides.

### Example: Minimal Quickstart Config

`.agents/stg/stack.env`:
```bash
# Override-only STG config (unspecified keys inherit defaults from active preset and core/manifest.json).
# Tip: Run /stg-config and describe any behavior change in plain language instead of editing keys manually.

STG_MODE="standard"
BUILD_CHECK_CMD="go test -run=^$ ./..."
```

`.agents/stg/layers/l1.env`:
```bash
# Override-only STG config (unspecified keys inherit defaults from active preset and core/manifest.json).
# Tip: Run /stg-config and describe any behavior change in plain language instead of editing keys manually.

L1_TOOL="go-test"
L1_DIR="./internal/..."
L1_CMD="go test ./internal/..."
```

Because `STG_TEST_LAYERS`, `STG_QUADRANTS`, `STG_REVIEW_MODE`, `STG_VERIFY_TIMING`, `STG_EXEC_MODE`, `L1_RUNTIME`, and `L1_REPORT_MODE` are omitted, they inherit automatically from `standard` + `core/manifest.json` without clutter or preset drift.

---

## 2. Plain-Language Configuration (`/stg-config`)

Instead of opening `.env` files manually, tell `/stg-config` what you want to change:

| Plain-language request | Resulting minimal override | Target file |
| :--- | :--- | :--- |
| "My L2 Docker tests are slow — only run them at the end of the phase" | `L2_VERIFY_TIMING="end-of-phase"` | `.agents/stg/layers/l2.env` |
| "Run L1 unit tests after every single task, keep everything else at end of phase" | `L1_VERIFY_TIMING="per-task"` | `.agents/stg/layers/l1.env` |
| "Stop pausing after every task for review; run continuously" | `STG_REVIEW_MODE="no-review"` | `.agents/stg/stack.env` |
| "Disable the PTC engine and fall back to direct harness tools" | `STG_EXEC_MODE="direct-tools"` | `.agents/stg/stack.env` |
| "Let me run L3 tests in my own terminal and paste the output back" | `L3_REPORT_MODE="terminal-manual"` | `.agents/stg/layers/l3.env` |
| "L3 talks to live staging APIs, so don't inject mutations against L3" | `L3_EXTERNAL_DEPS="live"`, `L3_ALLOW_MUTATION_AUDIT="false"` | `.agents/stg/layers/l3.env` |
| "Reset L2 timing back to default" | Removes `L2_VERIFY_TIMING` override | `.agents/stg/layers/l2.env` |

---

## 3. Stack-Neutral Test Layer Philosophy

STG decouples **test level** from **protocol or tooling**, fitting pure backend APIs (e.g., Bruno against Docker), CLIs, workers, and full-stack web apps equally well:

| Layer | Level | Scope & Boundary |
| :--- | :--- | :--- |
| **L1** | **Unit** | Pure domain/service logic in isolation (in-memory; no DB, network, or OS; ports mocked/faked). |
| **L2** | **Integration** | Module and adapter wiring against real project-owned dependencies (white/gray-box: in-process, local, Docker, or hybrid). |
| **L3** | **System ↔ Acceptance** | Black-box full-system journeys via public entrypoints (Bruno HTTP/gRPC, Playwright, CLI). Ranges from **System** (`mocked` external deps) to **Acceptance** (`live` or `mixed` external deps). |

---

## 4. Built-in Presets & Custom Modes (`/stg-mode`)

| Preset | `STG_TEST_LAYERS` | `STG_QUADRANTS` | `STG_TASK_GRANULARITY` | `STG_VERIFY_TIMING` | `STG_AUDIT_REQUIRED` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `lite` | `L1` | `Q1` | `coarse` | `end-of-phase` | `false` |
| `standard` | `L1,L2` | `Q1,Q4` | `balanced` | `end-of-phase` | `false` |
| `full` | `L1,L2,L3` | `Q1,Q2,Q3,Q4` | `atomic` | `end-of-phase` | `true` |

- **Reserved names:** `lite`, `standard`, `full`, and `custom` are reserved (`custom` is reserved for unnamed `stack.env`-only overrides and must not be saved as `.agents/stg/modes/custom.env`).
- **Reusable profiles:** Run `/stg-mode create <name>` to store a named profile in `.agents/stg/modes/<name>.env` and activate it anytime via `/stg-mode <name>`.

### Behavior Quadrants (`STG_QUADRANTS`)

| Code | Name | What it covers |
| :--- | :--- | :--- |
| `Q1` | **Happy Path** | Core expected behavior for valid inputs and normal state transitions. |
| `Q2` | **Boundary** | Limits, empty/zero/max values, pagination edges, and threshold conditions. |
| `Q3` | **Invariant** | Domain rules, authorization gates, idempotency, and state-machine guarantees that must always hold. |
| `Q4` | **Failure / Rollback** | Invalid inputs, error status codes, retries, transaction rollbacks, and graceful failure handling. |

### Task Granularity (`STG_TASK_GRANULARITY`)

- `coarse`: Group by primary endpoint/feature behavior (minimal task count).
- `balanced`: Separate main happy paths from key failure/edge groups.
- `atomic`: One indivisible behavior per boundary and active quadrant.

---

## 5. Orthogonal Review Mode, Verification Timing & PTC Engine

STG keeps **human review pauses**, **when builds and tests execute**, and **how deterministic operations run** completely independent:

- **`STG_REVIEW_MODE`** (human pauses):
  - `gated` *(default)*: Process **one task** per turn (`ACTIVE_TASK: T-01 | LOCKED_OUT_TASKS: T-02..T-0N`), then **HALT** for your review.
  - `no-review` (or `--no-review` flag): Process tasks sequentially without pauses between tasks while still enforcing isolated per-task subagents, Active-Layers-Red gates, frozen tests, and a 2-strike Circuit Breaker.
- **`STG_VERIFY_TIMING`** (when tests run, overridable per layer via `L1_VERIFY_TIMING` / `L2_VERIFY_TIMING` / `L3_VERIFY_TIMING`):
  - `end-of-phase` *(default)*: Skip intermediate builds/tests between tasks (tasks mark `Staged` in Phase 2 or `Implemented` in Phase 3), then verify all `end-of-phase` layers once together. Any failure is mapped back to its owning task `T-[N]` and routed via `Runtime.ResumeSubagent`.
  - `per-task`: Verify immediately after each individual task finishes.
- **`STG_EXEC_MODE`** (Programmatic Tool Calling engine & Kill-Switch):
  - `auto` *(default)*: Prefer bundled zero-dependency MCP tools (`stg_*`) or single-shot `stg-exec.mjs` runner so config resolution, stack discovery, isolated task extraction, hard gate checks, layer lifecycles (`try/finally` `ENV_DOWN`), secret redaction, and uncommitted-safe mutation batches run deterministically outside LLM context — with automatic fallback to direct tools.
  - `mcp` / `script`: Force a specific PTC transport.
  - `direct-tools`: **Instant Kill-Switch** — disables PTC and reverts cleanly to direct native harness tools.
  - During Beta, metadata-only execution traces (operation name, duration, `ok | fallback | error`, zero source code or secrets) are written to `.agents/stg/reports/beta-trace.jsonl` (gitignored).

---

## 6. Complete Key Reference

### Global Settings (`.agents/stg/stack.env`)

| Key | Default | Values / Description |
| :--- | :--- | :--- |
| `STG_MODE` | `standard` | `lite` \| `standard` \| `full` \| `custom` \| `<named-profile>` |
| `STG_TEST_LAYERS` | *(from preset)* | Comma-separated subset of `L1,L2,L3` |
| `STG_QUADRANTS` | *(from preset)* | Comma-separated subset of `Q1,Q2,Q3,Q4` |
| `STG_TASK_GRANULARITY` | *(from preset)* | `coarse` \| `balanced` \| `atomic` |
| `STG_REVIEW_MODE` | `gated` | `gated` \| `no-review` |
| `STG_VERIFY_TIMING` | `end-of-phase` | `end-of-phase` \| `per-task` |
| `STG_AUDIT_REQUIRED` | *(from preset)* | `true` \| `false` |
| `STG_SUBAGENT_MODE` | `auto` | `auto` \| `force-subagent` \| `fresh-session` |
| `STG_EXEC_MODE` | `auto` | `auto` \| `mcp` \| `script` \| `direct-tools` (instant PTC kill-switch) |
| `STG_CMD_TIMEOUT_MS` | `120000` | Per-command timeout in milliseconds for `stg_verify_layers` / `stg_mutation_batch` |
| `BUILD_CHECK_CMD` | `""` | Optional compile/type-check command to confirm tests fail on behavior, not syntax |
| `LINT_CMD` | `""` | Optional linter command |
| `FORMAT_CMD` | `""` | Optional code formatter command |
| `REGRESSION_TEST_CMD` | `""` | Optional full regression command |
| `MUTATION_CMD` | `""` | Optional automated mutation-testing tool (when blank, Phase 4 auditor runs semantic patches via `stg_mutation_batch`) |

### Per-Layer Settings (`.agents/stg/layers/{l1,l2,l3}.env`)

Replace `L*` with `L1`, `L2`, or `L3`:

| Key | Default | Applicable Layers | Description |
| :--- | :--- | :--- | :--- |
| `L*_SCOPE` | *(per layer)* | L1, L2, L3 | Short description of what belongs in this layer |
| `L*_RUNTIME` | `local` (L1), `in-process` (L2), `docker` (L3) | L1, L2, L3 | L1: `local\|docker`; L2: `in-process\|local\|docker\|hybrid`; L3: `local\|docker\|remote` |
| `L*_EXEC_PREFIX` | `""` | L1, L2, L3 | Optional prefix when running tests inside a container |
| `L*_TOOL` | `""` | L1, L2, L3 | Test framework/tool (e.g., `go-test`, `vitest`, `pytest`, `bruno`, `playwright`) |
| `L*_DIR` | `""` | L1, L2, L3 | Directory or pattern where this layer's tests live |
| `L*_CMD` | `""` *(required when active)* | L1, L2, L3 | Full test suite command for this layer |
| `L*_TARGET_CMD` | `""` | L1, L2, L3 | Optional single-target command template using `{TARGET}` |
| `L*_ENV_UP_CMD` | `""` | L2, L3 | Optional command to bring up layer dependencies/stack |
| `L*_HEALTHCHECK_CMD` | `""` | L2, L3 | Optional readiness check run after `ENV_UP` |
| `L*_PREPARE_CMD` | `""` | L2, L3 | Optional migration/seed command run before tests |
| `L*_ENV_DOWN_CMD` | `""` | L2, L3 | Optional teardown/cleanup command after verification (guaranteed in `finally`) |
| `L*_ENV_LIFECYCLE` | `per-run` | L2, L3 | `per-run` \| `per-task` \| `manual` |
| `L*_REPORT_MODE` | `terminal-auto` | L1, L2, L3 | `terminal-auto` (agent runs & reads stdout) \| `terminal-manual` (user runs & pastes output) \| `file` (agent reads file in `REPORT_DIR`) |
| `L*_REPORT_DIR` | `.agents/stg/reports/l*` | L1, L2, L3 | Report folder used when `L*_REPORT_MODE="file"` (gitignored via managed block) |
| `L*_VERIFY_TIMING` | `inherit` | L1, L2, L3 | `inherit` \| `end-of-phase` \| `per-task` |
| `L3_EXTERNAL_DEPS` | `mocked` | L3 only | `mocked` (System) \| `live` (Acceptance) \| `mixed` (map services in `test-rules.md`) |
| `L3_EXTERNAL_ENV_FILE` | `""` | L3 only | Path to gitignored env file with sandbox/live credentials (automatically redacted from logs) |
| `L3_ALLOW_MUTATION_AUDIT` | `true` | L3 only | Whether Phase 4 mutation faults may run against L3 (`false` is interactively suggested for `live`/`mixed` without locking out `true`) |

---

## 7. Project State Layout (Target Repository)

STG writes ONLY inside `.agents/stg/` in your target project (plus an idempotent `.agents/stg/reports/` block in `.gitignore`), never modifying `AGENTS.md`:

```text
your-project/
  .agents/
    stg/
      .stg-manifest.json         # Installed version, schema_version, config_style, user-owned file list
      stack.env                  # Minimal override-only mode & shared commands
      layers/
        l1.env                   # L1 Unit overrides & command
        l2.env                   # L2 Integration overrides & command (when active)
        l3.env                   # L3 System/Acceptance overrides & command (when active)
      test-rules.md              # Qualitative testing rules per layer (+ mixed L3 service map)
      modes/
        hotfix.env               # Optional custom user-defined mode profiles
      reports/                   # File-based test reports & metadata-only beta traces (gitignored)
        l1/ l2/ l3/
        beta-trace.jsonl
      login-api/
        task_queue.md            # Final spec, mode snapshot, task table, per-task summaries & prompts
```
