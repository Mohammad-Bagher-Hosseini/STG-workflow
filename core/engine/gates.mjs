// Deterministic hard gatekeepers enforcing STG invariants in code:
// Active-Layers-Red Gate, Frozen-Tests Guard, and Comment Policy Check.
import { spawnSync } from "node:child_process";
import { loadCoreManifest, loadEffectiveConfig, readNormalized } from "./config.mjs";
import { buildTaskFileMap, parseTaskQueue, resolveEpicQueuePath } from "./queue.mjs";

// Executes a git command inside projectDir and returns stdout lines.
function runGit(projectDir, args) {
  const res = spawnSync("git", args, {
    cwd: projectDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  return {
    ok: res.status === 0,
    stdout: String(res.stdout || ""),
    stderr: String(res.stderr || "")
  };
}

// Normalizes relative POSIX paths for deterministic comparison.
function normalizeRelPath(p) {
  return String(p || "")
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/\/+$/, "");
}

// Determines whether a path looks like a test artifact based on layer dirs or naming conventions.
function isTestFilePath(filePath, knownTestFiles, layerDirs) {
  const clean = normalizeRelPath(filePath);
  if (knownTestFiles.has(clean)) {
    return true;
  }
  for (const dir of layerDirs) {
    const cleanDir = normalizeRelPath(dir).replace(/\/\.\.\.$/, "");
    if (cleanDir && cleanDir !== "." && (clean === cleanDir || clean.startsWith(`${cleanDir}/`))) {
      return true;
    }
  }
  return (
    /(^|\/)(__tests__|tests?|spec|e2e|bruno)\//i.test(clean) ||
    /(_test\.[^/]+|\.(test|spec)\.[^/]+|\.bru)$/i.test(clean)
  );
}

// Verifies Active-Layers-Red Gate before /stg-implement (no bypass).
export function checkActiveLayersRedGate(projectDir, options) {
  const { epic, taskId, reviewMode, manifest: providedManifest } = options || {};
  const manifest = providedManifest || loadCoreManifest();
  const cfg = loadEffectiveConfig(projectDir, manifest);
  const queueInfo = resolveEpicQueuePath(projectDir, epic, manifest);
  const parsed = parseTaskQueue(readNormalized(queueInfo.absPath));

  const activeLayers = parsed.metadata["Active Test Layers"]
    ? parsed.metadata["Active Test Layers"]
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    : cfg.activeLayers;

  const effectiveReview =
    reviewMode || cfg.effectiveStack.get("STG_REVIEW_MODE") || "gated";

  const pendingTasks = parsed.tasks.filter((t) => {
    const implStatus = (t.columns["Impl Status"] || "pending").toLowerCase();
    return implStatus !== "green" && implStatus !== "implemented";
  });

  let targets = [];
  if (taskId) {
    const upperId = String(taskId).trim().toUpperCase();
    const found = parsed.tasks.find((t) => t.taskId === upperId);
    if (!found) {
      return {
        gate: "active_layers_red",
        passed: false,
        violations: [
          {
            code: "TASK_NOT_FOUND",
            taskId: upperId,
            reason: `Task ${upperId} not found in ${queueInfo.relPath}.`
          }
        ]
      };
    }
    targets = [found];
  } else if (effectiveReview === "no-review") {
    targets = pendingTasks;
  } else if (pendingTasks.length > 0) {
    targets = [pendingTasks[0]];
  }

  const violations = [];
  for (const task of targets) {
    for (const layer of activeLayers) {
      const actual = (task.columns[layer] || "pending").trim();
      if (actual.toLowerCase() !== "red") {
        violations.push({
          code: "LAYER_NOT_RED",
          taskId: task.taskId,
          layer,
          actualStatus: actual,
          reason: `${task.taskId} layer ${layer} is '${actual}' (must be verified 'Red' before implementation).`
        });
      }
    }
  }

  return {
    gate: "active_layers_red",
    epic: queueInfo.slug,
    reviewMode: effectiveReview,
    checkedTasks: targets.map((t) => t.taskId),
    activeLayers,
    passed: violations.length === 0,
    violations
  };
}

// Verifies via git status/diff that zero test files were modified, deleted, or added during Phase 3.
export function checkFrozenTestsGate(projectDir, options) {
  const { epic, extraFrozenFiles = [], manifest: providedManifest } = options || {};
  const manifest = providedManifest || loadCoreManifest();
  const cfg = loadEffectiveConfig(projectDir, manifest);

  const knownTestFiles = new Set(extraFrozenFiles.map(normalizeRelPath));
  if (epic) {
    try {
      const queueInfo = resolveEpicQueuePath(projectDir, epic, manifest);
      const parsed = parseTaskQueue(readNormalized(queueInfo.absPath));
      const fileMap = buildTaskFileMap(parsed);
      for (const entry of Object.values(fileMap)) {
        for (const tf of entry.testFiles) {
          knownTestFiles.add(normalizeRelPath(tf));
        }
      }
    } catch {
      // Fall back to configured layer dirs and test naming conventions if queue is absent.
    }
  }

  const layerDirs = [];
  for (const layer of cfg.activeLayers) {
    const dir = cfg.effectiveLayers[layer] && cfg.effectiveLayers[layer].get(`${layer}_DIR`);
    if (dir && dir !== "." && dir !== "./...") {
      layerDirs.push(dir);
    }
  }

  const statusRes = runGit(projectDir, ["status", "--porcelain"]);
  if (!statusRes.ok) {
    return {
      gate: "frozen_tests",
      passed: false,
      violations: [
        {
          code: "GIT_UNAVAILABLE",
          reason: `git status failed: ${statusRes.stderr.trim()}`
        }
      ]
    };
  }

  const changedFiles = [];
  for (const rawLine of statusRes.stdout.split("\n")) {
    if (!rawLine.trim()) {
      continue;
    }
    const xy = rawLine.slice(0, 2);
    let pathPart = rawLine.slice(3).trim();
    if (pathPart.includes(" -> ")) {
      pathPart = pathPart.split(" -> ")[1].trim();
    }
    changedFiles.push({ status: xy.trim(), file: normalizeRelPath(pathPart) });
  }

  const violations = [];
  for (const item of changedFiles) {
    if (item.file.startsWith(".agents/stg/")) {
      continue;
    }
    if (isTestFilePath(item.file, knownTestFiles, layerDirs)) {
      violations.push({
        code: "FROZEN_TEST_MODIFIED",
        file: item.file,
        gitStatus: item.status,
        reason: `Test file '${item.file}' was altered (${item.status}) while tests are frozen.`
      });
    }
  }

  return {
    gate: "frozen_tests",
    checkedChangedFiles: changedFiles.length,
    passed: violations.length === 0,
    violations
  };
}

// Detects trailing inline comments on added diff lines outside string literals or URLs.
function hasTrailingInlineComment(codeLine, ext) {
  const trimmed = codeLine.trim();
  if (!trimmed) {
    return false;
  }
  const slashLangs = new Set([
    ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".go", ".java", ".kt", ".rs", ".c", ".cpp", ".cs", ".php"
  ]);
  const hashLangs = new Set([".py", ".sh", ".rb", ".yml", ".yaml"]);

  if (slashLangs.has(ext)) {
    if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
      return false;
    }
    let inQuote = null;
    for (let i = 0; i < codeLine.length - 1; i += 1) {
      const ch = codeLine[i];
      const next = codeLine[i + 1];
      if (inQuote) {
        if (ch === "\\" && i + 1 < codeLine.length) {
          i += 1;
          continue;
        }
        if (ch === inQuote) {
          inQuote = null;
        }
        continue;
      }
      if (ch === "\"" || ch === "'" || ch === "`") {
        inQuote = ch;
        continue;
      }
      if (ch === "/" && next === "/") {
        const before = codeLine.slice(0, i).trim();
        if (before && !before.endsWith(":")) {
          return true;
        }
      }
    }
  }

  if (hashLangs.has(ext)) {
    if (trimmed.startsWith("#")) {
      return false;
    }
    let inQuote = null;
    for (let i = 0; i < codeLine.length; i += 1) {
      const ch = codeLine[i];
      if (inQuote) {
        if (ch === "\\" && i + 1 < codeLine.length) {
          i += 1;
          continue;
        }
        if (ch === inQuote) {
          inQuote = null;
        }
        continue;
      }
      if (ch === "\"" || ch === "'") {
        inQuote = ch;
        continue;
      }
      if (ch === "#" && i > 0 && /\s/.test(codeLine[i - 1])) {
        return true;
      }
    }
  }

  return false;
}

// Checks added lines in git diff for violations of STG's standalone-line Comment Policy.
export function checkCommentPolicyGate(projectDir, options) {
  const { files = [] } = options || {};
  const diffArgs = ["diff", "-U0", "--no-color"];
  if (Array.isArray(files) && files.length > 0) {
    diffArgs.push("--", ...files);
  }
  const diffRes = runGit(projectDir, diffArgs);
  if (!diffRes.ok) {
    return {
      gate: "comment_policy",
      passed: false,
      violations: [
        {
          code: "GIT_UNAVAILABLE",
          reason: `git diff failed: ${diffRes.stderr.trim()}`
        }
      ]
    };
  }

  const violations = [];
  let currentFile = "";
  let currentLine = 0;

  for (const line of diffRes.stdout.split("\n")) {
    if (line.startsWith("+++ b/")) {
      currentFile = line.slice(6).trim();
      continue;
    }
    const hunkMatch = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunkMatch) {
      currentLine = Number(hunkMatch[1]);
      continue;
    }
    if (line.startsWith("+") && !line.startsWith("+++")) {
      const content = line.slice(1);
      const extMatch = currentFile.match(/(\.[^./]+)$/);
      const ext = extMatch ? extMatch[1].toLowerCase() : "";
      if (hasTrailingInlineComment(content, ext)) {
        violations.push({
          code: "INLINE_COMMENT",
          file: currentFile,
          line: currentLine,
          excerpt: content.trim().slice(0, 140),
          reason: "Trailing inline comment detected; move comment onto its own standalone line."
        });
      }
      currentLine += 1;
    }
  }

  return {
    gate: "comment_policy",
    passed: violations.length === 0,
    violations
  };
}

// Dispatches a named deterministic gate check.
export function checkGate(projectDir, options) {
  const { gate } = options || {};
  if (gate === "active_layers_red") {
    return checkActiveLayersRedGate(projectDir, options);
  }
  if (gate === "frozen_tests") {
    return checkFrozenTestsGate(projectDir, options);
  }
  if (gate === "comment_policy") {
    return checkCommentPolicyGate(projectDir, options);
  }
  throw new Error(
    `Unknown gate '${gate}'. Expected active_layers_red, frozen_tests, or comment_policy.`
  );
}
