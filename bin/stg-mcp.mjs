#!/usr/bin/env node
// Executable entrypoint for the zero-dependency STG stdio MCP server.
import { startMcpServer } from "../core/engine/mcp-server.mjs";

startMcpServer();
