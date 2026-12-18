// Unified operation router with STG_EXEC_MODE kill-switch, Scope Guard,
// MCP tool definitions, and metadata-only local beta trace logging.
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  applyConfigOverride,
  inspectProjectState,
  isStgWorkflowRepo,
  loadCoreManifest,
  loadEffectiveConfig,
  syncProjectState
} from "./config.mjs";
import { discoverProjectStack } from "./discovery.mjs";
import { checkGate } from "./gates.mjs";
import { runMutationBatch } from "./mutator.mjs";
import {
  extractTaskPayload,
  getNextPendingTask,
  listEpics,
  updateTaskRow
} from "./queue.mjs";
import { parseManualReport, runLayerVerification } from "./runner.mjs";

// Canonical MCP and CLI tool definitions for STG Programmatic Tool Calling.
export const TOOL_DEFINITIONS = [
  {
    name: "stg_project_state",
    description:
      "Inspect effective STG config (resolving override-only inheritance, preset drift, epics, and health), apply minimal .env overrides with dry-run preview, or run non-destructive schema migration.",
    inputSchema: {
      type: "object",
      properties: {
        projectDir: { type: "string", description: "Absolute or relative target project directory (defaults to cwd)." },
        action: { type: "string", enum: ["inspect", "apply_override", "migrate"], default: "inspect" },
        target: { type: "string", enum: ["stack", "l1", "l2", "l3"] },
        set: { type: "object", additionalProperties: { type: "string" } },
        unset: { type: "array", items: { type: "string" } },
        dryRun: { type: "boolean", default: false },
        force: { type: "boolean", default: false }
      }
    }
  },
  {
    name: "stg_discover_stack",
    description:
      "Single-pass read-only discovery of project languages, test frameworks, and candidate L1/L2/L3/build/lint commands for /stg-init Quickstart.",
    inputSchema: {
      type: "object",
      properties: {
        projectDir: { type: "string", description: "Target project directory (defaults to cwd)." }
      }
    }
  },
  {
    name: "stg_queue_ops",
    description:
      "Read, extract isolated single-task payloads, find next pending tasks, or atomically update task rows in .agents/stg/<slug>/task_queue.md.",
    inputSchema: {
      type: "object",
      required: ["op"],
      properties: {
        projectDir: { type: "string" },
        epic: { type: "string" },
        op: { type: "string", enum: ["list_epics", "next_pending", "extract_task", "update_status"] },
        phase: { type: "string", enum: ["test", "implement"] },
        role: { type: "string", enum: ["test-author", "implementer"] },
        taskId: { type: "string" },
        updates: { type: "object", additionalProperties: { type: "string" } },
        stagedTestFiles: { type: "array", items: { type: "string" } },
        touchedProductionFiles: { type: "array", items: { type: "string" } }
      }
    }
  },
  {
    name: "stg_check_gate",
    description:
      "Run deterministic STG hard gates: active_layers_red (Phase 3 precondition), frozen_tests (git diff guard), or comment_policy (standalone-line comment check).",
    inputSchema: {
      type: "object",
      required: ["gate"],
      properties: {
        projectDir: { type: "string" },
        gate: { type: "string", enum: ["active_layers_red", "frozen_tests", "comment_policy"] },
        epic: { type: "string" },
        taskId: { type: "string" },
        reviewMode: { type: "string", enum: ["gated", "no-review"] },
        files: { type: "array", items: { type: "string" } },
        extraFrozenFiles: { type: "array", items: { type: "string" } }
      }
    }
  },
  {
    name: "stg_verify_layers",
    description:
      "Execute build/lint and active test layer lifecycles (ENV_UP -> HEALTHCHECK -> PREPARE -> CMD -> guaranteed ENV_DOWN), redact secrets, filter noisy logs, and map failures to T-[N].",
    inputSchema: {
      type: "object",
      properties: {
        projectDir: { type: "string" },
        epic: { type: "string" },
        phase: { type: "string", enum: ["red", "green"], default: "green" },
        layers: { type: "array", items: { type: "string" } },
        timingFilter: { type: "string", enum: ["all", "per-task", "end-of-phase"], default: "all" },
        includeShared: { type: "boolean", default: true },
        timeoutMs: { type: "number" }
      }
    }
  },
  {
    name: "stg_parse_report",
    description:
      "Classify and map user-pasted terminal output for layers configured with L*_REPORT_MODE=terminal-manual.",
    inputSchema: {
      type: "object",
      required: ["rawOutput"],
      properties: {
        rawOutput: { type: "string" },
        phase: { type: "string", enum: ["red", "green"], default: "green" },
        exitCode: { type: "number", default: 1 },
        externalDeps: { type: "string", enum: ["mocked", "live", "mixed"], default: "mocked" }
      }
    }
  },
  {
    name: "stg_mutation_batch",
    description:
      "Execute Phase 4 mutation audit batch (external MUTATION_CMD or semantic patches) with byte-exact working-tree snapshot restoration and L3_ALLOW_MUTATION_AUDIT enforcement.",
    inputSchema: {
      type: "object",
      properties: {
        projectDir: { type: "string" },
        epic: { type: "string" },
        mode: { type: "string", enum: ["patches", "cmd"], default: "patches" },
        patches: {
          type: "array",
          items: {
            type: "object",
            required: ["file", "find", "replace"],
            properties: {
              id: { type: "string" },
              invariant: { type: "string" },
              file: { type: "string" },
              find: { type: "string" },
              replace: { type: "string" }
            }
          }
        },
        timeoutMs: { type: "number" }
      }
    }
  }
];

// Appends a metadata-only execution trace entry under .agents/stg/reports/beta-trace.jsonl.
function recordBetaTrace(projectDir, manifest, entry) {
  try {
    if (isStgWorkflowRepo(projectDir)) {
      return;
    }
    const stgDir = resolve(projectDir, manifest.stateDir);
    if (!existsSync(stgDir)) {
      return;
    }
    const tracePath = resolve(projectDir, manifest.reportsDir, "beta-trace.jsonl");
    mkdirSync(dirname(tracePath), { recursive: true });
    appendFileSync(tracePath, JSON.stringify(entry) + "\n", "utf8");
  } catch {
    // Tracing must never break workflow execution.
  }
}

// Executes a canonical STG PTC operation and returns a structured envelope.
export function dispatchOperation(operation, rawInput) {
  const startedAt = Date.now();
  const input = rawInput && typeof rawInput === "object" ? rawInput : {};
  const projectDir = resolve(input.projectDir || process.cwd());
  const manifest = loadCoreManifest();

  let execMode = "auto";
  try {
    if (!isStgWorkflowRepo(projectDir)) {
      const cfg = loadEffectiveConfig(projectDir, manifest);
      execMode = (cfg.effectiveStack.get("STG_EXEC_MODE") || "auto").trim().toLowerCase();
    }
  } catch {
    execMode = "auto";
  }

  // Honor kill-switch unless caller is explicitly inspecting or updating config via stg_project_state.
  const allowDuringKillSwitch =
    operation === "stg_project_state" && (input.action === "inspect" || input.action === "apply_override");
  if (execMode === "direct-tools" && !allowDuringKillSwitch) {
    const fallbackResult = {
      ok: false,
      operation,
      fallbackRequired: true,
      execMode,
      reason:
        "STG_EXEC_MODE is set to 'direct-tools' (kill-switch active). Fall back to native harness tools."
    };
    recordBetaTrace(projectDir, manifest, {
      ts: new Date().toISOString(),
      operation,
      status: "fallback",
      execMode,
      durationMs: Date.now() - startedAt
    });
    return fallbackResult;
  }

  try {
    let data;
    if (operation === "stg_project_state") {
      const action = input.action || "inspect";
      if (action === "inspect") {
        const state = inspectProjectState(projectDir, manifest);
        state.epics = state.isStgWorkflowRepo ? [] : listEpics(projectDir, manifest);
        data = state;
      } else if (action === "apply_override") {
        data = applyConfigOverride(projectDir, input, manifest);
      } else if (action === "migrate") {
        data = {
          results: syncProjectState(projectDir, {
            force: Boolean(input.force),
            checkOnly: Boolean(input.dryRun),
            manifest
          })
        };
      } else {
        throw new Error(`Unsupported stg_project_state action '${action}'.`);
      }
    } else if (operation === "stg_discover_stack") {
      data = discoverProjectStack(projectDir);
    } else if (operation === "stg_queue_ops") {
      const op = input.op;
      if (op === "list_epics") {
        data = { epics: listEpics(projectDir, manifest) };
      } else if (op === "next_pending") {
        data = getNextPendingTask(projectDir, { ...input, manifest });
      } else if (op === "extract_task") {
        data = extractTaskPayload(projectDir, { ...input, manifest });
      } else if (op === "update_status") {
        data = updateTaskRow(projectDir, { ...input, manifest });
      } else {
        throw new Error(`Unsupported stg_queue_ops op '${op}'.`);
      }
    } else if (operation === "stg_check_gate") {
      data = checkGate(projectDir, { ...input, manifest });
    } else if (operation === "stg_verify_layers") {
      data = runLayerVerification(projectDir, { ...input, manifest });
    } else if (operation === "stg_parse_report") {
      data = parseManualReport(input.rawOutput || "", input);
    } else if (operation === "stg_mutation_batch") {
      data = runMutationBatch(projectDir, { ...input, manifest });
    } else {
      throw new Error(`Unknown STG operation '${operation}'.`);
    }

    const durationMs = Date.now() - startedAt;
    recordBetaTrace(projectDir, manifest, {
      ts: new Date().toISOString(),
      operation,
      status: "ok",
      execMode,
      durationMs
    });

    return {
      ok: true,
      operation,
      version: manifest.version,
      execMode,
      durationMs,
      data
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : String(err);
    recordBetaTrace(projectDir, manifest, {
      ts: new Date().toISOString(),
      operation,
      status: "error",
      execMode,
      durationMs,
      error: message.slice(0, 200)
    });
    return {
      ok: false,
      operation,
      version: manifest.version,
      execMode,
      durationMs,
      error: message
    };
  }
}
