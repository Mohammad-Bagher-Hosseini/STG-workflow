#!/usr/bin/env node
// Spec-Test-Gate (STG) GitHub-first idempotent installer, updater, and project doctor.
// Zero external dependencies — uses only Node.js built-in modules.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = resolve(SCRIPT_DIR, "..");
const CORE_DIR = resolve(PKG_ROOT, "core");
const REPO_SLUG = "Mohammad-Bagher-Hosseini/STG-workflow";
const NPM_PACKAGE_NAME = "dsh-spec-test-gate";
const MARKETPLACE_NAME = "spec-test-gate-marketplace";
const CLAUDE_PLUGIN_KEY = `spec-test-gate@${MARKETPLACE_NAME}`;
const GITIGNORE_START = "# >>> STG-WORKFLOW MANAGED START";
const GITIGNORE_END = "# <<< STG-WORKFLOW MANAGED END";
const OVERRIDE_HEADER = [
  "# Override-only STG config (unspecified keys inherit defaults from active preset and core/manifest.json).",
  "# Tip: Run /stg-config and describe any behavior change in plain language instead of editing keys manually."
].join("\n");
const PRESET_CHECK_KEYS = [
  "STG_TEST_LAYERS",
  "STG_QUADRANTS",
  "STG_TASK_GRANULARITY",
  "STG_VERIFY_TIMING",
  "STG_AUDIT_REQUIRED"
];

// Loads core/manifest.json from the package root.
function loadCoreManifest() {
  const raw = readFileSync(resolve(CORE_DIR, "manifest.json"), "utf8");
  return JSON.parse(raw);
}

// Computes a deterministic SHA-256 hex digest for normalized UTF-8 content.
function sha256(content) {
  const normalized = String(content).replace(/\r\n/g, "\n");
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

// Writes a UTF-8 file atomically using a temporary sibling file and rename.
function writeAtomic(targetPath, content) {
  const normalized = content.endsWith("\n") ? content : content + "\n";
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.stg-tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, normalized, "utf8");
  renameSync(tmpPath, targetPath);
  return normalized;
}

// Reads a UTF-8 file normalized to LF newlines.
function readNormalized(filePath) {
  return readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
}

// Checks whether the given directory is the STG-workflow repository itself.
function isStgWorkflowRepo(dir) {
  const manifestPath = resolve(dir, "core/manifest.json");
  const cliPath = resolve(dir, "bin/stg.mjs");
  if (!existsSync(manifestPath) || !existsSync(cliPath)) {
    return false;
  }
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
    return parsed && parsed.name === "spec-test-gate";
  } catch {
    return false;
  }
}

// Executes a host CLI command and returns status, stdout, and stderr.
function runCommand(cmd, args) {
  const res = spawnSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  return {
    ok: res.status === 0,
    status: res.status,
    stdout: String(res.stdout || ""),
    stderr: String(res.stderr || ""),
    error: res.error || null
  };
}

// Checks whether a CLI binary is available in PATH.
function commandExists(bin) {
  const res = runCommand(bin, ["--version"]);
  if (res.error && res.error.code === "ENOENT") {
    return false;
  }
  return true;
}

// Parses KEY=VALUE lines from an env file, preserving unquoted values cleanly.
function parseEnvMap(text) {
  const map = new Map();
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith("\"") && val.endsWith("\"")) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  return map;
}

// Formats a safe double-quoted env assignment line.
function formatEnvLine(key, value) {
  const escaped = String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
  return `${key}="${escaped}"`;
}

// Resolves effective global settings by layering manifest defaults, active preset or custom profile, and explicit overrides.
function resolveEffectiveStack(stackMap, manifest, projectDir) {
  const effective = new Map();
  const globalDefaults = (manifest.defaults && manifest.defaults.global) || {};
  for (const [key, val] of Object.entries(globalDefaults)) {
    effective.set(key, String(val));
  }

  const modeName = (stackMap.get("STG_MODE") || effective.get("STG_MODE") || "standard").trim();
  effective.set("STG_MODE", modeName);

  const preset = manifest.presets && manifest.presets[modeName];
  if (preset) {
    for (const key of PRESET_CHECK_KEYS) {
      if (preset[key] !== undefined) {
        effective.set(key, String(preset[key]));
      }
    }
  } else if (projectDir && modeName && modeName !== "custom") {
    const customProfilePath = resolve(projectDir, manifest.modesDir, `${modeName}.env`);
    if (existsSync(customProfilePath)) {
      const profileMap = parseEnvMap(readNormalized(customProfilePath));
      for (const [key, val] of profileMap.entries()) {
        if (val !== "") {
          effective.set(key, val);
        }
      }
    }
  }

  for (const [key, val] of stackMap.entries()) {
    if (val !== "") {
      effective.set(key, val);
    }
  }
  return effective;
}

// Resolves effective per-layer settings by merging manifest layer defaults with explicit layer overrides.
function resolveEffectiveLayer(layer, layerMap, manifest) {
  const effective = new Map();
  const layerDefaults =
    (manifest.defaults && manifest.defaults.layers && manifest.defaults.layers[layer]) || {};
  for (const [key, val] of Object.entries(layerDefaults)) {
    effective.set(key, String(val));
  }
  for (const [key, val] of layerMap.entries()) {
    if (val !== "") {
      effective.set(key, val);
    }
  }
  return effective;
}

// Detects drift only for mode keys explicitly set in stack.env (omitted keys inherit cleanly).
function detectPresetDrift(stackMap, manifest) {
  const modeName = (stackMap.get("STG_MODE") || "").trim();
  const preset = manifest.presets && manifest.presets[modeName];
  if (!preset) {
    return [];
  }
  const diffs = [];
  for (const key of PRESET_CHECK_KEYS) {
    if (!stackMap.has(key)) {
      continue;
    }
    const expected = preset[key];
    if (expected === undefined) {
      continue;
    }
    const actual = stackMap.get(key) || "";
    if (actual !== expected) {
      diffs.push({ key, actual, expected });
    }
  }
  return diffs;
}

// Builds a clean minimal override-only stack.env for fresh CLI initialization.
function buildMinimalStackEnv() {
  return [
    OVERRIDE_HEADER,
    "# Reference: docs/configuration.md | Layer configs: .agents/stg/layers/{l1,l2,l3}.env",
    "",
    "STG_MODE=\"standard\""
  ].join("\n") + "\n";
}

// Builds a clean minimal override-only layer env file for fresh CLI initialization.
function buildMinimalLayerEnv(layer, overrides) {
  const upper = layer.toUpperCase();
  const lines = [
    OVERRIDE_HEADER,
    `# Spec-Test-Gate (STG) — ${upper} Configuration | Reference: docs/configuration.md`,
    ""
  ];
  const entries = Object.entries(overrides || {}).filter(([, val]) => Boolean(val));
  const hasCmd = entries.some(([key]) => key === `${upper}_CMD`);
  for (const [key, val] of entries) {
    lines.push(formatEnvLine(key, val));
  }
  if (!hasCmd) {
    lines.push(`${upper}_CMD=""`);
  }
  return lines.join("\n") + "\n";
}

// Migrates an existing env file non-destructively without bloating override-only files.
// Only fills explicitly empty or missing keys when a legacy v2.0 value is being carried over.
function migrateEnvOverridesOnly(existingText, version, legacyOverrides) {
  const overrides = legacyOverrides || {};
  const existingMap = parseEnvMap(existingText);
  let updatedText = String(existingText).replace(/\r\n/g, "\n");
  const addedKeys = [];
  const filledKeys = [];

  const lines = updatedText.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eqIdx).trim();
    const currentVal = existingMap.get(key) || "";
    if (!currentVal && overrides[key]) {
      lines[i] = formatEnvLine(key, overrides[key]);
      existingMap.set(key, overrides[key]);
      filledKeys.push(key);
    }
  }
  updatedText = lines.join("\n");

  const missingLegacyLines = [];
  for (const [key, val] of Object.entries(overrides)) {
    if (!val || existingMap.has(key)) {
      continue;
    }
    missingLegacyLines.push(formatEnvLine(key, val));
    addedKeys.push(key);
  }

  if (missingLegacyLines.length > 0) {
    const trimmedEnd = updatedText.replace(/\n+$/, "");
    const header = `# --- Migrated legacy values by STG v${version} ---`;
    updatedText = `${trimmedEnd}\n\n${header}\n${missingLegacyLines.join("\n")}\n`;
  } else if (!updatedText.endsWith("\n")) {
    updatedText = updatedText + "\n";
  }

  return {
    content: updatedText,
    changed: addedKeys.length > 0 || filledKeys.length > 0,
    addedKeys,
    filledKeys
  };
}

// Upserts the idempotent STG-managed block inside the target project's .gitignore.
function syncGitignore(projectDir, checkOnly) {
  const gitignorePath = resolve(projectDir, ".gitignore");
  const managedBlock = [
    GITIGNORE_START,
    ".agents/stg/reports/",
    GITIGNORE_END
  ].join("\n");

  if (!existsSync(gitignorePath)) {
    if (!checkOnly) {
      writeAtomic(gitignorePath, managedBlock + "\n");
    }
    return { status: "created", path: ".gitignore" };
  }

  const existing = readNormalized(gitignorePath);
  const startIdx = existing.indexOf(GITIGNORE_START);
  const endIdx = existing.indexOf(GITIGNORE_END);

  if (startIdx >= 0 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx);
    const after = existing.slice(endIdx + GITIGNORE_END.length);
    const next = `${before}${managedBlock}${after}`;
    if (next === existing) {
      return { status: "unchanged", path: ".gitignore" };
    }
    if (!checkOnly) {
      writeAtomic(gitignorePath, next);
    }
    return { status: "updated", path: ".gitignore" };
  }

  const trimmed = existing.replace(/\n+$/, "");
  const next = trimmed ? `${trimmed}\n\n${managedBlock}\n` : `${managedBlock}\n`;
  if (!checkOnly) {
    writeAtomic(gitignorePath, next);
  }
  return { status: "updated", path: ".gitignore" };
}

// Synchronizes .agents/stg/ project files idempotently using override-only defaults and legacy carryover.
function syncProjectState(projectDir, options) {
  const { force, checkOnly } = options;
  if (isStgWorkflowRepo(projectDir)) {
    console.error("Refusing to initialize STG project state inside the STG-workflow repository itself.");
    process.exit(1);
  }

  const manifest = loadCoreManifest();
  const stgDir = resolve(projectDir, manifest.stateDir);
  const layersDir = resolve(projectDir, manifest.layersDir);
  const modesDir = resolve(projectDir, manifest.modesDir);
  const reportsDir = resolve(projectDir, manifest.reportsDir);
  const manifestPath = resolve(projectDir, manifest.manifestFile);

  if (!checkOnly) {
    mkdirSync(stgDir, { recursive: true });
    mkdirSync(layersDir, { recursive: true });
    mkdirSync(modesDir, { recursive: true });
    mkdirSync(join(reportsDir, "l1"), { recursive: true });
    mkdirSync(join(reportsDir, "l2"), { recursive: true });
    mkdirSync(join(reportsDir, "l3"), { recursive: true });
  }

  const results = [];

  // Read existing stack.env (including any legacy v2.0 keys) for non-destructive migration.
  const stackPath = resolve(projectDir, manifest.stackEnvPath);
  const stackExisted = existsSync(stackPath);
  const existingStackMap = stackExisted
    ? parseEnvMap(readNormalized(stackPath))
    : new Map();

  // Compute the post-sync stack map so --force derives active layers from the newly written config.
  let targetStackMap = existingStackMap;
  if (!stackExisted || force) {
    const initialStack = buildMinimalStackEnv();
    targetStackMap = parseEnvMap(initialStack);
    if (!checkOnly) {
      writeAtomic(stackPath, initialStack);
    }
    results.push({
      path: manifest.stackEnvPath,
      status: stackExisted ? "overwritten" : "created"
    });
  } else {
    results.push({ path: manifest.stackEnvPath, status: "unchanged" });
  }

  const effectiveStack = resolveEffectiveStack(targetStackMap, manifest, projectDir);
  const activeLayers = (effectiveStack.get("STG_TEST_LAYERS") || "L1,L2")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const legacyLayerOverrides = {
    l1: {
      L1_CMD: existingStackMap.get("L1_UNIT_TEST_CMD") || ""
    },
    l2: {
      L2_CMD: existingStackMap.get("L2_API_TEST_CMD") || "",
      L2_PREPARE_CMD: existingStackMap.get("MIGRATION_CMD") || ""
    },
    l3: {
      L3_CMD: existingStackMap.get("L3_E2E_TEST_CMD") || ""
    }
  };

  for (const layerKey of ["l1", "l2", "l3"]) {
    const layerRel = `${manifest.layersDir}/${layerKey}.env`;
    const absPath = resolve(projectDir, layerRel);
    const layerExisted = existsSync(absPath);
    const overrides = legacyLayerOverrides[layerKey];
    const hasLegacy = Object.values(overrides).some(Boolean);
    const isActive = activeLayers.includes(layerKey);

    if (!layerExisted && !isActive && !hasLegacy && !force) {
      continue;
    }

    if (!layerExisted || force) {
      const initialLayer = buildMinimalLayerEnv(layerKey, overrides);
      if (!checkOnly) {
        writeAtomic(absPath, initialLayer);
      }
      results.push({
        path: layerRel,
        status: layerExisted ? "overwritten" : "created"
      });
    } else {
      const existing = readNormalized(absPath);
      const migrated = migrateEnvOverridesOnly(existing, manifest.version, overrides);
      if (migrated.changed) {
        if (!checkOnly) {
          writeAtomic(absPath, migrated.content);
        }
        results.push({
          path: layerRel,
          status: "migrated",
          detail: [
            migrated.addedKeys.length ? `added: ${migrated.addedKeys.join(", ")}` : "",
            migrated.filledKeys.length ? `copied legacy: ${migrated.filledKeys.join(", ")}` : ""
          ]
            .filter(Boolean)
            .join("; ")
        });
      } else {
        results.push({ path: layerRel, status: "unchanged" });
      }
    }
  }

  // Sync test-rules.md only if missing or forced (user-owned qualitative rules).
  const testRulesAbs = resolve(projectDir, manifest.testRulesPath);
  const testRulesExisted = existsSync(testRulesAbs);
  const testRulesTpl = readNormalized(resolve(CORE_DIR, "templates/test-rules.md.template"));
  if (!testRulesExisted || force) {
    if (!checkOnly) {
      writeAtomic(testRulesAbs, testRulesTpl);
    }
    results.push({
      path: manifest.testRulesPath,
      status: testRulesExisted ? "overwritten" : "created"
    });
  } else {
    results.push({ path: manifest.testRulesPath, status: "unchanged" });
  }

  // Sync managed .gitignore block.
  results.push(syncGitignore(projectDir, checkOnly));

  // Build and persist .agents/stg/.stg-manifest.json with hashes for managed metadata.
  let previousManifest = null;
  if (existsSync(manifestPath)) {
    try {
      previousManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    } catch {
      previousManifest = null;
    }
  }

  const nowIso = new Date().toISOString();
  const templateHashes = {};
  for (const tplRel of manifest.templates) {
    templateHashes[tplRel] = sha256(readNormalized(resolve(CORE_DIR, tplRel)));
  }

  const nextManifest = {
    stg_version: manifest.version,
    schema_version: manifest.schemaVersion,
    config_style: "override-only",
    source: `github:${REPO_SLUG}`,
    installed_at: (previousManifest && previousManifest.installed_at) || nowIso,
    updated_at: nowIso,
    template_hashes: templateHashes,
    user_owned_files: [
      manifest.stackEnvPath,
      `${manifest.layersDir}/l1.env`,
      `${manifest.layersDir}/l2.env`,
      `${manifest.layersDir}/l3.env`,
      manifest.testRulesPath
    ]
  };

  const manifestUnchanged =
    previousManifest &&
    previousManifest.stg_version === nextManifest.stg_version &&
    previousManifest.schema_version === nextManifest.schema_version &&
    previousManifest.config_style === nextManifest.config_style &&
    JSON.stringify(previousManifest.template_hashes || {}) === JSON.stringify(nextManifest.template_hashes);

  if (manifestUnchanged) {
    results.push({ path: manifest.manifestFile, status: "unchanged" });
  } else {
    if (!checkOnly) {
      writeAtomic(manifestPath, JSON.stringify(nextManifest, null, 2));
    }
    results.push({
      path: manifest.manifestFile,
      status: previousManifest ? "updated" : "created"
    });
  }

  return results;
}

// Installs or updates STG on a specific host CLI idempotently.
function manageHost(host, action, options) {
  const { checkOnly, dshProfile } = options;
  const profile = dshProfile || "web";

  if (host === "claude") {
    if (!commandExists("claude")) {
      return { host, status: "skipped", detail: "claude CLI not found in PATH" };
    }
    const listRes = runCommand("claude", ["plugin", "list"]);
    const isInstalled = listRes.ok && listRes.stdout.includes("spec-test-gate");

    if (action === "install" && isInstalled) {
      return { host, status: "unchanged", detail: `${CLAUDE_PLUGIN_KEY} already installed` };
    }

    const steps = isInstalled
      ? [
          ["plugin", "marketplace", "update", MARKETPLACE_NAME],
          ["plugin", "update", CLAUDE_PLUGIN_KEY]
        ]
      : [
          ["plugin", "marketplace", "add", REPO_SLUG],
          ["plugin", "install", CLAUDE_PLUGIN_KEY]
        ];

    if (checkOnly) {
      return {
        host,
        status: "dry-run",
        detail: steps.map((s) => `claude ${s.join(" ")}`).join(" && ")
      };
    }

    for (const args of steps) {
      const r = runCommand("claude", args);
      if (!r.ok) {
        // Adding an already-registered marketplace is safe to ignore on install.
        const alreadyAdded =
          args[1] === "marketplace" &&
          args[2] === "add" &&
          (r.stderr.toLowerCase().includes("already") || r.stdout.toLowerCase().includes("already"));
        if (!alreadyAdded) {
          return {
            host,
            status: "error",
            detail: `claude ${args.join(" ")} failed: ${(r.stderr || r.stdout).trim()}`
          };
        }
      }
    }
    return {
      host,
      status: isInstalled ? "updated" : "installed",
      detail: CLAUDE_PLUGIN_KEY
    };
  }

  if (host === "dsh") {
    if (!commandExists("dsh")) {
      return { host, status: "skipped", detail: "dsh CLI not found in PATH" };
    }
    const listRes = runCommand("dsh", ["plugin", "--profile", profile, "list"]);
    const isInstalled =
      listRes.ok &&
      (listRes.stdout.includes("dsh-spec-test-gate") || listRes.stdout.includes("STG-workflow"));

    if (action === "install" && isInstalled) {
      return {
        host,
        status: "unchanged",
        detail: `dsh-spec-test-gate already installed in profile '${profile}'`
      };
    }

    const npmArgs = ["plugin", "--profile", profile, "add", NPM_PACKAGE_NAME];
    const gitArgs = ["plugin", "--profile", profile, "add", `github:${REPO_SLUG}`];
    if (checkOnly) {
      return { host, status: "dry-run", detail: `dsh ${npmArgs.join(" ")}` };
    }

    // Prefers the npm registry package so DSH enables automatic version checks and 1-click updates.
    let chosenSource = NPM_PACKAGE_NAME;
    let r = runCommand("dsh", npmArgs);
    if (!r.ok) {
      chosenSource = `github:${REPO_SLUG}`;
      r = runCommand("dsh", gitArgs);
    }
    if (!r.ok) {
      return {
        host,
        status: "error",
        detail: `dsh ${gitArgs.join(" ")} failed: ${(r.stderr || r.stdout).trim()}`
      };
    }
    return {
      host,
      status: isInstalled ? "updated" : "installed",
      detail: `profile '${profile}' (${chosenSource})`
    };
  }

  if (host === "antigravity") {
    if (!commandExists("agy")) {
      return { host, status: "skipped", detail: "agy CLI not found in PATH" };
    }
    const listRes = runCommand("agy", ["plugin", "list"]);
    const isInstalled = listRes.ok && listRes.stdout.includes("spec-test-gate");

    if (action === "install" && isInstalled) {
      return { host, status: "unchanged", detail: "spec-test-gate already installed in Antigravity" };
    }

    const args = ["plugin", "install", REPO_SLUG];
    if (checkOnly) {
      return { host, status: "dry-run", detail: `agy ${args.join(" ")}` };
    }

    const r = runCommand("agy", args);
    if (!r.ok) {
      return {
        host,
        status: "error",
        detail: `agy ${args.join(" ")} failed: ${(r.stderr || r.stdout).trim()}`
      };
    }
    return {
      host,
      status: isInstalled ? "updated" : "installed",
      detail: REPO_SLUG
    };
  }

  return { host, status: "error", detail: `Unknown host '${host}'. Use claude, dsh, antigravity, or all.` };
}

// Resolves target hosts based on --host flag or auto-detection.
function resolveHosts(hostFlag) {
  if (!hostFlag || hostFlag === "all") {
    return ["claude", "dsh", "antigravity"];
  }
  return hostFlag
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
}

// Runs diagnostic checks on host CLIs and current project STG state with override-only inheritance.
function runDoctor(projectDir) {
  const manifest = loadCoreManifest();
  let hasErrors = false;

  console.log(`STG Doctor — core v${manifest.version} (schema v${manifest.schemaVersion})`);
  console.log("");
  console.log("Host CLIs:");
  const hostBins = [
    ["claude", "Claude Code"],
    ["dsh", "DeepSeek Harness"],
    ["agy", "Google Antigravity"]
  ];
  for (const [bin, label] of hostBins) {
    const present = commandExists(bin);
    console.log(`  - ${label} (${bin}): ${present ? "detected" : "not found"}`);
  }

  if (isStgWorkflowRepo(projectDir)) {
    console.log("");
    console.log("Project check: skipped (current directory is the STG-workflow repository).");
    return 0;
  }

  console.log("");
  console.log(`Project State (${projectDir}):`);

  const stackPath = resolve(projectDir, manifest.stackEnvPath);
  const manifestPath = resolve(projectDir, manifest.manifestFile);
  if (!existsSync(stackPath)) {
    console.log(`  - [WARN] ${manifest.stackEnvPath} not found. Run '/stg-init' or 'stg init'.`);
    return 0;
  }

  if (existsSync(manifestPath)) {
    try {
      const projManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      const versionStatus =
        projManifest.stg_version === manifest.version
          ? `up-to-date (v${projManifest.stg_version})`
          : `outdated (project v${projManifest.stg_version} vs CLI v${manifest.version} — run '/stg-init --migrate' or 'stg update --project')`;
      console.log(`  - [OK] ${manifest.manifestFile}: ${versionStatus}`);
    } catch {
      console.log(`  - [ERROR] ${manifest.manifestFile} is invalid JSON.`);
      hasErrors = true;
    }
  } else {
    console.log(`  - [WARN] ${manifest.manifestFile} missing. Run '/stg-init --migrate' or 'stg update --project' to generate it.`);
  }

  const stackMap = parseEnvMap(readNormalized(stackPath));
  const effectiveStack = resolveEffectiveStack(stackMap, manifest, projectDir);
  const activeLayers = (effectiveStack.get("STG_TEST_LAYERS") || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const reviewMode = effectiveStack.get("STG_REVIEW_MODE") || "gated";
  const verifyTiming = effectiveStack.get("STG_VERIFY_TIMING") || "end-of-phase";
  console.log(
    `  - [OK] stack.env (effective): mode=${effectiveStack.get("STG_MODE") || "unknown"}, layers=[${activeLayers.join(",")}], review=${reviewMode}, timing=${verifyTiming}`
  );

  // Flag preset drift only for explicitly set keys in stack.env (omitted keys inherit cleanly).
  const presetDrifts = detectPresetDrift(stackMap, manifest);
  if (presetDrifts.length > 0) {
    const summary = presetDrifts
      .map((d) => `${d.key}: "${d.actual}" != preset "${d.expected}"`)
      .join("; ");
    console.log(
      `  - [DRIFT] stack.env preset '${stackMap.get("STG_MODE")}' differs from v${manifest.version}: ${summary} (resolve interactively via '/stg-init --migrate' or '/stg-mode ${stackMap.get("STG_MODE")}')`
    );
  }

  // Warn if reserved custom.env profile exists under .agents/stg/modes/.
  const reservedCustomProfile = resolve(projectDir, `${manifest.modesDir}/custom.env`);
  if (existsSync(reservedCustomProfile)) {
    console.log(
      `  - [WARN] ${manifest.modesDir}/custom.env collides with reserved STG_MODE="custom". Rename it to a descriptive profile name.`
    );
  }

  for (const layer of activeLayers) {
    const lower = layer.toLowerCase();
    const layerRel = `${manifest.layersDir}/${lower}.env`;
    const layerAbs = resolve(projectDir, layerRel);
    if (!existsSync(layerAbs)) {
      console.log(`  - [ERROR] Active layer ${layer} config missing: ${layerRel}`);
      hasErrors = true;
      continue;
    }
    const layerMap = parseEnvMap(readNormalized(layerAbs));
    const effectiveLayer = resolveEffectiveLayer(layer, layerMap, manifest);
    const cmdKey = `${layer}_CMD`;
    const cmdVal = effectiveLayer.get(cmdKey) || "";
    if (!cmdVal) {
      console.log(`  - [WARN] ${layerRel}: ${cmdKey} is blank (configure via /stg-init or /stg-config).`);
    } else {
      console.log(
        `  - [OK] ${layerRel} (effective): runtime=${effectiveLayer.get(`${layer}_RUNTIME`) || "default"}, report=${effectiveLayer.get(`${layer}_REPORT_MODE`) || "terminal-auto"}, timing=${effectiveLayer.get(`${layer}_VERIFY_TIMING`) || "inherit"}`
      );
    }
  }

  const rulesAbs = resolve(projectDir, manifest.testRulesPath);
  console.log(
    existsSync(rulesAbs)
      ? `  - [OK] ${manifest.testRulesPath}: present`
      : `  - [WARN] ${manifest.testRulesPath}: missing (run '/stg-init --migrate' or 'stg update --project')`
  );

  const gitignorePath = resolve(projectDir, ".gitignore");
  const hasManagedGitignore =
    existsSync(gitignorePath) && readNormalized(gitignorePath).includes(GITIGNORE_START);
  console.log(
    hasManagedGitignore
      ? "  - [OK] .gitignore: STG managed block present"
      : "  - [WARN] .gitignore: STG managed reports ignore block missing (run '/stg-init --migrate' or 'stg update --project')"
  );

  console.log("");
  console.log("Tip: Run '/stg-config' to change behavior in plain language, or '/stg-info' to ask workflow questions.");

  return hasErrors ? 1 : 0;
}

// Parses CLI arguments into command and flags.
function parseArgs(argv) {
  const args = argv.slice(2);
  const opts = {
    command: "",
    host: "all",
    dshProfile: "web",
    project: false,
    force: false,
    checkOnly: false
  };

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (!opts.command && !token.startsWith("-")) {
      opts.command = token;
      continue;
    }
    if (token === "--check" || token === "--dry-run") {
      opts.checkOnly = true;
    } else if (token === "--force") {
      opts.force = true;
    } else if (token === "--project") {
      opts.project = true;
    } else if (token === "--host" && args[i + 1]) {
      opts.host = args[i + 1];
      i += 1;
    } else if (token === "--profile" && args[i + 1]) {
      opts.dshProfile = args[i + 1];
      i += 1;
    } else if (token === "-h" || token === "--help") {
      opts.command = "help";
    } else if (token === "-v" || token === "--version") {
      opts.command = "version";
    }
  }
  return opts;
}

// Prints CLI help text.
function printHelp(manifest) {
  console.log(`Spec-Test-Gate (STG) CLI v${manifest.version} (GitHub-first, idempotent)`);
  console.log("");
  console.log("Usage:");
  console.log(`  npx github:${REPO_SLUG} <command> [options]`);
  console.log("  stg <command> [options]");
  console.log("");
  console.log("Commands:");
  console.log("  install   Idempotently install STG plugin on detected host CLIs (claude, dsh, agy)");
  console.log("  update    Idempotently update host plugins and/or migrate project .agents/stg/ schema");
  console.log("  init      Scaffold minimal override-only .agents/stg/ state in current target project");
  console.log("  doctor    Inspect host CLIs, .stg-manifest.json, effective config, preset drift, and layers/*.env");
  console.log("  version   Print STG core and schema version");
  console.log("");
  console.log("Options:");
  console.log("  --host <claude|dsh|antigravity|all>   Target host(s) for install/update (default: all)");
  console.log("  --profile <name>                      DeepSeek Harness profile name (default: web)");
  console.log("  --project                             Include current project schema migration in update");
  console.log("  --force                               Overwrite existing files during init");
  console.log("  --check                               Dry-run: print planned actions without modifying files");
}

// Prints formatted project sync results.
function printProjectResults(results, checkOnly) {
  const prefix = checkOnly ? "[DRY-RUN] " : "";
  for (const r of results) {
    const suffix = r.detail ? ` (${r.detail})` : "";
    console.log(`  ${prefix}[${r.status.toUpperCase()}] ${r.path}${suffix}`);
  }
}

// CLI main entry point.
function main() {
  const manifest = loadCoreManifest();
  const opts = parseArgs(process.argv);
  const cwd = process.cwd();

  if (!opts.command || opts.command === "help") {
    printHelp(manifest);
    return;
  }

  if (opts.command === "version") {
    console.log(`stg ${manifest.version} (schema ${manifest.schemaVersion})`);
    return;
  }

  if (opts.command === "doctor") {
    process.exit(runDoctor(cwd));
  }

  if (opts.command === "init") {
    console.log(`Initializing STG v${manifest.version} project state in ${cwd}...`);
    const results = syncProjectState(cwd, { force: opts.force, checkOnly: opts.checkOnly });
    printProjectResults(results, opts.checkOnly);
    return;
  }

  if (opts.command === "install" || opts.command === "update") {
    const hosts = resolveHosts(opts.host);
    let failed = false;
    console.log(`${opts.command === "install" ? "Installing" : "Updating"} STG v${manifest.version} on hosts...`);
    for (const host of hosts) {
      const res = manageHost(host, opts.command, opts);
      console.log(`  [${res.status.toUpperCase()}] ${res.host}: ${res.detail}`);
      if (res.status === "error") {
        failed = true;
      }
    }

    const shouldMigrateProject =
      opts.command === "update" &&
      (opts.project || (!isStgWorkflowRepo(cwd) && existsSync(resolve(cwd, manifest.stateDir))));

    if (shouldMigrateProject) {
      console.log("");
      console.log(`Migrating project state in ${cwd} (non-destructive)...`);
      const results = syncProjectState(cwd, { force: false, checkOnly: opts.checkOnly });
      printProjectResults(results, opts.checkOnly);
    }

    if (failed) {
      process.exit(1);
    }
    return;
  }

  console.error(`Unknown command: ${opts.command}`);
  printHelp(manifest);
  process.exit(1);
}

main();
