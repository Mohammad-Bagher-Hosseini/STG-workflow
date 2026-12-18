// dsh-spec-test-gate - DeepSeek Harness runtime adapter for STG v2.2.
// Single source of truth: dynamically loads core/manifest.json, core/rules/,
// core/phases/, core/agents/, core/templates/, and adapters/dsh/capabilities.md
// at runtime so command names, descriptions, hints, and workflow text are
// inherited directly from core/ with zero duplication.
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { sep } from "node:path";
import { BUNDLED_SKILL_RANK } from "@deepseek-ai/dsh-skill";
import { createUserMessage } from "@deepseek-ai/dsh-llm";

var name = "dsh-spec-test-gate";
var inject = [];
var NL = String.fromCharCode(10);
var CR = String.fromCharCode(13);
var TAB = String.fromCharCode(9);

var REPO_ROOT_URL = new URL("../", import.meta.url);
var CORE_DIR_URL = new URL("../core/", import.meta.url);
var CORE_DIR = fileURLToPath(CORE_DIR_URL);
var DSH_CAPABILITIES_REL = "adapters/dsh/capabilities.md";

// Converts OS path separators to POSIX forward slashes.
function posixPath(p) {
  return String(p).split(sep).join("/");
}

// Resolves a path relative to the repository root.
function rootPath(rel) {
  return fileURLToPath(new URL(rel, REPO_ROOT_URL));
}

// Resolves a path relative to core/.
function corePath(rel) {
  return fileURLToPath(new URL(rel, CORE_DIR_URL));
}

// Strips carriage returns for consistent line splitting.
function cleanLine(s) {
  return String(s).split(CR).join("");
}

// Splits command arguments on spaces and tabs.
function splitTokens(s) {
  var t = String(s || "").trim();
  if (!t) {
    return [];
  }
  var parts = t.split(" ");
  var out = [];
  var i = 0;
  while (i < parts.length) {
    var sub = parts[i].split(TAB);
    var j = 0;
    while (j < sub.length) {
      if (sub[j]) {
        out.push(sub[j]);
      }
      j = j + 1;
    }
    i = i + 1;
  }
  return out;
}

// Checks whether a token matches the task identifier pattern T-01, T-12, etc.
function isTaskId(s) {
  var t = String(s || "").trim();
  if (t.length < 4) {
    return false;
  }
  var c0 = t.charAt(0);
  if (c0 !== "T" && c0 !== "t") {
    return false;
  }
  if (t.charAt(1) !== "-") {
    return false;
  }
  var digits = "0123456789";
  var i = 2;
  while (i < t.length) {
    if (digits.indexOf(t.charAt(i)) < 0) {
      return false;
    }
    i = i + 1;
  }
  return true;
}

// Loads core/manifest.json synchronously during plugin composition.
function loadManifest() {
  var raw = readFileSync(corePath("manifest.json"), "utf8");
  return JSON.parse(raw);
}

// Composes the complete STG workflow bundle directly from core/ + adapters/dsh/.
async function loadBundle(manifest, signal) {
  function readCore(rel) {
    return readFile(corePath(rel), { encoding: "utf8", signal: signal });
  }

  var rulesText = await readCore(manifest.rulesFile);
  var dshCaps = await readFile(rootPath(DSH_CAPABILITIES_REL), { encoding: "utf8", signal: signal });

  var lines = [];
  lines.push("# " + manifest.displayName + " (STG v" + manifest.version + ") - Full Workflow Bundle");
  lines.push("");
  lines.push("This skill carries the complete STG core workflow plus DeepSeek Harness capability bindings. Follow it exactly.");
  lines.push("");
  lines.push("## Core Rules");
  lines.push("");
  lines.push(cleanLine(rulesText).trim());
  lines.push("");
  lines.push(cleanLine(dshCaps).trim());
  lines.push("");

  var ci = 0;
  while (ci < manifest.commands.length) {
    var cmd = manifest.commands[ci];
    var phaseText = await readCore(cmd.phaseFile);
    lines.push("## Command: /" + cmd.name + " (" + cmd.id + ")");
    lines.push("");
    lines.push(cleanLine(phaseText).trim());
    lines.push("");
    ci = ci + 1;
  }

  var ai = 0;
  while (ai < manifest.agents.length) {
    var agent = manifest.agents[ai];
    var agentText = await readCore(agent.file);
    lines.push("## Agent: " + agent.id);
    lines.push("");
    lines.push(cleanLine(agentText).trim());
    lines.push("");
    ai = ai + 1;
  }

  var ti = 0;
  while (ti < manifest.templates.length) {
    var tplRel = manifest.templates[ti];
    var tplText = await readCore(tplRel);
    lines.push("## Template: " + tplRel);
    lines.push("");
    lines.push(cleanLine(tplText).trim());
    lines.push("");
    ti = ti + 1;
  }

  return lines.join(NL);
}

// Builds the bundled skill provider inheriting metadata from core/manifest.json.
// Supports both get(_candidate, options) and load(name, options) for DSH compatibility.
function buildProvider(manifest) {
  var summary = {
    name: manifest.name,
    description: manifest.description,
    invocation: { modelInvocable: true, userInvocable: true },
    provider: manifest.name,
    source: "bundled",
    resourceBase: { kind: "directory", path: posixPath(CORE_DIR) }
  };
  var candidate = {
    name: summary.name,
    description: summary.description,
    invocation: summary.invocation,
    provider: summary.provider,
    source: summary.source,
    resourceBase: summary.resourceBase,
    rank: BUNDLED_SKILL_RANK,
    locator: corePath(manifest.rulesFile)
  };
  async function resolveBundle(signal) {
    return {
      name: summary.name,
      description: summary.description,
      invocation: summary.invocation,
      provider: summary.provider,
      source: summary.source,
      resourceBase: summary.resourceBase,
      content: await loadBundle(manifest, signal)
    };
  }
  return {
    name: manifest.name,
    list: function () {
      return Promise.resolve([candidate]);
    },
    get: async function (_candidate, options) {
      var signal = options ? options.signal : undefined;
      return resolveBundle(signal);
    },
    load: async function (loadName, options) {
      if (loadName !== summary.name) {
        return null;
      }
      var signal = options && options.signal;
      return resolveBundle(signal);
    }
  };
}

// Bounds a notice summary to the 120-character DSH context summary limit.
function boundSummary(text) {
  var s = String(text || "").trim();
  if (s.length <= 120) {
    return s;
  }
  return s.slice(0, 119) + String.fromCharCode(8230);
}

// Sends a model-visible follow-up notice message for a slash command invocation.
// Uses a non-user notice source so DSH renders a collapsed turn-trigger card
// instead of a full user chat bubble while still waking the agent cleanly.
function kickoff(invocation, text, summary) {
  invocation.agent.followup(
    createUserMessage({
      content: [{ type: "text", text: text }],
      source: {
        kind: "stg-command",
        form: "notice",
        summary: boundSummary(summary)
      }
    })
  );
}

// Validates argument conflicts for /stg-test before invoking the model.
function validateTestArgs(rawInput) {
  var tokens = splitTokens(rawInput);
  var hasTaskId = false;
  var hasNoReview = false;
  var i = 0;
  while (i < tokens.length) {
    if (isTaskId(tokens[i])) {
      hasTaskId = true;
    }
    if (tokens[i] === "--no-review") {
      hasNoReview = true;
    }
    i = i + 1;
  }
  if (hasTaskId && hasNoReview) {
    return "Cannot combine a specific task id (e.g. T-01) with --no-review. Pass T-01 for gated single-task review, or omit T-01 with --no-review to stage all pending tasks sequentially.";
  }
  return null;
}

// Dynamically generates DeepSeek Harness slash command definitions from core/manifest.json.
function buildCommandDefs(manifest) {
  var scopeGuard = "Run this in the TARGET project directory (the session working directory), never inside the STG-workflow repo itself. All project state lives strictly under " + manifest.stateDir + "/.";
  var skillFirst = "First load the " + manifest.name + " skill with the skill tool — it carries the full STG v" + manifest.version + " core workflow bundle and DeepSeek Harness capability bindings. Then proceed below.";

  return manifest.commands.map(function (cmd) {
    return {
      name: cmd.name,
      description: cmd.description,
      input: { hint: cmd.argumentHint },
      handler: function (invocation) {
        var raw = String(invocation.rawInput || "").trim();
        if (cmd.id === "test") {
          var err = validateTestArgs(raw);
          if (err) {
            return { kind: "error", text: err };
          }
        }
        var summary = "/" + cmd.name + (raw ? " " + raw : "");
        var head = "STG command /" + cmd.name + " requested.";
        if (raw) {
          head = head + " Arguments: " + raw;
        }
        kickoff(invocation, [head, skillFirst, cmd.kickoff, scopeGuard].join(NL), summary);
        return { kind: "success", text: "STG /" + cmd.name + " started." };
      }
    };
  });
}

// Dynamically builds the system prompt summary from core/manifest.json.
function buildSystemPromptText(manifest) {
  var cmdList = manifest.commands
    .map(function (cmd) {
      return "/" + cmd.name;
    })
    .join(", ");
  return [
    manifest.displayName + " (STG v" + manifest.version + ") workflow is installed: user-owned spec, Quickstart override-only config with natural-language /stg-config and read-only /stg-info, split L1 Unit / L2 Integration / L3 System-Acceptance layers, orthogonal review & verify timing, isolated subagent orchestration, mutation audit.",
    "Skill: " + manifest.name + " — load it via the skill tool before acting on any STG task; it carries the full core workflow bundle.",
    "Canonical slash commands (inherited from core/manifest.json): " + cmdList + ".",
    "Core rules: Adapt all interactive UI prompts to the user's active conversation language without unexplained jargon; NEVER write the spec for the user (QUESTION [N]:, SUGGESTION [N.M]:, SUGGESTION [S-K]: via UI.AskInteractive when available); project state lives under " + manifest.stateDir + "/ with override-only inheritance from core/manifest.json defaults; Active-Layers-Red gate (no bypass); orthogonal STG_REVIEW_MODE and STG_VERIFY_TIMING (per-layer override); isolated subagents with Runtime.ResumeSubagent failure routing."
  ].join(NL);
}

// Registers the bundled skill, inherited slash commands, and system prompt section.
function apply(ctx) {
  var manifest = loadManifest();
  var provider = buildProvider(manifest);
  var commandDefs = buildCommandDefs(manifest);
  var systemPromptText = buildSystemPromptText(manifest);

  ctx.inject(["skills"], function (sctx) {
    sctx.effect(function () {
      var dispose = sctx.skills.registerProvider(function () {
        return provider;
      });
      return function () {
        if (typeof dispose === "function") {
          dispose();
        }
      };
    }, "spec-test-gate: skill provider");
  });

  ctx.inject(["commands"], function (sctx) {
    sctx.effect(function () {
      var disposers = commandDefs.map(function (def) {
        return sctx.commands.register(def);
      });
      return function () {
        var idx = 0;
        while (idx < disposers.length) {
          if (typeof disposers[idx] === "function") {
            disposers[idx]();
          }
          idx = idx + 1;
        }
      };
    }, "spec-test-gate: slash commands");
  });

  ctx.inject(["systemPrompt"], function (sctx) {
    var disposeSection = null;
    sctx.effect(function () {
      disposeSection = sctx.systemPrompt.section({
        name: manifest.name,
        order: 420,
        text: systemPromptText
      });
      return function () {
        if (typeof disposeSection === "function") {
          disposeSection();
        }
      };
    }, "spec-test-gate: system prompt");
  });
}

export { apply, inject, name };
