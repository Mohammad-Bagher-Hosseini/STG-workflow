// Safe Phase 4 mutation audit batch runner.
// Snapshots exact working-tree bytes before mutating and restores them in finally
// so uncommitted Phase 3 implementation changes are never lost.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertSafeTargetProject,
  loadCoreManifest,
  loadEffectiveConfig,
  resolveInsideProject,
  writeAtomicBytes
} from "./config.mjs";
import { extractFailureExcerpt, runLayerVerification } from "./runner.mjs";

// Runs a configured external MUTATION_CMD and returns compact surviving-mutant lines.
function runExternalMutationCmd(projectDir, mutationCmd, timeoutMs) {
  const res = spawnSync(mutationCmd, {
    cwd: projectDir,
    shell: true,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024
  });
  const combined = [String(res.stdout || ""), String(res.stderr || "")]
    .filter(Boolean)
    .join("\n");
  const survivorLines = combined
    .split("\n")
    .filter((line) => /(SURVIV|MIRAGE|NO COVERAGE|NOT KILLED|FAIL)/i.test(line))
    .slice(0, 60);

  return {
    mode: "cmd",
    exitCode: typeof res.status === "number" ? res.status : 1,
    timedOut: Boolean(res.error && res.error.code === "ETIMEDOUT"),
    survivorCount: survivorLines.length,
    excerpt:
      survivorLines.length > 0
        ? survivorLines.join("\n")
        : extractFailureExcerpt(combined, [])
  };
}

// Executes a batch of semantic mutation patches against mutation-eligible active layers.
export function runMutationBatch(projectDir, options) {
  assertSafeTargetProject(projectDir);
  const {
    epic,
    mode = "patches",
    patches = [],
    timeoutMs: providedTimeout,
    manifest: providedManifest
  } = options || {};

  const manifest = providedManifest || loadCoreManifest();
  const cfg = loadEffectiveConfig(projectDir, manifest);
  const timeoutMs = Number(
    providedTimeout || cfg.effectiveStack.get("STG_CMD_TIMEOUT_MS") || 120000
  );

  const l3Allowed =
    (cfg.effectiveLayers.L3 && cfg.effectiveLayers.L3.get("L3_ALLOW_MUTATION_AUDIT")) !== "false";

  const eligibleLayers = [];
  const skippedLayers = [];
  for (const layer of cfg.activeLayers) {
    if (layer === "L3" && !l3Allowed) {
      skippedLayers.push({ layer: "L3", reason: "L3_ALLOW_MUTATION_AUDIT is false" });
    } else {
      eligibleLayers.push(layer);
    }
  }

  if (mode === "cmd") {
    const mutationCmd = cfg.effectiveStack.get("MUTATION_CMD") || "";
    if (!mutationCmd) {
      throw new Error("MUTATION_CMD is blank in effective stack config.");
    }
    const cmdResult = runExternalMutationCmd(projectDir, mutationCmd, timeoutMs);
    return {
      mode: "cmd",
      eligibleLayers,
      skippedLayers,
      ...cmdResult,
      cleanRestored: true
    };
  }

  if (!Array.isArray(patches) || patches.length === 0) {
    throw new Error("patches array must be non-empty when mode is 'patches'.");
  }

  const snapshotDir = resolve(projectDir, manifest.reportsDir, ".mutation-snapshots");
  mkdirSync(snapshotDir, { recursive: true });

  const mutants = [];

  for (let idx = 0; idx < patches.length; idx += 1) {
    const patch = patches[idx];
    const id = patch.id || `M-${idx + 1}`;
    const invariant = patch.invariant || "";
    const relFile = String(patch.file || "");
    const findStr = String(patch.find || "");
    const replaceStr = String(patch.replace !== undefined ? patch.replace : "");

    if (!relFile || !findStr) {
      mutants.push({
        id,
        invariant,
        file: relFile,
        status: "ERROR",
        reason: "Patch requires non-empty 'file' and 'find' fields."
      });
      continue;
    }

    const absFile = resolveInsideProject(projectDir, relFile);
    if (!existsSync(absFile)) {
      mutants.push({
        id,
        invariant,
        file: relFile,
        status: "ERROR",
        reason: `Target file not found: ${relFile}`
      });
      continue;
    }

    const originalBytes = readFileSync(absFile);
    const originalText = originalBytes.toString("utf8");
    const matchIndex = originalText.indexOf(findStr);
    if (matchIndex < 0) {
      mutants.push({
        id,
        invariant,
        file: relFile,
        status: "ERROR",
        reason: "Target snippet ('find') not found in file."
      });
      continue;
    }

    const snapshotPath = resolve(snapshotDir, `${id.replace(/[^a-zA-Z0-9_-]/g, "_")}.bak`);
    writeAtomicBytes(snapshotPath, originalBytes);

    try {
      const mutatedText =
        originalText.slice(0, matchIndex) +
        replaceStr +
        originalText.slice(matchIndex + findStr.length);
      writeAtomicBytes(absFile, Buffer.from(mutatedText, "utf8"));

      const verifyRes = runLayerVerification(projectDir, {
        epic,
        phase: "green",
        layers: eligibleLayers,
        includeShared: false,
        timeoutMs,
        manifest
      });

      if (verifyRes.manualRequired.length > 0) {
        mutants.push({
          id,
          invariant,
          file: relFile,
          status: "MANUAL_REQUIRED",
          manualRequired: verifyRes.manualRequired
        });
      } else {
        const caughtByLayers = verifyRes.results
          .filter((r) => !r.passed && r.classification !== "infra_error")
          .map((r) => r.layer);
        const infraOnly =
          verifyRes.results.length > 0 &&
          verifyRes.results.every((r) => r.classification === "infra_error");

        let status = "MIRAGE";
        if (infraOnly) {
          status = "ERROR";
        } else if (caughtByLayers.length > 0) {
          status = "KILLED";
        }

        mutants.push({
          id,
          invariant,
          file: relFile,
          status,
          caughtByLayers
        });
      }
    } finally {
      writeAtomicBytes(absFile, originalBytes);
      if (existsSync(snapshotPath)) {
        rmSync(snapshotPath, { force: true });
      }
    }
  }

  return {
    mode: "patches",
    eligibleLayers,
    skippedLayers,
    mirageCount: mutants.filter((m) => m.status === "MIRAGE").length,
    killedCount: mutants.filter((m) => m.status === "KILLED").length,
    mutants,
    cleanRestored: true
  };
}
