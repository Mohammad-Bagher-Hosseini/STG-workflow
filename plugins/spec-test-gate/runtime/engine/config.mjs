// Core configuration, override-only inheritance, drift detection, and atomic
// state persistence shared by the STG CLI, script runner, and MCP server.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ENGINE_DIR = dirname(fileURLToPath(import.meta.url));

export const REPO_SLUG = "Mohammad-Bagher-Hosseini/STG-workflow";
export const MARKETPLACE_NAME = "spec-test-gate-marketplace";
export const CLAUDE_PLUGIN_KEY = `spec-test-gate@${MARKETPLACE_NAME}`;
export const GITIGNORE_START = "# >>> STG-WORKFLOW MANAGED START";
export const GITIGNORE_END = "# <<< STG-WORKFLOW MANAGED END";
export const OVERRIDE_HEADER = [
  "# Override-only STG config (unspecified keys inherit defaults from active preset and core/manifest.json).",
  "# Tip: Run /stg-config and describe any behavior change in plain language instead of editing keys manually."
].join("\n");
export const PRESET_CHECK_KEYS = [
  "STG_TEST_LAYERS",
  "STG_QUADRANTS",
  "STG_TASK_GRANULARITY",
  "STG_VERIFY_TIMING",
  "STG_AUDIT_REQUIRED"
];

// Loads manifest.json from either core/manifest.json or synced runtime/manifest.json.
export function loadCoreManifest() {
  const candidates = [
    resolve(ENGINE_DIR, "../manifest.json"),
    resolve(ENGINE_DIR, "../../core/manifest.json")
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return JSON.parse(readFileSync(candidate, "utf8"));
    }
  }
  throw new Error("Unable to locate STG manifest.json relative to core/engine.");
}

// Resolves the templates directory in both repo and synced plugin layouts.
export function resolveTemplatesDir() {
  const candidates = [
    resolve(ENGINE_DIR, "../templates"),
    resolve(ENGINE_DIR, "../../templates"),
    resolve(ENGINE_DIR, "../../core/templates")
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

// Computes a deterministic SHA-256 hex digest for normalized UTF-8 content.
export function sha256(content) {
  const normalized = String(content).replace(/\r\n/g, "\n");
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

// Writes a UTF-8 file atomically using a temporary sibling file and rename.
export function writeAtomic(targetPath, content) {
  const normalized = content.endsWith("\n") ? content : content + "\n";
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.stg-tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, normalized, "utf8");
  renameSync(tmpPath, targetPath);
  return normalized;
}

// Writes raw Buffer bytes atomically using a temporary sibling file and rename.
export function writeAtomicBytes(targetPath, buffer) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.stg-tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, buffer);
  renameSync(tmpPath, targetPath);
}

// Reads a UTF-8 file normalized to LF newlines.
export function readNormalized(filePath) {
  return readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
}

// Checks whether the given directory is the STG-workflow repository itself.
export function isStgWorkflowRepo(dir) {
  const manifestPath = resolve(dir, "core/manifest.json");
  const cliPath = resolve(dir, "bin/stg.mjs");
  if (!existsSync(manifestPath) || !existsSync(cliPath)) {
    return false;
  }
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
    return Boolean(parsed && parsed.name === "spec-test-gate");
  } catch {
    return false;
  }
}

// Ensures a relative path stays strictly inside projectDir without traversal.
export function resolveInsideProject(projectDir, relPath) {
  const root = resolve(projectDir);
  const full = resolve(root, relPath);
  if (full !== root && !full.startsWith(root + sep)) {
    throw new Error(`Path escapes project root: ${relPath}`);
  }
  return full;
}

// Guards mutating engine operations from writing inside STG-workflow itself.
export function assertSafeTargetProject(projectDir) {
  if (isStgWorkflowRepo(projectDir)) {
    throw new Error(
      "Refusing to modify STG project state inside the STG-workflow repository itself."
    );
  }
}

// Parses KEY=VALUE lines from an env file, preserving unquoted values cleanly.
export function parseEnvMap(text) {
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
      val = val.replace(/\\"/g, "\"").replace(/\\\\/g, "\\");
    }
    map.set(key, val);
  }
  return map;
}

// Formats a safe double-quoted env assignment line.
export function formatEnvLine(key, value) {
  const escaped = String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
  return `${key}="${escaped}"`;
}

// Resolves effective global settings by layering manifest defaults, active preset or custom profile, and explicit overrides.
export function resolveEffectiveStack(stackMap, manifest, projectDir) {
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
export function resolveEffectiveLayer(layer, layerMap, manifest) {
  const upper = String(layer).toUpperCase();
  const effective = new Map();
  const layerDefaults =
    (manifest.defaults && manifest.defaults.layers && manifest.defaults.layers[upper]) || {};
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
export function detectPresetDrift(stackMap, manifest) {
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

// Builds a clean minimal override-only stack.env for fresh initialization.
export function buildMinimalStackEnv(modeName) {
  const mode = modeName || "standard";
  return [
    OVERRIDE_HEADER,
    "# Reference: docs/configuration.md | Layer configs: .agents/stg/layers/{l1,l2,l3}.env",
    "",
    formatEnvLine("STG_MODE", mode)
  ].join("\n") + "\n";
}

// Builds a clean minimal override-only layer env file for fresh initialization.
export function buildMinimalLayerEnv(layer, overrides) {
  const upper = String(layer).toUpperCase();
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
export function migrateEnvOverridesOnly(existingText, version, legacyOverrides) {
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
export function syncGitignore(projectDir, checkOnly) {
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
export function syncProjectState(projectDir, options) {
  const { force = false, checkOnly = false, manifest: providedManifest } = options || {};
  assertSafeTargetProject(projectDir);

  const manifest = providedManifest || loadCoreManifest();
  const templatesDir = resolveTemplatesDir();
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
  const stackPath = resolve(projectDir, manifest.stackEnvPath);
  const stackExisted = existsSync(stackPath);
  const existingStackMap = stackExisted
    ? parseEnvMap(readNormalized(stackPath))
    : new Map();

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

  const testRulesAbs = resolve(projectDir, manifest.testRulesPath);
  const testRulesExisted = existsSync(testRulesAbs);
  const testRulesTplPath = templatesDir ? resolve(templatesDir, "test-rules.md.template") : null;
  if ((!testRulesExisted || force) && testRulesTplPath && existsSync(testRulesTplPath)) {
    const testRulesTpl = readNormalized(testRulesTplPath);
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

  results.push(syncGitignore(projectDir, checkOnly));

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
  if (templatesDir && Array.isArray(manifest.templates)) {
    for (const tplRel of manifest.templates) {
      const relFromTemplates = tplRel.replace(/^templates\//, "");
      const absTpl = resolve(templatesDir, relFromTemplates);
      if (existsSync(absTpl)) {
        templateHashes[tplRel] = sha256(readNormalized(absTpl));
      }
    }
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

// Loads resolved stack and per-layer effective configuration maps for a target project.
export function loadEffectiveConfig(projectDir, providedManifest) {
  const manifest = providedManifest || loadCoreManifest();
  const stackPath = resolve(projectDir, manifest.stackEnvPath);
  const initialized = existsSync(stackPath);
  const stackMap = initialized ? parseEnvMap(readNormalized(stackPath)) : new Map();
  const effectiveStack = resolveEffectiveStack(stackMap, manifest, projectDir);
  const activeLayers = (effectiveStack.get("STG_TEST_LAYERS") || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  const layerMaps = {};
  const effectiveLayers = {};
  for (const layer of ["L1", "L2", "L3"]) {
    const lower = layer.toLowerCase();
    const layerPath = resolve(projectDir, manifest.layersDir, `${lower}.env`);
    const exists = existsSync(layerPath);
    const rawMap = exists ? parseEnvMap(readNormalized(layerPath)) : new Map();
    layerMaps[layer] = { exists, path: `${manifest.layersDir}/${lower}.env`, map: rawMap };
    effectiveLayers[layer] = resolveEffectiveLayer(layer, rawMap, manifest);
  }

  return {
    manifest,
    initialized,
    stackPath,
    stackMap,
    effectiveStack,
    activeLayers,
    layerMaps,
    effectiveLayers
  };
}

// Converts a Map into a sorted plain object for stable JSON serialization.
export function mapToObject(map) {
  const obj = {};
  for (const key of Array.from(map.keys()).sort()) {
    obj[key] = map.get(key);
  }
  return obj;
}

// Lists saved custom mode profile names under .agents/stg/modes/.
export function listCustomModes(projectDir, manifest) {
  const modesPath = resolve(projectDir, manifest.modesDir);
  if (!existsSync(modesPath)) {
    return [];
  }
  const entries = readdirSync(modesPath, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".env"))
    .map((entry) => entry.name.replace(/\.env$/, ""))
    .sort();
}

// Inspects the target project's .agents/stg/ state read-only and returns compact JSON.
export function inspectProjectState(projectDir, providedManifest) {
  const manifest = providedManifest || loadCoreManifest();
  if (isStgWorkflowRepo(projectDir)) {
    return {
      isStgWorkflowRepo: true,
      initialized: false,
      coreVersion: manifest.version,
      schemaVersion: manifest.schemaVersion
    };
  }

  const cfg = loadEffectiveConfig(projectDir, manifest);
  const manifestPath = resolve(projectDir, manifest.manifestFile);
  let projectManifest = null;
  let manifestStatus = "missing";
  if (existsSync(manifestPath)) {
    try {
      projectManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      manifestStatus =
        projectManifest.stg_version === manifest.version &&
        projectManifest.schema_version === manifest.schemaVersion
          ? "ok"
          : "outdated";
    } catch {
      manifestStatus = "invalid";
    }
  }

  const legacyKeys = [
    "L1_UNIT_TEST_CMD",
    "L2_API_TEST_CMD",
    "L3_E2E_TEST_CMD",
    "MIGRATION_CMD"
  ].filter((k) => Boolean(cfg.stackMap.get(k)));

  const presetDrifts = cfg.initialized ? detectPresetDrift(cfg.stackMap, manifest) : [];
  const customModes = listCustomModes(projectDir, manifest);
  const reservedProfileCollision = customModes.includes("custom");

  const layers = {};
  for (const layer of ["L1", "L2", "L3"]) {
    const info = cfg.layerMaps[layer];
    const eff = cfg.effectiveLayers[layer];
    const active = cfg.activeLayers.includes(layer);
    const cmdKey = `${layer}_CMD`;
    const timingKey = `${layer}_VERIFY_TIMING`;
    const rawTiming = eff.get(timingKey) || "inherit";
    const resolvedTiming =
      rawTiming === "per-task" || rawTiming === "end-of-phase"
        ? rawTiming
        : cfg.effectiveStack.get("STG_VERIFY_TIMING") || "end-of-phase";

    layers[layer] = {
      active,
      exists: info.exists,
      path: info.path,
      configuredCmd: Boolean(eff.get(cmdKey)),
      effectiveTiming: resolvedTiming,
      explicit: mapToObject(info.map),
      effective: mapToObject(eff)
    };
  }

  const gitignorePath = resolve(projectDir, ".gitignore");
  const gitignoreOk =
    existsSync(gitignorePath) && readNormalized(gitignorePath).includes(GITIGNORE_START);
  const testRulesPresent = existsSync(resolve(projectDir, manifest.testRulesPath));

  return {
    isStgWorkflowRepo: false,
    initialized: cfg.initialized,
    coreVersion: manifest.version,
    schemaVersion: manifest.schemaVersion,
    manifestStatus,
    projectVersion: projectManifest ? projectManifest.stg_version : null,
    activeLayers: cfg.activeLayers,
    explicitStack: mapToObject(cfg.stackMap),
    effectiveStack: mapToObject(cfg.effectiveStack),
    presetDrifts,
    legacyKeys,
    customModes,
    reservedProfileCollision,
    layers,
    testRulesPresent,
    gitignoreOk
  };
}

// Updates targeted override keys in stack.env or layers/l*.env with optional dry-run preview.
export function applyConfigOverride(projectDir, options, providedManifest) {
  assertSafeTargetProject(projectDir);
  const manifest = providedManifest || loadCoreManifest();
  const {
    target = "stack",
    set = {},
    unset = [],
    dryRun = false
  } = options || {};

  const allowedTargets = {
    stack: manifest.stackEnvPath,
    l1: `${manifest.layersDir}/l1.env`,
    l2: `${manifest.layersDir}/l2.env`,
    l3: `${manifest.layersDir}/l3.env`
  };
  const targetKey = String(target).toLowerCase();
  const relPath = allowedTargets[targetKey];
  if (!relPath) {
    throw new Error(`Invalid config target '${target}'. Expected stack, l1, l2, or l3.`);
  }

  const absPath = resolveInsideProject(projectDir, relPath);
  const existed = existsSync(absPath);
  const beforeText = existed
    ? readNormalized(absPath)
    : targetKey === "stack"
      ? buildMinimalStackEnv()
      : buildMinimalLayerEnv(targetKey, {});

  const beforeMap = parseEnvMap(beforeText);
  const unsetSet = new Set(Array.isArray(unset) ? unset.map((k) => String(k).trim()) : []);
  const setEntries = Object.entries(set || {});
  const setMap = new Map(setEntries.map(([k, v]) => [String(k).trim(), String(v)]));

  const lines = beforeText.split("\n");
  const seenKeys = new Set();
  const nextLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      nextLines.push(line);
      continue;
    }
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) {
      nextLines.push(line);
      continue;
    }
    const key = trimmed.slice(0, eqIdx).trim();
    if (unsetSet.has(key)) {
      continue;
    }
    if (setMap.has(key)) {
      nextLines.push(formatEnvLine(key, setMap.get(key)));
      seenKeys.add(key);
      continue;
    }
    nextLines.push(line);
    seenKeys.add(key);
  }

  while (nextLines.length > 0 && nextLines[nextLines.length - 1] === "") {
    nextLines.pop();
  }

  for (const [key, val] of setMap.entries()) {
    if (!seenKeys.has(key) && !unsetSet.has(key)) {
      nextLines.push(formatEnvLine(key, val));
    }
  }

  const nextText = nextLines.join("\n") + "\n";
  const changes = [];

  for (const [key, val] of setMap.entries()) {
    const prev = beforeMap.has(key) ? beforeMap.get(key) : null;
    if (prev !== val) {
      changes.push({ key, action: prev === null ? "add" : "update", before: prev, after: val });
    }
  }
  for (const key of unsetSet) {
    if (beforeMap.has(key)) {
      changes.push({ key, action: "remove", before: beforeMap.get(key), after: null });
    }
  }

  if (!dryRun && (changes.length > 0 || !existed)) {
    writeAtomic(absPath, nextText);
  }

  return {
    target: targetKey,
    path: relPath,
    dryRun,
    changed: changes.length > 0 || !existed,
    changes
  };
}
