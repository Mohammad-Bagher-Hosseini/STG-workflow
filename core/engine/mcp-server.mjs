// Zero-dependency JSON-RPC 2.0 MCP server over stdio for STG PTC tools.
// Supports both newline-delimited JSON (MCP standard) and Content-Length framing.
import { loadCoreManifest } from "./config.mjs";
import { dispatchOperation, TOOL_DEFINITIONS } from "./dispatch.mjs";

const PROTOCOL_VERSION = "2024-11-05";

// Sends a JSON-RPC message using the same framing mode observed from the client.
function sendMessage(msg, useContentLength) {
  const payload = JSON.stringify(msg);
  if (useContentLength) {
    const byteLen = Buffer.byteLength(payload, "utf8");
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(`${payload}\n`);
  }
}

// Handles a single parsed JSON-RPC 2.0 request or notification.
function handleJsonRpc(msg, manifest, useContentLength) {
  if (!msg || typeof msg !== "object") {
    return;
  }
  const { id, method, params } = msg;

  // Notifications have no id and expect no response.
  if (id === undefined || id === null) {
    return;
  }

  if (method === "initialize") {
    sendMessage(
      {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion:
            (params && typeof params.protocolVersion === "string" && params.protocolVersion) ||
            PROTOCOL_VERSION,
          capabilities: {
            tools: {}
          },
          serverInfo: {
            name: "stg-workflow-mcp",
            version: manifest.version
          }
        }
      },
      useContentLength
    );
    return;
  }

  if (method === "ping") {
    sendMessage({ jsonrpc: "2.0", id, result: {} }, useContentLength);
    return;
  }

  if (method === "tools/list") {
    sendMessage(
      {
        jsonrpc: "2.0",
        id,
        result: {
          tools: TOOL_DEFINITIONS
        }
      },
      useContentLength
    );
    return;
  }

  if (method === "tools/call") {
    const toolName = params && params.name;
    const toolArgs = (params && params.arguments) || {};
    const outcome = dispatchOperation(toolName, toolArgs);
    sendMessage(
      {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(outcome)
            }
          ],
          isError: !outcome.ok && !outcome.fallbackRequired
        }
      },
      useContentLength
    );
    return;
  }

  sendMessage(
    {
      jsonrpc: "2.0",
      id,
      error: {
        code: -32601,
        message: `Method not found: ${method}`
      }
    },
    useContentLength
  );
}

// Starts the stdio MCP server loop.
export function startMcpServer() {
  const manifest = loadCoreManifest();
  let buffer = Buffer.alloc(0);
  let detectedFraming = null;

  function processBuffer() {
    while (buffer.length > 0) {
      const preview = buffer.toString("utf8", 0, Math.min(buffer.length, 64));
      if (detectedFraming === "content-length" || preview.startsWith("Content-Length:")) {
        detectedFraming = "content-length";
        const headerEnd = buffer.indexOf("\r\n\r\n");
        if (headerEnd < 0) {
          return;
        }
        const headerText = buffer.slice(0, headerEnd).toString("utf8");
        const lenMatch = headerText.match(/Content-Length:\s*(\d+)/i);
        if (!lenMatch) {
          buffer = buffer.slice(headerEnd + 4);
          continue;
        }
        const contentLen = Number(lenMatch[1]);
        const bodyStart = headerEnd + 4;
        if (buffer.length < bodyStart + contentLen) {
          return;
        }
        const bodyBuf = buffer.slice(bodyStart, bodyStart + contentLen);
        buffer = buffer.slice(bodyStart + contentLen);
        try {
          handleJsonRpc(JSON.parse(bodyBuf.toString("utf8")), manifest, true);
        } catch {
          // Ignore malformed frame safely.
        }
        continue;
      }

      const nlIdx = buffer.indexOf("\n");
      if (nlIdx < 0) {
        return;
      }
      const line = buffer.slice(0, nlIdx).toString("utf8").trim();
      buffer = buffer.slice(nlIdx + 1);
      if (!line) {
        continue;
      }
      detectedFraming = "ndjson";
      try {
        handleJsonRpc(JSON.parse(line), manifest, false);
      } catch {
        // Ignore malformed JSON line safely.
      }
    }
  }

  process.stdin.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8")]);
    processBuffer();
  });

  process.stdin.resume();
}
