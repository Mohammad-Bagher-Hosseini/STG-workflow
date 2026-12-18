// Deterministic layer verification runner with try/finally lifecycle cleanup,
// secret redaction for L3_EXTERNAL_ENV_FILE, log filtering, and failure-to-task mapping.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import {
  loadCoreManifest,
  loadEffectiveConfig,
  parseEnvMap,
  readNormalized,
  resolveInsideProject
} from "./config.mjs";
import { buildTaskFileMap, parseTaskQueue, resolveEpicQueuePath } from "./queue.mjs";

const MAX_EXCERPT_CHARS = 2400;
const MAX_EXCERPT_LINES = 60;

// Loads key-value secrets from L3_EXTERNAL_ENV_FILE for child env injection and redaction.
export function loadExternalSecrets(projectDir, envFileRel) {
  if (!envFileRel) {
    return { env: {}, secretValues: [] };
  }
  const absPath = resolveInsideProject(projectDir, envFileRel);
  if (!existsSync(absPath)) {
    return { env: {}, secretValues: [], missingFile: envFileRel };
  }
  const parsed = parseEnvMap(readNormalized(absPath));
  const env = {};
  const secretValues = [];
  for (const [k, v] of parsed.entries()) {
    env[k] = v;
    if (v && v.length >= 4) {
      secretValues.push(v);
    }
  }
  secretValues.sort((a, b) => b.length - a.length);
  return { env, secretValues };
}

// Replaces any secret values inside text with [REDACTED] before returning to LLM context.
export function redactSecrets(text, secretValues) {
  let out = String(text || "");
  if (!Array.isArray(secretValues) || secretValues.length === 0) {
    return out;
  }
  for (const secret of secretValues) {
    if (!secret) {
      continue;
    }
    out = out.split(secret).join("[REDACTED]");
  }
  return out;
}

// Runs a shell command inside projectDir with timeout and optional extra env vars.
function execShellCommand(command, projectDir, extraEnv, timeoutMs) {
  const res = spawnSync(command, {
    cwd: projectDir,
    shell: true,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    env: {
      ...process.env,
      ...(extraEnv || {})
    }
  });
  const timedOut = Boolean(res.error && res.error.code === "ETIMEDOUT");
  const combined = [String(res.stdout || ""), String(res.stderr || "")]
    .filter(Boolean)
    .join("\n");
  return {
    ok: !timedOut && res.status === 0,
    exitCode: typeof res.status === "number" ? res.status : timedOut ? 124 : 1,
    timedOut,
    output: combined,
    errorMessage: res.error ? res.error.message : null
  };
}

// Extracts only failure-relevant lines so noisy passing test output stays out of LLM context.
export function extractFailureExcerpt(rawOutput, secretValues) {
  const safe = redactSecrets(rawOutput, secretValues);
  const lines = safe.replace(/\r\n/g, "\n").split("\n");
  const signalRe = /(FAIL|ERROR|AssertionError|Expected|Received|panic:|not ok|✖|✗|Traceback|SyntaxError|TypeError|cannot find|undefined:|status code|timeout|ECONNREFUSED|ENOTFOUND|50[0234]|429)/i;

  const picked = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (signalRe.test(lines[i])) {
      const start = Math.max(0, i - 1);
      const end = Math.min(lines.length - 1, i + 2);
      for (let j = start; j <= end; j += 1) {
        if (lines[j].trim()) {
          picked.push(lines[j]);
        }
      }
    }
    if (picked.length >= MAX_EXCERPT_LINES) {
      break;
    }
  }

  const deduped = [];
  for (const line of picked) {
    if (deduped.length === 0 || deduped[deduped.length - 1] !== line) {
      deduped.push(line);
    }
  }

  let body =
    deduped.length > 0
      ? deduped.join("\n")
      : lines
          .filter((l) => l.trim())
          .slice(-30)
          .join("\n");

  if (body.length > MAX_EXCERPT_CHARS) {
    body = body.slice(0, MAX_EXCERPT_CHARS) + "\n... [truncated]";
  }
  return body;
}

// Classifies test output into pass, behavioral_red, compile_error, infra_error, timeout, or unexpected_pass.
export function classifyOutput(rawOutput, exitCode, timedOut, options) {
  const { phase = "green", externalDeps = "mocked" } = options || {};
  const text = String(rawOutput || "");

  if (timedOut) {
    return "timeout";
  }

  if (exitCode === 0) {
    return phase === "red" ? "unexpected_pass" : "pass";
  }

  const compileRe =
    /(SyntaxError|Cannot find module|Cannot find name|TS\d{4}:|build failed|compilation failed|undefined:\s+\w+|syntax error|ImportError|ModuleNotFoundError|cannot compile|error\[E\d{4}\])/i;
  if (compileRe.test(text)) {
    return "compile_error";
  }

  const infraRe =
    /(ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|socket hang up|HTTP\s*50[0234]|status\s*50[0234]|status\s*429|rate limit|connection refused|dns lookup failed)/i;
  if ((externalDeps === "live" || externalDeps === "mixed") && infraRe.test(text)) {
    return "infra_error";
  }

  return phase === "red" ? "behavioral_red" : "test_failure";
}

// Maps failing lines back to responsible tasks T-[N] using recorded staged/touched files.
export function mapFailuresToTasks(rawOutput, taskFileMap, secretValues) {
  const safe = redactSecrets(rawOutput, secretValues);
  const lines = safe.replace(/\r\n/g, "\n").split("\n");
  const mapped = [];

  for (const [taskId, entry] of Object.entries(taskFileMap || {})) {
    const files = [...(entry.testFiles || []), ...(entry.productionFiles || [])].filter(Boolean);
    if (files.length === 0) {
      continue;
    }
    const matchedLines = [];
    for (const line of lines) {
      for (const file of files) {
        const baseName = file.split("/").pop();
        if (line.includes(file) || (baseName && baseName.length > 4 && line.includes(baseName))) {
          matchedLines.push(line.trim());
          break;
        }
      }
      if (matchedLines.length >= 12) {
        break;
      }
    }
    if (matchedLines.length > 0) {
      mapped.push({
        taskId,
        matchedFiles: files,
        excerpt: matchedLines.join("\n").slice(0, 1200)
      });
    }
  }

  return mapped;
}

// Reads the newest report file inside L*_REPORT_DIR when report mode is "file".
function readLatestReportFile(projectDir, reportDirRel) {
  if (!reportDirRel) {
    return "";
  }
  const absDir = resolveInsideProject(projectDir, reportDirRel);
  if (!existsSync(absDir)) {
    return "";
  }
  const files = readdirSync(absDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const full = resolve(absDir, entry.name);
      return { full, mtimeMs: statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (files.length === 0) {
    return "";
  }
  return readNormalized(files[0].full);
}

// Parses pasted terminal output for terminal-manual layers.
export function parseManualReport(rawOutput, options) {
  const {
    phase = "green",
    exitCode = 1,
    externalDeps = "mocked",
    taskFileMap = {},
    secretValues = []
  } = options || {};
  const classification = classifyOutput(rawOutput, exitCode, false, { phase, externalDeps });
  const excerpt = extractFailureExcerpt(rawOutput, secretValues);
  const mappedTasks = mapFailuresToTasks(rawOutput, taskFileMap, secretValues);
  const passed =
    phase === "red" ? classification === "behavioral_red" : classification === "pass";
  return {
    passed,
    classification,
    excerpt,
    mappedTasks
  };
}

// Runs build/lint/test verification across selected active layers with guaranteed ENV_DOWN cleanup.
export function runLayerVerification(projectDir, options) {
  const {
    epic,
    phase = "green",
    layers: requestedLayers,
    timingFilter = "all",
    includeShared = true,
    taskFileMap: providedTaskFileMap,
    timeoutMs: providedTimeout,
    manifest: providedManifest
  } = options || {};

  const manifest = providedManifest || loadCoreManifest();
  const cfg = loadEffectiveConfig(projectDir, manifest);
  const timeoutMs = Number(
    providedTimeout || cfg.effectiveStack.get("STG_CMD_TIMEOUT_MS") || 120000
  );

  let taskFileMap = providedTaskFileMap || {};
  if (epic && Object.keys(taskFileMap).length === 0) {
    try {
      const queueInfo = resolveEpicQueuePath(projectDir, epic, manifest);
      const parsed = parseTaskQueue(readNormalized(queueInfo.absPath));
      taskFileMap = buildTaskFileMap(parsed);
    } catch {
      taskFileMap = {};
    }
  }

  const sharedResults = [];
  if (includeShared) {
    const sharedSteps =
      phase === "red"
        ? [["BUILD_CHECK_CMD", cfg.effectiveStack.get("BUILD_CHECK_CMD") || ""]]
        : [
            ["FORMAT_CMD", cfg.effectiveStack.get("FORMAT_CMD") || ""],
            ["BUILD_CHECK_CMD", cfg.effectiveStack.get("BUILD_CHECK_CMD") || ""],
            ["LINT_CMD", cfg.effectiveStack.get("LINT_CMD") || ""]
          ];
    for (const [name, cmd] of sharedSteps) {
      if (!cmd) {
        continue;
      }
      const res = execShellCommand(cmd, projectDir, {}, timeoutMs);
      sharedResults.push({
        step: name,
        ok: res.ok,
        exitCode: res.exitCode,
        timedOut: res.timedOut,
        excerpt: res.ok ? "" : extractFailureExcerpt(res.output, [])
      });
      if (!res.ok) {
        return {
          phase,
          allPassed: false,
          blockedBySharedStep: name,
          sharedResults,
          manualRequired: [],
          results: []
        };
      }
    }
  }

  const globalTiming = cfg.effectiveStack.get("STG_VERIFY_TIMING") || "end-of-phase";
  const targetLayers = Array.isArray(requestedLayers) && requestedLayers.length > 0
    ? requestedLayers.map((l) => String(l).toUpperCase())
    : cfg.activeLayers;

  const manualRequired = [];
  const results = [];

  for (const layer of targetLayers) {
    const eff = cfg.effectiveLayers[layer];
    if (!eff) {
      continue;
    }

    const rawTiming = eff.get(`${layer}_VERIFY_TIMING`) || "inherit";
    const effectiveTiming =
      rawTiming === "per-task" || rawTiming === "end-of-phase" ? rawTiming : globalTiming;
    if (timingFilter !== "all" && effectiveTiming !== timingFilter) {
      continue;
    }

    const reportMode = eff.get(`${layer}_REPORT_MODE`) || "terminal-auto";
    const lifecycle = eff.get(`${layer}_ENV_LIFECYCLE`) || "per-run";
    const execPrefix = eff.get(`${layer}_EXEC_PREFIX`) || "";
    const rawCmd = eff.get(`${layer}_CMD`) || "";
    const fullCmd = execPrefix ? `${execPrefix} ${rawCmd}`.trim() : rawCmd.trim();
    const envUp = eff.get(`${layer}_ENV_UP_CMD`) || "";
    const healthcheck = eff.get(`${layer}_HEALTHCHECK_CMD`) || "";
    const prepare = eff.get(`${layer}_PREPARE_CMD`) || "";
    const envDown = eff.get(`${layer}_ENV_DOWN_CMD`) || "";
    const externalDeps = layer === "L3" ? eff.get("L3_EXTERNAL_DEPS") || "mocked" : "mocked";
    const externalEnvFile = layer === "L3" ? eff.get("L3_EXTERNAL_ENV_FILE") || "" : "";

    if (!fullCmd) {
      results.push({
        layer,
        passed: false,
        classification: "missing_command",
        excerpt: `${layer}_CMD is blank.`
      });
      continue;
    }

    if (reportMode === "terminal-manual") {
      const commands = [];
      if (lifecycle !== "manual" && envUp) {
        commands.push(envUp);
      }
      if (lifecycle !== "manual" && healthcheck) {
        commands.push(healthcheck);
      }
      if (lifecycle !== "manual" && prepare) {
        commands.push(prepare);
      }
      commands.push(fullCmd);
      if (lifecycle !== "manual" && envDown) {
        commands.push(envDown);
      }
      manualRequired.push({ layer, reportMode, commands });
      continue;
    }

    const secrets = loadExternalSecrets(projectDir, externalEnvFile);
    let envStarted = false;
    let envDownOk = true;
    let envDownError = "";
    let lifecycleError = null;
    let testRes = null;

    try {
      if (lifecycle !== "manual" && envUp) {
        const upRes = execShellCommand(envUp, projectDir, secrets.env, timeoutMs);
        if (!upRes.ok) {
          lifecycleError = {
            step: `${layer}_ENV_UP_CMD`,
            excerpt: extractFailureExcerpt(upRes.output, secrets.secretValues)
          };
        } else {
          envStarted = true;
        }
      }

      if (!lifecycleError && lifecycle !== "manual" && healthcheck) {
        const hcRes = execShellCommand(healthcheck, projectDir, secrets.env, timeoutMs);
        if (!hcRes.ok) {
          lifecycleError = {
            step: `${layer}_HEALTHCHECK_CMD`,
            excerpt: extractFailureExcerpt(hcRes.output, secrets.secretValues)
          };
        }
      }

      if (!lifecycleError && lifecycle !== "manual" && prepare) {
        const prepRes = execShellCommand(prepare, projectDir, secrets.env, timeoutMs);
        if (!prepRes.ok) {
          lifecycleError = {
            step: `${layer}_PREPARE_CMD`,
            excerpt: extractFailureExcerpt(prepRes.output, secrets.secretValues)
          };
        }
      }

      if (!lifecycleError) {
        testRes = execShellCommand(fullCmd, projectDir, secrets.env, timeoutMs);
      }
    } finally {
      if (lifecycle !== "manual" && envDown && (envStarted || !envUp)) {
        const downRes = execShellCommand(envDown, projectDir, secrets.env, timeoutMs);
        if (!downRes.ok) {
          envDownOk = false;
          envDownError = extractFailureExcerpt(downRes.output, secrets.secretValues);
        }
      }
    }

    if (lifecycleError) {
      results.push({
        layer,
        passed: false,
        classification: "infra_error",
        failedStep: lifecycleError.step,
        envDownOk,
        envDownError,
        excerpt: lifecycleError.excerpt,
        mappedTasks: []
      });
      continue;
    }

    let analysisOutput = testRes.output;
    if (reportMode === "file") {
      const reportDir = eff.get(`${layer}_REPORT_DIR`) || `.agents/stg/reports/${layer.toLowerCase()}`;
      const fileContent = readLatestReportFile(projectDir, reportDir);
      if (fileContent) {
        analysisOutput = `${fileContent}\n${testRes.output}`;
      }
    }

    const classification = classifyOutput(analysisOutput, testRes.exitCode, testRes.timedOut, {
      phase,
      externalDeps
    });
    const passed =
      phase === "red" ? classification === "behavioral_red" : classification === "pass";
    const excerpt =
      passed && phase === "green"
        ? ""
        : extractFailureExcerpt(analysisOutput, secrets.secretValues);
    const mappedTasks =
      passed && phase === "green"
        ? []
        : mapFailuresToTasks(analysisOutput, taskFileMap, secrets.secretValues);

    results.push({
      layer,
      passed,
      exitCode: testRes.exitCode,
      timedOut: testRes.timedOut,
      classification,
      envDownOk,
      envDownError,
      excerpt,
      mappedTasks
    });
  }

  const allPassed =
    manualRequired.length === 0 &&
    results.length > 0 &&
    results.every((r) => r.passed);

  return {
    phase,
    allPassed,
    sharedResults,
    manualRequired,
    results
  };
}
