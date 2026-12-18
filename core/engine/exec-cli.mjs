// Single-shot script runner for STG Programmatic Tool Calling.
// Accepts JSON via --input or stdin and emits compact JSON on stdout.
import { readFileSync } from "node:fs";
import { dispatchOperation, TOOL_DEFINITIONS } from "./dispatch.mjs";

// Parses CLI flags for single-shot execution.
function parseExecArgs(argv) {
  const args = argv.slice(2);
  const parsed = {
    operation: "",
    projectDir: "",
    inputJson: "",
    listTools: false
  };
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === "--list") {
      parsed.listTools = true;
    } else if (token === "--project" && args[i + 1]) {
      parsed.projectDir = args[i + 1];
      i += 1;
    } else if (token === "--input" && args[i + 1]) {
      parsed.inputJson = args[i + 1];
      i += 1;
    } else if (!parsed.operation && !token.startsWith("-")) {
      parsed.operation = token;
    }
  }
  return parsed;
}

// Reads stdin synchronously only when piped (non-TTY).
function readStdinIfPiped() {
  if (process.stdin.isTTY) {
    return "";
  }
  try {
    return readFileSync(0, "utf8").trim();
  } catch {
    return "";
  }
}

// Runs the single-shot CLI and writes a JSON envelope to stdout.
export function runExecCli(argv) {
  const opts = parseExecArgs(argv || process.argv);
  if (opts.listTools) {
    console.log(JSON.stringify({ ok: true, tools: TOOL_DEFINITIONS }, null, 2));
    return 0;
  }
  if (!opts.operation) {
    console.log(
      JSON.stringify({
        ok: false,
        error: "Missing operation. Usage: stg-exec <operation> [--project <dir>] [--input <json>]"
      })
    );
    return 1;
  }

  const rawJson = opts.inputJson || readStdinIfPiped();
  let inputObj = {};
  if (rawJson) {
    try {
      inputObj = JSON.parse(rawJson);
    } catch (err) {
      console.log(
        JSON.stringify({
          ok: false,
          operation: opts.operation,
          error: `Invalid JSON input: ${err instanceof Error ? err.message : String(err)}`
        })
      );
      return 1;
    }
  }
  if (opts.projectDir && !inputObj.projectDir) {
    inputObj.projectDir = opts.projectDir;
  }

  const result = dispatchOperation(opts.operation, inputObj);
  console.log(JSON.stringify(result));
  return result.ok ? 0 : 1;
}
