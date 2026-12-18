// Syncs static platform plugin adapters (Claude Code and Google Antigravity)
// from the single-source-of-truth core/ manifest, rules, phases, agents,
// templates, engine runtime, and assets plus platform capability bindings under adapters/.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "..");
const CORE_DIR = resolve(REPO_ROOT, "core");
const ENGINE_DIR = resolve(CORE_DIR, "engine");
const ADAPTERS_DIR = resolve(REPO_ROOT, "adapters");
const ASSETS_DIR = resolve(REPO_ROOT, "assets");
const PLUGIN_DIR = resolve(REPO_ROOT, "plugins/spec-test-gate");
const GENERATED_BANNER = "<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->";

const RUNTIME_EXEC_SHIM = [
  "#!/usr/bin/env node",
  "// Generated standalone STG single-shot PTC runner synced from core/engine/.",
  'import { runExecCli } from "./engine/exec-cli.mjs";',
  "",
  "process.exit(runExecCli(process.argv));"
].join("\n");

const RUNTIME_MCP_SHIM = [
  "#!/usr/bin/env node",
  "// Generated standalone STG zero-dependency stdio MCP server synced from core/engine/.",
  'import { startMcpServer } from "./engine/mcp-server.mjs";',
  "",
  "startMcpServer();"
].join("\n");

// Reads a UTF-8 file relative to the given base directory.
function readUtf8(baseDir, relPath) {
  return readFileSync(resolve(baseDir, relPath), "utf8").replace(/\r\n/g, "\n");
}

// Writes UTF-8 content or compares it when running in --check mode.
function emitFile(targetPath, content, checkOnly, driftedFiles, expectedFiles) {
  expectedFiles.add(targetPath);
  const normalized = content.endsWith("\n") ? content : content + "\n";
  if (checkOnly) {
    if (!existsSync(targetPath)) {
      driftedFiles.push(targetPath);
      return;
    }
    const existing = readFileSync(targetPath, "utf8").replace(/\r\n/g, "\n");
    if (existing !== normalized) {
      driftedFiles.push(targetPath);
    }
    return;
  }
  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, normalized, "utf8");
}

// Copies a binary asset or compares its exact bytes in --check mode.
function emitBinaryFile(sourcePath, targetPath, checkOnly, driftedFiles) {
  if (!existsSync(sourcePath)) {
    throw new Error(`Missing source asset: ${sourcePath}`);
  }
  const sourceBuf = readFileSync(sourcePath);
  if (checkOnly) {
    if (!existsSync(targetPath)) {
      driftedFiles.push(targetPath);
      return;
    }
    const existingBuf = readFileSync(targetPath);
    if (!existingBuf.equals(sourceBuf)) {
      driftedFiles.push(targetPath);
    }
    return;
  }
  mkdirSync(dirname(targetPath), { recursive: true });
  writeFileSync(targetPath, sourceBuf);
}

// Checks whether a directory has at least one expected generated file inside it.
function hasExpectedDescendant(dirPath, expectedFiles) {
  const prefix = dirPath.endsWith(sep) ? dirPath : dirPath + sep;
  for (const expectedPath of expectedFiles) {
    if (expectedPath.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

// Finds orphan files/directories under a managed directory and removes them when not in --check mode.
function pruneOrphans(dirPath, expectedFiles, checkOnly, orphanPaths) {
  if (!existsSync(dirPath)) {
    return;
  }
  const entries = readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!hasExpectedDescendant(fullPath, expectedFiles)) {
        orphanPaths.push(fullPath);
        if (!checkOnly) {
          rmSync(fullPath, { recursive: true, force: true });
        }
        continue;
      }
      pruneOrphans(fullPath, expectedFiles, checkOnly, orphanPaths);
      continue;
    }
    if (!expectedFiles.has(fullPath)) {
      orphanPaths.push(fullPath);
      if (!checkOnly) {
        rmSync(fullPath, { force: true });
      }
    }
  }
}

// Formats a YAML frontmatter block cleanly with quoted string values where needed.
function formatFrontmatter(entries) {
  const lines = ["---"];
  for (const [key, value] of entries) {
    if (value === undefined || value === null || value === "") {
      continue;
    }
    const str = String(value);
    const needsQuotes = /[:[\]{}#&*!|>'"%@`]/.test(str) || str.startsWith("-") || str.includes("  ");
    lines.push(needsQuotes ? `${key}: ${JSON.stringify(str)}` : `${key}: ${str}`);
  }
  lines.push("---");
  return lines.join("\n");
}

// Main generator entry point.
function main() {
  const checkOnly = process.argv.includes("--check");
  const driftedFiles = [];
  const orphanPaths = [];
  const expectedFiles = new Set();

  const manifestRaw = readUtf8(CORE_DIR, "manifest.json");
  const manifest = JSON.parse(manifestRaw);
  const rulesText = readUtf8(CORE_DIR, manifest.rulesFile).trim();
  const claudeCaps = readUtf8(ADAPTERS_DIR, "claude/capabilities.md").trim();
  const antigravityCaps = readUtf8(ADAPTERS_DIR, "antigravity/capabilities.md").trim();

  // 1. Emit Claude Code plugin manifest and bundled .mcp.json.
  const claudeManifest = {
    author: manifest.author,
    description: manifest.description,
    displayName: manifest.displayName,
    icon: manifest.icon,
    name: manifest.name,
    version: manifest.version
  };
  emitFile(
    resolve(PLUGIN_DIR, ".claude-plugin/plugin.json"),
    JSON.stringify(claudeManifest, null, 2),
    checkOnly,
    driftedFiles,
    expectedFiles
  );

  const claudeMcpConfig = {
    mcpServers: {
      stg: {
        command: "node",
        args: ["${CLAUDE_PLUGIN_ROOT}/runtime/stg-mcp.mjs"]
      }
    }
  };
  emitFile(
    resolve(PLUGIN_DIR, ".mcp.json"),
    JSON.stringify(claudeMcpConfig, null, 2),
    checkOnly,
    driftedFiles,
    expectedFiles
  );

  // 2. Emit Google Antigravity plugin manifest.
  // Antigravity's closed plugin schema uses "logo" relative to plugin root (without leading "./").
  const antigravityManifest = {
    name: manifest.name,
    displayName: manifest.displayName,
    version: manifest.version,
    description: manifest.description,
    logo: manifest.icon ? manifest.icon.replace(/^\.\//, "") : undefined,
    author: manifest.author.name
  };
  emitFile(
    resolve(PLUGIN_DIR, ".antigravity-plugin/plugin.json"),
    JSON.stringify(antigravityManifest, null, 2),
    checkOnly,
    driftedFiles,
    expectedFiles
  );

  // 3. Emit shared core skill (skills/spec-test-gate/SKILL.md).
  const coreSkillFrontmatter = formatFrontmatter([
    ["name", manifest.name],
    ["description", manifest.description]
  ]);
  const coreSkillBody = [
    coreSkillFrontmatter,
    "",
    GENERATED_BANNER,
    "",
    rulesText,
    "",
    claudeCaps,
    "",
    antigravityCaps
  ].join("\n");
  emitFile(
    resolve(PLUGIN_DIR, "skills/spec-test-gate/SKILL.md"),
    coreSkillBody,
    checkOnly,
    driftedFiles,
    expectedFiles
  );

  // 4. Emit Claude Code commands and Google Antigravity phase skills from manifest.commands.
  for (const cmd of manifest.commands) {
    const phaseText = readUtf8(CORE_DIR, cmd.phaseFile).trim();

    const claudeCmdFrontmatter = formatFrontmatter([
      ["description", cmd.description],
      ["argument-hint", cmd.argumentHint]
    ]);
    const claudeCmdBody = [
      claudeCmdFrontmatter,
      "",
      GENERATED_BANNER,
      "",
      `Follow \`skills/${manifest.name}/SKILL.md\` core rules and the phase instructions below.`,
      "",
      phaseText,
      "",
      claudeCaps
    ].join("\n");
    emitFile(
      resolve(PLUGIN_DIR, `commands/${cmd.name}.md`),
      claudeCmdBody,
      checkOnly,
      driftedFiles,
      expectedFiles
    );

    const agySkillFrontmatter = formatFrontmatter([
      ["name", cmd.name],
      ["description", cmd.description],
      ["argument-hint", cmd.argumentHint]
    ]);
    const agySkillBody = [
      agySkillFrontmatter,
      "",
      GENERATED_BANNER,
      "",
      `Follow the core \`${manifest.name}\` workflow rules and the phase instructions below.`,
      "",
      phaseText,
      "",
      antigravityCaps
    ].join("\n");
    emitFile(
      resolve(PLUGIN_DIR, `skills/${cmd.name}/SKILL.md`),
      agySkillBody,
      checkOnly,
      driftedFiles,
      expectedFiles
    );
  }

  // 5. Emit shared agents synced from core/agents/.
  for (const agent of manifest.agents) {
    const agentText = readUtf8(CORE_DIR, agent.file).trim();
    emitFile(
      resolve(PLUGIN_DIR, agent.file),
      agentText,
      checkOnly,
      driftedFiles,
      expectedFiles
    );
  }

  // 6. Emit templates synced from core/templates/.
  for (const templateRel of manifest.templates) {
    const templateText = readUtf8(CORE_DIR, templateRel).trim();
    emitFile(
      resolve(PLUGIN_DIR, templateRel),
      templateText,
      checkOnly,
      driftedFiles,
      expectedFiles
    );
  }

  // 7. Sync self-contained PTC runtime engine, manifest, and runner/MCP entry shims.
  emitFile(
    resolve(PLUGIN_DIR, "runtime/manifest.json"),
    manifestRaw.trim(),
    checkOnly,
    driftedFiles,
    expectedFiles
  );
  if (existsSync(ENGINE_DIR)) {
    const engineFiles = readdirSync(ENGINE_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".mjs"))
      .map((entry) => entry.name)
      .sort();
    for (const fileName of engineFiles) {
      const sourceText = readUtf8(ENGINE_DIR, fileName).trim();
      emitFile(
        resolve(PLUGIN_DIR, `runtime/engine/${fileName}`),
        sourceText,
        checkOnly,
        driftedFiles,
        expectedFiles
      );
    }
  }
  emitFile(
    resolve(PLUGIN_DIR, "runtime/stg-exec.mjs"),
    RUNTIME_EXEC_SHIM,
    checkOnly,
    driftedFiles,
    expectedFiles
  );
  emitFile(
    resolve(PLUGIN_DIR, "runtime/stg-mcp.mjs"),
    RUNTIME_MCP_SHIM,
    checkOnly,
    driftedFiles,
    expectedFiles
  );

  // 8. Sync plugin icon from assets/ when declared in manifest.
  if (manifest.icon) {
    const iconName = manifest.icon.replace(/^\.\//, "");
    emitBinaryFile(
      resolve(ASSETS_DIR, iconName),
      resolve(PLUGIN_DIR, iconName),
      checkOnly,
      driftedFiles
    );
  }

  // 9. Check or prune orphan files/directories under managed plugin folders.
  for (const managedDir of ["commands", "skills", "agents", "runtime"]) {
    pruneOrphans(
      resolve(PLUGIN_DIR, managedDir),
      expectedFiles,
      checkOnly,
      orphanPaths
    );
  }

  if (checkOnly) {
    if (driftedFiles.length > 0 || orphanPaths.length > 0) {
      if (driftedFiles.length > 0) {
        console.error("Adapter files are out of sync with core/ or assets/:\n" + driftedFiles.join("\n"));
      }
      if (orphanPaths.length > 0) {
        console.error("Orphan files/directories found in generated adapter folders:\n" + orphanPaths.join("\n"));
      }
      process.exit(1);
    }
    console.log("All plugin adapters, runtime engine, and assets are in sync with core/.");
    return;
  }

  if (orphanPaths.length > 0) {
    console.log("Removed orphan adapter paths:\n" + orphanPaths.join("\n"));
  }
  console.log(`Synced Claude Code and Google Antigravity adapters for ${manifest.name} v${manifest.version}.`);
}

main();
