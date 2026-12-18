#!/usr/bin/env node
// Spec-Test-Gate (STG) GitHub-first idempotent installer, updater, and project doctor.
// Zero external dependencies — shares config/inheritance engine with core/engine/config.mjs.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CLAUDE_PLUGIN_KEY,
  detectPresetDrift,
  GITIGNORE_START,
  isStgWorkflowRepo,
  loadCoreManifest,
  MARKETPLACE_NAME,
  parseEnvMap,
  readNormalized,
  REPO_SLUG,
  resolveEffectiveLayer,
  resolveEffectiveStack,
  syncProjectState
} from "../core/engine/config.mjs";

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

    const args = ["plugin", "--profile", profile, "add", `github:${REPO_SLUG}`];
    if (checkOnly) {
      return { host, status: "dry-run", detail: `dsh ${args.join(" ")}` };
    }

    const r = runCommand("dsh", args);
    if (!r.ok) {
      return {
        host,
        status: "error",
        detail: `dsh ${args.join(" ")} failed: ${(r.stderr || r.stdout).trim()}`
      };
    }
    return {
      host,
      status: isInstalled ? "updated" : "installed",
      detail: `profile '${profile}' (github:${REPO_SLUG})`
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
  const execMode = effectiveStack.get("STG_EXEC_MODE") || "auto";
  console.log(
    `  - [OK] stack.env (effective): mode=${effectiveStack.get("STG_MODE") || "unknown"}, layers=[${activeLayers.join(",")}], review=${reviewMode}, timing=${verifyTiming}, exec=${execMode}`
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
