// Zero-dependency sandbox test suite verifying STG PTC engine contracts,
// safety invariants, kill-switch behavior, and stdio MCP protocol.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dispatchOperation } from "../core/engine/dispatch.mjs";

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(TEST_DIR, "..");

// Creates an isolated temporary sandbox project directory and registers cleanup.
function makeSandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), "stg-ptc-sandbox-"));
  t.after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

// Initializes a git repository inside sandboxDir with a baseline commit.
function initGitRepo(sandboxDir) {
  spawnSync("git", ["init"], { cwd: sandboxDir, stdio: "ignore" });
  spawnSync("git", ["config", "user.email", "stg-test@example.com"], {
    cwd: sandboxDir,
    stdio: "ignore"
  });
  spawnSync("git", ["config", "user.name", "STG Test"], {
    cwd: sandboxDir,
    stdio: "ignore"
  });
  spawnSync("git", ["add", "."], { cwd: sandboxDir, stdio: "ignore" });
  spawnSync("git", ["commit", "-m", "init"], { cwd: sandboxDir, stdio: "ignore" });
}

// Writes a minimal valid .agents/stg/ setup into sandboxDir.
function seedMinimalStg(sandboxDir, options) {
  const {
    stackContent = 'STG_MODE="standard"\n',
    l1Content = 'L1_DIR="tests/unit"\nL1_CMD="node -e \\"process.exit(0)\\""\n',
    l2Content = 'L2_DIR="tests/integration"\nL2_CMD="node -e \\"process.exit(0)\\""\n',
    l3Content = null
  } = options || {};

  mkdirSync(join(sandboxDir, ".agents/stg/layers"), { recursive: true });
  mkdirSync(join(sandboxDir, ".agents/stg/modes"), { recursive: true });
  mkdirSync(join(sandboxDir, ".agents/stg/reports"), { recursive: true });
  writeFileSync(join(sandboxDir, ".agents/stg/stack.env"), stackContent, "utf8");
  writeFileSync(join(sandboxDir, ".agents/stg/layers/l1.env"), l1Content, "utf8");
  writeFileSync(join(sandboxDir, ".agents/stg/layers/l2.env"), l2Content, "utf8");
  if (l3Content !== null) {
    writeFileSync(join(sandboxDir, ".agents/stg/layers/l3.env"), l3Content, "utf8");
  }
  writeFileSync(
    join(sandboxDir, ".agents/stg/test-rules.md"),
    "# STG Rules\n\n## L1 (Unit) Rules\n- Pure unit only.\n\n## L2 (Integration) Rules\n- Use local DB.\n\n## L3 (System / Acceptance) Rules\n- Black-box only.\n",
    "utf8"
  );
}

// Writes a sample task_queue.md with two tasks for queue and gate tests.
function seedEpicQueue(sandboxDir, slug, l1Status, l2Status) {
  const epicDir = join(sandboxDir, ".agents/stg", slug);
  mkdirSync(epicDir, { recursive: true });
  const content = [
    "# Epic Specification & Task Queue",
    "",
    "## 0. Epic Metadata & Mode Snapshot",
    "",
    `- **Epic Slug:** \`${slug}\``,
    "- **Mode:** `standard`",
    "- **Active Test Layers:** `L1,L2`",
    "- **Active Quadrants:** `Q1,Q4`",
    "",
    "## 2. Task Queue (User-Approved)",
    "",
    "| Task ID | Boundary / Component | Invariant / Assertion | Quadrant | L1 Unit | L2 Integration | Impl Status |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    `| T-01 | auth.login | valid credentials return 200 | Q1 | ${l1Status} | ${l2Status} | pending |`,
    "| T-02 | auth.login | invalid password returns 401 | Q4 | pending | pending | pending |",
    "",
    "## 3. Per-Task Summaries & Isolated Worker Prompts",
    "",
    "### T-01: `login happy path`",
    "",
    "- **Summary:** `Return 200 and token for valid login.`",
    "- **Staged Test Files:** `tests/unit/login.test.mjs`",
    "- **Touched Production Files:** `src/login.mjs`",
    "",
    "#### Test Author Prompt (Isolated — Phase 2)",
    "",
    "```text",
    "ACTIVE_TASK: T-01",
    "Only T-01 test instructions.",
    "```",
    "",
    "#### Implementer Prompt (Isolated — Phase 3)",
    "",
    "```text",
    "ACTIVE_TASK: T-01",
    "Only T-01 implement instructions.",
    "```",
    "",
    "### T-02: `login invalid password`",
    "",
    "- **Summary:** `Return 401 for bad password.`",
    "- **Staged Test Files:** `tests/unit/login_fail.test.mjs`",
    "- **Touched Production Files:** `src/login.mjs`",
    "",
    "#### Test Author Prompt (Isolated — Phase 2)",
    "",
    "```text",
    "ACTIVE_TASK: T-02",
    "SECRET_T02_ONLY_MARKER",
    "```",
    "",
    "#### Implementer Prompt (Isolated — Phase 3)",
    "",
    "```text",
    "ACTIVE_TASK: T-02",
    "Implement T-02 only.",
    "```"
  ].join("\n") + "\n";

  writeFileSync(join(epicDir, "task_queue.md"), content, "utf8");
}

test("stg_project_state resolves override-only inheritance, drift, and applies minimal overrides", (t) => {
  const sandbox = makeSandbox(t);
  seedMinimalStg(sandbox, {
    stackContent: 'STG_MODE="standard"\nSTG_AUDIT_REQUIRED="true"\n'
  });

  const inspected = dispatchOperation("stg_project_state", {
    projectDir: sandbox,
    action: "inspect"
  });
  assert.equal(inspected.ok, true);
  assert.equal(inspected.data.initialized, true);
  assert.deepEqual(inspected.data.activeLayers, ["L1", "L2"]);
  assert.equal(inspected.data.effectiveStack.STG_REVIEW_MODE, "gated");
  assert.equal(inspected.data.effectiveStack.STG_EXEC_MODE, "auto");
  assert.equal(inspected.data.presetDrifts.length, 1);
  assert.equal(inspected.data.presetDrifts[0].key, "STG_AUDIT_REQUIRED");

  const dryRun = dispatchOperation("stg_project_state", {
    projectDir: sandbox,
    action: "apply_override",
    target: "stack",
    unset: ["STG_AUDIT_REQUIRED"],
    set: { STG_REVIEW_MODE: "no-review" },
    dryRun: true
  });
  assert.equal(dryRun.ok, true);
  assert.equal(dryRun.data.changed, true);

  // Dry-run must not modify stack.env.
  assert.match(readFileSync(join(sandbox, ".agents/stg/stack.env"), "utf8"), /STG_AUDIT_REQUIRED/);

  const applied = dispatchOperation("stg_project_state", {
    projectDir: sandbox,
    action: "apply_override",
    target: "stack",
    unset: ["STG_AUDIT_REQUIRED"],
    set: { STG_REVIEW_MODE: "no-review" },
    dryRun: false
  });
  assert.equal(applied.ok, true);

  const after = dispatchOperation("stg_project_state", {
    projectDir: sandbox,
    action: "inspect"
  });
  assert.equal(after.data.presetDrifts.length, 0);
  assert.equal(after.data.effectiveStack.STG_REVIEW_MODE, "no-review");
});

test("stg_discover_stack detects Node/TS and Bruno projects in a single pass", (t) => {
  const sandbox = makeSandbox(t);
  writeFileSync(
    join(sandbox, "package.json"),
    JSON.stringify({
      name: "demo",
      scripts: { test: "vitest run", lint: "eslint .", typecheck: "tsc --noEmit" },
      devDependencies: { vitest: "^2.0.0", typescript: "^5.0.0" }
    }),
    "utf8"
  );
  mkdirSync(join(sandbox, "tests/bruno"), { recursive: true });
  writeFileSync(join(sandbox, "tests/bruno/bruno.json"), "{}", "utf8");
  writeFileSync(join(sandbox, "docker-compose.yml"), "services: {}\n", "utf8");

  const res = dispatchOperation("stg_discover_stack", { projectDir: sandbox });
  assert.equal(res.ok, true);
  assert.equal(res.data.candidates.L1.tool, "vitest");
  assert.equal(res.data.candidates.L3.tool, "bruno");
  assert.equal(res.data.candidates.L3.runtime, "docker");
  assert.equal(res.data.candidates.lintCmd, "npm run lint");
  assert.equal(res.data.candidates.buildCmd, "npm run typecheck");
});

test("stg_queue_ops extracts isolated single-task payload with zero cross-task leakage and updates rows atomically", (t) => {
  const sandbox = makeSandbox(t);
  seedMinimalStg(sandbox);
  seedEpicQueue(sandbox, "login-api", "Staged", "Staged");

  const extracted = dispatchOperation("stg_queue_ops", {
    projectDir: sandbox,
    epic: "login-api",
    op: "extract_task",
    taskId: "T-01",
    role: "test-author"
  });
  assert.equal(extracted.ok, true);
  assert.equal(extracted.data.activeTask, "T-01");
  assert.deepEqual(extracted.data.lockedOutTasks, ["T-02"]);
  assert.doesNotMatch(extracted.data.prompt, /SECRET_T02_ONLY_MARKER/);
  assert.match(extracted.data.testRulesExcerpt, /L1 \(Unit\) Rules/);
  assert.doesNotMatch(extracted.data.testRulesExcerpt, /L3 \(System/);

  const updated = dispatchOperation("stg_queue_ops", {
    projectDir: sandbox,
    epic: "login-api",
    op: "update_status",
    taskId: "T-01",
    updates: { L1: "Red", L2: "Red" },
    stagedTestFiles: ["tests/unit/login.test.mjs", "tests/integration/login.int.test.mjs"]
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.data.columns.L1, "Red");
  assert.equal(updated.data.columns.L2, "Red");
});

test("stg_check_gate enforces Active-Layers-Red, Frozen-Tests, and Comment Policy gates", (t) => {
  const sandbox = makeSandbox(t);
  seedMinimalStg(sandbox);
  seedEpicQueue(sandbox, "login-api", "Staged", "Red");

  // Active-Layers-Red gate must reject Staged.
  const redBlocked = dispatchOperation("stg_check_gate", {
    projectDir: sandbox,
    epic: "login-api",
    gate: "active_layers_red",
    reviewMode: "gated"
  });
  assert.equal(redBlocked.ok, true);
  assert.equal(redBlocked.data.passed, false);
  assert.equal(redBlocked.data.violations[0].code, "LAYER_NOT_RED");

  // Upgrade L1 to Red and re-verify gate passes.
  dispatchOperation("stg_queue_ops", {
    projectDir: sandbox,
    epic: "login-api",
    op: "update_status",
    taskId: "T-01",
    updates: { L1: "Red" }
  });
  const redPassed = dispatchOperation("stg_check_gate", {
    projectDir: sandbox,
    epic: "login-api",
    gate: "active_layers_red",
    reviewMode: "gated"
  });
  assert.equal(redPassed.data.passed, true);

  // Set up baseline git repo to verify frozen_tests and comment_policy.
  mkdirSync(join(sandbox, "src"), { recursive: true });
  mkdirSync(join(sandbox, "tests/unit"), { recursive: true });
  writeFileSync(join(sandbox, "src/login.mjs"), "export function login() {\n  return true;\n}\n", "utf8");
  writeFileSync(join(sandbox, "tests/unit/login.test.mjs"), "// frozen test\n", "utf8");
  initGitRepo(sandbox);

  // Modify production file with a trailing inline comment.
  writeFileSync(
    join(sandbox, "src/login.mjs"),
    "export function login() {\n  return true; // forbidden inline comment\n}\n",
    "utf8"
  );
  const commentFail = dispatchOperation("stg_check_gate", {
    projectDir: sandbox,
    gate: "comment_policy"
  });
  assert.equal(commentFail.data.passed, false);
  assert.equal(commentFail.data.violations[0].code, "INLINE_COMMENT");

  // Modify frozen test file and verify frozen_tests catches it.
  writeFileSync(join(sandbox, "tests/unit/login.test.mjs"), "// altered test\n", "utf8");
  const frozenFail = dispatchOperation("stg_check_gate", {
    projectDir: sandbox,
    epic: "login-api",
    gate: "frozen_tests"
  });
  assert.equal(frozenFail.data.passed, false);
  assert.equal(frozenFail.data.violations[0].code, "FROZEN_TEST_MODIFIED");
});

test("stg_verify_layers guarantees ENV_DOWN on failure, redacts secrets, and handles terminal-manual", (t) => {
  const sandbox = makeSandbox(t);
  const markerPath = join(sandbox, "env-down-ran.txt");
  const secretToken = "SUPER_SECRET_LIVE_TOKEN_987654";
  writeFileSync(join(sandbox, ".env.live"), `LIVE_API_KEY="${secretToken}"\n`, "utf8");

  seedMinimalStg(sandbox, {
    stackContent: 'STG_MODE="full"\n',
    l1Content: [
      'L1_CMD="node -e \\"console.error(\'AssertionError in tests/unit/login.test.mjs\'); process.exit(1)\\""',
      'L1_REPORT_MODE="terminal-auto"'
    ].join("\n") + "\n",
    l2Content: [
      'L2_CMD="node -e \\"process.exit(0)\\""',
      'L2_REPORT_MODE="terminal-manual"'
    ].join("\n") + "\n",
    l3Content: [
      'L3_EXTERNAL_DEPS="live"',
      'L3_EXTERNAL_ENV_FILE=".env.live"',
      `L3_ENV_UP_CMD="node -e \\"process.exit(0)\\""`,
      `L3_CMD="node -e \\"console.error('AssertionError key=' + process.env.LIVE_API_KEY); process.exit(1)\\""`,
      `L3_ENV_DOWN_CMD="node -e \\"require('node:fs').writeFileSync('env-down-ran.txt', 'down')\\""`
    ].join("\n") + "\n"
  });
  seedEpicQueue(sandbox, "login-api", "Staged", "Staged");

  const res = dispatchOperation("stg_verify_layers", {
    projectDir: sandbox,
    epic: "login-api",
    phase: "red",
    includeShared: false
  });
  assert.equal(res.ok, true);

  // L2 terminal-manual must not execute and must return manualRequired commands.
  assert.equal(res.data.manualRequired.length, 1);
  assert.equal(res.data.manualRequired[0].layer, "L2");

  // L1 must classify as behavioral_red and map back to T-01.
  const l1Res = res.data.results.find((r) => r.layer === "L1");
  assert.equal(l1Res.classification, "behavioral_red");
  assert.equal(l1Res.passed, true);
  assert.equal(l1Res.mappedTasks.length, 1);
  assert.equal(l1Res.mappedTasks[0].taskId, "T-01");

  // L3 must run ENV_DOWN even though CMD exited 1, and must redact LIVE_API_KEY.
  assert.equal(existsSync(markerPath), true);
  const l3Res = res.data.results.find((r) => r.layer === "L3");
  assert.equal(l3Res.envDownOk, true);
  assert.doesNotMatch(l3Res.excerpt, new RegExp(secretToken));
  assert.match(l3Res.excerpt, /\[REDACTED\]/);
});

test("stg_mutation_batch preserves uncommitted Phase 3 edits byte-for-byte and enforces L3_ALLOW_MUTATION_AUDIT", (t) => {
  const sandbox = makeSandbox(t);
  mkdirSync(join(sandbox, "src"), { recursive: true });
  mkdirSync(join(sandbox, "tests/unit"), { recursive: true });

  // Baseline committed version (old stub).
  writeFileSync(join(sandbox, "src/calc.mjs"), "export function isAdult() {\n  return false;\n}\n", "utf8");
  writeFileSync(
    join(sandbox, "tests/unit/calc.test.mjs"),
    [
      'import { isAdult } from "../../src/calc.mjs";',
      "if (!isAdult(20) || isAdult(17)) {",
      '  console.error("AssertionError: age boundary failed");',
      "  process.exit(1);",
      "}"
    ].join("\n") + "\n",
    "utf8"
  );
  initGitRepo(sandbox);

  // Uncommitted Phase 3 implementation (must NEVER be reverted to committed stub!).
  const uncommittedImpl = "export function isAdult(age) {\n  return age >= 18;\n}\n";
  writeFileSync(join(sandbox, "src/calc.mjs"), uncommittedImpl, "utf8");

  seedMinimalStg(sandbox, {
    stackContent: 'STG_MODE="full"\n',
    l1Content: 'L1_CMD="node tests/unit/calc.test.mjs"\n',
    l2Content: 'L2_CMD="node -e \\"process.exit(0)\\""\n',
    l3Content: 'L3_CMD="node -e \\"process.exit(0)\\""\nL3_ALLOW_MUTATION_AUDIT="false"\n'
  });

  const auditRes = dispatchOperation("stg_mutation_batch", {
    projectDir: sandbox,
    mode: "patches",
    patches: [
      {
        id: "M-1",
        invariant: "age boundary >= 18",
        file: "src/calc.mjs",
        find: "age >= 18",
        replace: "age > 21"
      },
      {
        id: "M-2",
        invariant: "no-op mirage check",
        file: "src/calc.mjs",
        find: "return age >= 18;",
        replace: "return (age >= 18);"
      }
    ]
  });

  assert.equal(auditRes.ok, true);
  assert.deepEqual(auditRes.data.eligibleLayers, ["L1", "L2"]);
  assert.equal(auditRes.data.skippedLayers.length, 1);
  assert.equal(auditRes.data.skippedLayers[0].layer, "L3");
  assert.equal(auditRes.data.mutants[0].status, "KILLED");
  assert.deepEqual(auditRes.data.mutants[0].caughtByLayers, ["L1"]);
  assert.equal(auditRes.data.mutants[1].status, "MIRAGE");
  assert.equal(auditRes.data.cleanRestored, true);

  // Exact uncommitted Phase 3 implementation must remain intact byte-for-byte.
  assert.equal(readFileSync(join(sandbox, "src/calc.mjs"), "utf8"), uncommittedImpl);
});

test("STG_EXEC_MODE kill-switch triggers fallbackRequired and writes metadata-only beta trace", (t) => {
  const sandbox = makeSandbox(t);
  seedMinimalStg(sandbox, {
    stackContent: 'STG_MODE="lite"\nSTG_EXEC_MODE="direct-tools"\n'
  });

  const blocked = dispatchOperation("stg_discover_stack", { projectDir: sandbox });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.fallbackRequired, true);
  assert.equal(blocked.execMode, "direct-tools");

  const tracePath = join(sandbox, ".agents/stg/reports/beta-trace.jsonl");
  assert.equal(existsSync(tracePath), true);
  const traceEntry = JSON.parse(readFileSync(tracePath, "utf8").trim().split("\n").pop());
  assert.equal(traceEntry.operation, "stg_discover_stack");
  assert.equal(traceEntry.status, "fallback");
});

test("bin/stg-exec.mjs and bin/stg-mcp.mjs work over CLI and JSON-RPC 2.0 stdio", (t) => {
  const sandbox = makeSandbox(t);
  seedMinimalStg(sandbox);

  const execRes = spawnSync(
    process.execPath,
    [
      resolve(REPO_ROOT, "bin/stg-exec.mjs"),
      "stg_project_state",
      "--project",
      sandbox,
      "--input",
      '{"action":"inspect"}'
    ],
    { encoding: "utf8" }
  );
  assert.equal(execRes.status, 0);
  const execJson = JSON.parse(execRes.stdout.trim());
  assert.equal(execJson.ok, true);
  assert.equal(execJson.data.initialized, true);

  const mcpInput = [
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "stg_project_state",
        arguments: { projectDir: sandbox, action: "inspect" }
      }
    })
  ].join("\n") + "\n";

  const mcpRes = spawnSync(process.execPath, [resolve(REPO_ROOT, "bin/stg-mcp.mjs")], {
    input: mcpInput,
    encoding: "utf8"
  });
  assert.equal(mcpRes.status, 0);
  const responses = mcpRes.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(responses.length, 3);
  assert.equal(responses[0].result.serverInfo.name, "stg-workflow-mcp");
  assert.equal(responses[1].result.tools.length, 7);
  const toolPayload = JSON.parse(responses[2].result.content[0].text);
  assert.equal(toolPayload.ok, true);
  assert.equal(toolPayload.data.initialized, true);
});
