// Syncs static platform plugin adapters (Claude Code and Google Antigravity)
// from the single-source-of-truth core/ manifest, rules, phases, agents, and
// templates plus platform capability bindings under adapters/.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "..");
const CORE_DIR = resolve(REPO_ROOT, "core");
const ADAPTERS_DIR = resolve(REPO_ROOT, "adapters");
const PLUGIN_DIR = resolve(REPO_ROOT, "plugins/spec-test-gate");
const GENERATED_BANNER = "<!-- GENERATED FROM core/ + adapters/ BY scripts/sync-adapters.mjs — DO NOT EDIT DIRECTLY -->";

// Reads a UTF-8 file relative to the given base directory.
function readUtf8(baseDir, relPath) {
  return readFileSync(resolve(baseDir, relPath), "utf8").replace(/\r\n/g, "\n");
}

// Writes content or compares it when running in --check mode.
function emitFile(targetPath, content, checkOnly, driftedFiles) {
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

  const manifest = JSON.parse(readUtf8(CORE_DIR, "manifest.json"));
  const rulesText = readUtf8(CORE_DIR, manifest.rulesFile).trim();
  const claudeCaps = readUtf8(ADAPTERS_DIR, "claude/capabilities.md").trim();
  const antigravityCaps = readUtf8(ADAPTERS_DIR, "antigravity/capabilities.md").trim();

  // 1. Emit Claude Code plugin manifest.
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
    driftedFiles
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
    driftedFiles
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
    driftedFiles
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
      driftedFiles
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
      driftedFiles
    );
  }

  // 5. Emit shared agents synced from core/agents/.
  for (const agent of manifest.agents) {
    const agentText = readUtf8(CORE_DIR, agent.file).trim();
    emitFile(
      resolve(PLUGIN_DIR, agent.file),
      agentText,
      checkOnly,
      driftedFiles
    );
  }

  // 6. Emit templates synced from core/templates/.
  for (const templateRel of manifest.templates) {
    const templateText = readUtf8(CORE_DIR, templateRel).trim();
    emitFile(
      resolve(PLUGIN_DIR, templateRel),
      templateText,
      checkOnly,
      driftedFiles
    );
  }

  if (checkOnly) {
    if (driftedFiles.length > 0) {
      console.error("Adapter files are out of sync with core/:\n" + driftedFiles.join("\n"));
      process.exit(1);
    }
    console.log("All plugin adapters are in sync with core/.");
    return;
  }

  console.log(`Synced Claude Code and Google Antigravity adapters for ${manifest.name} v${manifest.version}.`);
}

main();
