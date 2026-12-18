// Deterministic parser, isolated task extractor, and atomic row updater
// for .agents/stg/<slug>/task_queue.md files.
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertSafeTargetProject,
  loadCoreManifest,
  loadEffectiveConfig,
  mapToObject,
  readNormalized,
  resolveInsideProject,
  writeAtomic
} from "./config.mjs";

// Lists all epic slugs under .agents/stg/ that contain a task_queue.md file.
export function listEpics(projectDir, providedManifest) {
  const manifest = providedManifest || loadCoreManifest();
  const stgDir = resolve(projectDir, manifest.stateDir);
  if (!existsSync(stgDir)) {
    return [];
  }
  const reservedDirs = new Set(["layers", "modes", "reports"]);
  const entries = readdirSync(stgDir, { withFileTypes: true });
  const epics = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || reservedDirs.has(entry.name) || entry.name.startsWith(".")) {
      continue;
    }
    const queueAbs = resolve(stgDir, entry.name, "task_queue.md");
    if (existsSync(queueAbs)) {
      epics.push({
        slug: entry.name,
        path: `${manifest.stateDir}/${entry.name}/task_queue.md`
      });
    }
  }
  return epics.sort((a, b) => a.slug.localeCompare(b.slug));
}

// Resolves a single epic's task_queue.md path or returns a structured disambiguation error.
export function resolveEpicQueuePath(projectDir, epicSlug, providedManifest) {
  const manifest = providedManifest || loadCoreManifest();
  if (epicSlug) {
    const cleanSlug = String(epicSlug).trim();
    const rel = `${manifest.stateDir}/${cleanSlug}/task_queue.md`;
    const abs = resolveInsideProject(projectDir, rel);
    if (!existsSync(abs)) {
      throw new Error(`Epic task queue not found: ${rel}`);
    }
    return { slug: cleanSlug, relPath: rel, absPath: abs };
  }

  const epics = listEpics(projectDir, manifest);
  if (epics.length === 0) {
    throw new Error(`No epic task_queue.md found under ${manifest.stateDir}/.`);
  }
  if (epics.length > 1) {
    const slugs = epics.map((e) => e.slug).join(", ");
    throw new Error(`Multiple epics found (${slugs}). Pass epic slug explicitly.`);
  }
  return {
    slug: epics[0].slug,
    relPath: epics[0].path,
    absPath: resolve(projectDir, epics[0].path)
  };
}

// Splits a Markdown table row into trimmed cell strings.
function parseMarkdownRow(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) {
    return null;
  }
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  return stripped.split("|").map((cell) => cell.trim());
}

// Detects a Markdown table separator row (e.g. | :--- | :--- |).
function isSeparatorRow(cells) {
  return Array.isArray(cells) && cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

// Normalizes column names to canonical keys (L1, L2, L3, Impl Status, etc.).
export function canonicalColumnKey(header) {
  const clean = String(header || "").trim().toLowerCase();
  if (clean === "task id" || clean === "id") {
    return "taskId";
  }
  if (clean === "l1" || clean.startsWith("l1 ")) {
    return "L1";
  }
  if (clean === "l2" || clean.startsWith("l2 ")) {
    return "L2";
  }
  if (clean === "l3" || clean.startsWith("l3 ")) {
    return "L3";
  }
  if (clean === "impl status" || clean === "implementation status") {
    return "Impl Status";
  }
  return header.trim();
}

// Parses a task_queue.md file into metadata, table rows, and Section 3 task blocks.
export function parseTaskQueue(queueText) {
  const normalized = String(queueText || "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  const metadata = {};
  for (const line of lines) {
    const metaMatch = line.match(/^\s*-\s+\*\*([^*]+):\*\*\s+`?([^`]+?)`?\s*$/);
    if (metaMatch) {
      metadata[metaMatch[1].trim()] = metaMatch[2].trim();
    }
  }

  let tableHeaderIdx = -1;
  let headers = [];
  let canonicalHeaders = [];
  const tasks = [];

  for (let i = 0; i < lines.length; i += 1) {
    const cells = parseMarkdownRow(lines[i]);
    if (!cells) {
      continue;
    }
    if (tableHeaderIdx < 0 && cells[0].toLowerCase() === "task id") {
      const sepCells = i + 1 < lines.length ? parseMarkdownRow(lines[i + 1]) : null;
      if (isSeparatorRow(sepCells)) {
        tableHeaderIdx = i;
        headers = cells;
        canonicalHeaders = cells.map(canonicalColumnKey);
        i += 1;
        continue;
      }
    } else if (tableHeaderIdx >= 0) {
      if (cells.length === 0 || !/^T-\d+$/i.test(cells[0])) {
        if (!lines[i].trim().startsWith("|")) {
          break;
        }
        continue;
      }
      const rowObj = { lineIndex: i, taskId: cells[0].toUpperCase(), columns: {} };
      for (let c = 0; c < canonicalHeaders.length; c += 1) {
        rowObj.columns[canonicalHeaders[c]] = cells[c] !== undefined ? cells[c] : "";
      }
      tasks.push(rowObj);
    }
  }

  const blocks = {};
  const taskHeadingRe = /^###\s+(T-\d+)\b(.*)$/i;
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(taskHeadingRe);
    if (!match) {
      continue;
    }
    const taskId = match[1].toUpperCase();
    let endIdx = lines.length;
    for (let j = i + 1; j < lines.length; j += 1) {
      if (/^##\s+/.test(lines[j]) || taskHeadingRe.test(lines[j])) {
        endIdx = j;
        break;
      }
    }
    const blockLines = lines.slice(i, endIdx);
    const blockText = blockLines.join("\n");

    const summaryMatch = blockText.match(/-\s+\*\*Summary:\*\*\s*(.+)/);
    const stagedMatch = blockText.match(/-\s+\*\*Staged Test Files:\*\*\s*(.+)/);
    const touchedMatch = blockText.match(/-\s+\*\*Touched Production Files:\*\*\s*(.+)/);

    const testPromptMatch = blockText.match(
      /####\s+Test Author Prompt[^\n]*\n+```[^\n]*\n([\s\S]*?)```/
    );
    const implPromptMatch = blockText.match(
      /####\s+Implementer Prompt[^\n]*\n+```[^\n]*\n([\s\S]*?)```/
    );

    blocks[taskId] = {
      taskId,
      heading: lines[i].trim(),
      startLine: i,
      endLine: endIdx,
      summary: summaryMatch ? summaryMatch[1].replace(/^`|`$/g, "").trim() : "",
      stagedTestFilesRaw: stagedMatch ? stagedMatch[1].replace(/^`|`$/g, "").trim() : "",
      touchedProductionFilesRaw: touchedMatch ? touchedMatch[1].replace(/^`|`$/g, "").trim() : "",
      testAuthorPrompt: testPromptMatch ? testPromptMatch[1].trim() : "",
      implementerPrompt: implPromptMatch ? implPromptMatch[1].trim() : ""
    };
  }

  return {
    metadata,
    headers,
    canonicalHeaders,
    tableHeaderIdx,
    tasks,
    blocks
  };
}

// Parses comma or whitespace-separated file paths recorded in a task block.
export function parseRecordedFileList(raw) {
  const cleaned = String(raw || "").trim();
  if (!cleaned || /^<.*>$/.test(cleaned) || cleaned.toLowerCase() === "none") {
    return [];
  }
  return cleaned
    .split(/[,\n]/)
    .map((item) => item.replace(/`/g, "").trim())
    .filter((item) => Boolean(item) && !/^<.*>$/.test(item));
}

// Builds a taskId -> { testFiles, productionFiles } lookup map from a parsed queue.
export function buildTaskFileMap(parsedQueue) {
  const out = {};
  for (const [taskId, block] of Object.entries(parsedQueue.blocks || {})) {
    out[taskId] = {
      testFiles: parseRecordedFileList(block.stagedTestFilesRaw),
      productionFiles: parseRecordedFileList(block.touchedProductionFilesRaw)
    };
  }
  return out;
}

// Extracts only active layer sections from .agents/stg/test-rules.md.
export function extractTestRulesSection(rulesText, activeLayers) {
  if (!rulesText) {
    return "";
  }
  const activeSet = new Set((activeLayers || []).map((l) => String(l).toUpperCase()));
  const sections = String(rulesText).replace(/\r\n/g, "\n").split(/(?=^##\s+)/m);
  const kept = [];
  for (const section of sections) {
    const headingLine = section.split("\n")[0] || "";
    if (!headingLine.startsWith("## ")) {
      continue;
    }
    const upper = headingLine.toUpperCase();
    const matchesL1 = activeSet.has("L1") && upper.includes("L1");
    const matchesL2 = activeSet.has("L2") && upper.includes("L2");
    const matchesL3 = activeSet.has("L3") && upper.includes("L3");
    if (matchesL1 || matchesL2 || matchesL3) {
      kept.push(section.trim());
    }
  }
  return kept.join("\n\n");
}

// Returns the next pending task for Phase 2 (test) or Phase 3 (implement).
export function getNextPendingTask(projectDir, options) {
  const { epic, phase = "test", manifest: providedManifest } = options || {};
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

  for (const task of parsed.tasks) {
    if (phase === "test") {
      const needsTest = activeLayers.some((layer) => {
        const status = (task.columns[layer] || "pending").toLowerCase();
        return status !== "red" && status !== "staged" && status !== "green";
      });
      if (needsTest) {
        return {
          epic: queueInfo.slug,
          queuePath: queueInfo.relPath,
          taskId: task.taskId,
          columns: task.columns,
          remainingCount: parsed.tasks.filter((t) =>
            activeLayers.some((l) => {
              const st = (t.columns[l] || "pending").toLowerCase();
              return st !== "red" && st !== "staged" && st !== "green";
            })
          ).length
        };
      }
    } else {
      const implStatus = (task.columns["Impl Status"] || "pending").toLowerCase();
      if (implStatus !== "green" && implStatus !== "implemented") {
        return {
          epic: queueInfo.slug,
          queuePath: queueInfo.relPath,
          taskId: task.taskId,
          columns: task.columns,
          remainingCount: parsed.tasks.filter((t) => {
            const st = (t.columns["Impl Status"] || "pending").toLowerCase();
            return st !== "green" && st !== "implemented";
          }).length
        };
      }
    }
  }

  return {
    epic: queueInfo.slug,
    queuePath: queueInfo.relPath,
    taskId: null,
    remainingCount: 0
  };
}

// Extracts an isolated, zero-leakage worker payload for a single task T-[N].
export function extractTaskPayload(projectDir, options) {
  const { epic, taskId, role = "test-author", manifest: providedManifest } = options || {};
  if (!taskId) {
    throw new Error("taskId is required for extract_task.");
  }
  const manifest = providedManifest || loadCoreManifest();
  const cfg = loadEffectiveConfig(projectDir, manifest);
  const queueInfo = resolveEpicQueuePath(projectDir, epic, manifest);
  const parsed = parseTaskQueue(readNormalized(queueInfo.absPath));

  const targetId = String(taskId).trim().toUpperCase();
  const row = parsed.tasks.find((t) => t.taskId === targetId);
  const block = parsed.blocks[targetId];
  if (!row || !block) {
    throw new Error(`Task ${targetId} not found in ${queueInfo.relPath}.`);
  }

  const activeLayers = parsed.metadata["Active Test Layers"]
    ? parsed.metadata["Active Test Layers"]
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    : cfg.activeLayers;

  const globalTiming = cfg.effectiveStack.get("STG_VERIFY_TIMING") || "end-of-phase";
  const effectiveLayers = {};
  for (const layer of activeLayers) {
    const eff = cfg.effectiveLayers[layer];
    if (!eff) {
      continue;
    }
    const rawTiming = eff.get(`${layer}_VERIFY_TIMING`) || "inherit";
    const resolvedTiming =
      rawTiming === "per-task" || rawTiming === "end-of-phase" ? rawTiming : globalTiming;
    effectiveLayers[layer] = {
      ...mapToObject(eff),
      EFFECTIVE_VERIFY_TIMING: resolvedTiming
    };
  }

  const testRulesPath = resolve(projectDir, manifest.testRulesPath);
  const testRulesExcerpt = existsSync(testRulesPath)
    ? extractTestRulesSection(readNormalized(testRulesPath), activeLayers)
    : "";

  const lockedOutTasks = parsed.tasks
    .map((t) => t.taskId)
    .filter((id) => id !== targetId);

  return {
    epic: queueInfo.slug,
    queuePath: queueInfo.relPath,
    activeTask: targetId,
    lockedOutTasks,
    role,
    summary: block.summary,
    status: row.columns,
    stagedTestFiles: parseRecordedFileList(block.stagedTestFilesRaw),
    touchedProductionFiles: parseRecordedFileList(block.touchedProductionFilesRaw),
    prompt: role === "implementer" ? block.implementerPrompt : block.testAuthorPrompt,
    activeLayers,
    sharedCommands: {
      BUILD_CHECK_CMD: cfg.effectiveStack.get("BUILD_CHECK_CMD") || "",
      LINT_CMD: cfg.effectiveStack.get("LINT_CMD") || "",
      FORMAT_CMD: cfg.effectiveStack.get("FORMAT_CMD") || "",
      REGRESSION_TEST_CMD: cfg.effectiveStack.get("REGRESSION_TEST_CMD") || ""
    },
    effectiveLayers,
    testRulesExcerpt
  };
}

// Atomically updates one task row and optional staged/touched file lists in task_queue.md.
export function updateTaskRow(projectDir, options) {
  assertSafeTargetProject(projectDir);
  const {
    epic,
    taskId,
    updates = {},
    stagedTestFiles,
    touchedProductionFiles,
    manifest: providedManifest
  } = options || {};
  if (!taskId) {
    throw new Error("taskId is required for update_status.");
  }

  const manifest = providedManifest || loadCoreManifest();
  const queueInfo = resolveEpicQueuePath(projectDir, epic, manifest);
  const original = readNormalized(queueInfo.absPath);
  const parsed = parseTaskQueue(original);
  const targetId = String(taskId).trim().toUpperCase();
  const row = parsed.tasks.find((t) => t.taskId === targetId);
  if (!row) {
    throw new Error(`Task ${targetId} not found in ${queueInfo.relPath}.`);
  }

  const lines = original.split("\n");
  const normalizedUpdates = {};
  for (const [k, v] of Object.entries(updates || {})) {
    normalizedUpdates[canonicalColumnKey(k)] = String(v);
  }

  const nextCells = parsed.canonicalHeaders.map((colKey) => {
    if (Object.prototype.hasOwnProperty.call(normalizedUpdates, colKey)) {
      return normalizedUpdates[colKey];
    }
    return row.columns[colKey] !== undefined ? row.columns[colKey] : "";
  });
  lines[row.lineIndex] = `| ${nextCells.join(" | ")} |`;

  const block = parsed.blocks[targetId];
  if (block) {
    const updateMetadataBullet = (label, files) => {
      if (!Array.isArray(files)) {
        return;
      }
      const formatted = files.length > 0 ? files.map((f) => `\`${f}\``).join(", ") : "`none`";
      const bulletLine = `- **${label}:** ${formatted}`;
      const re = new RegExp(`^\\s*-\\s+\\*\\*${label}:\\*\\*`);
      for (let i = block.startLine; i < block.endLine; i += 1) {
        if (re.test(lines[i])) {
          lines[i] = bulletLine;
          return;
        }
      }
      // Insert after Summary bullet if the target metadata line was missing.
      for (let i = block.startLine; i < block.endLine; i += 1) {
        if (/^\s*-\s+\*\*Summary:\*\*/.test(lines[i])) {
          lines.splice(i + 1, 0, bulletLine);
          block.endLine += 1;
          return;
        }
      }
    };

    updateMetadataBullet("Staged Test Files", stagedTestFiles);
    updateMetadataBullet("Touched Production Files", touchedProductionFiles);
  }

  writeAtomic(queueInfo.absPath, lines.join("\n"));

  const updatedRow = {};
  for (let i = 0; i < parsed.canonicalHeaders.length; i += 1) {
    updatedRow[parsed.canonicalHeaders[i]] = nextCells[i];
  }

  return {
    epic: queueInfo.slug,
    queuePath: queueInfo.relPath,
    taskId: targetId,
    columns: updatedRow
  };
}
