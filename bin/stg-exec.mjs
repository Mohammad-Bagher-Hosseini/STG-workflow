#!/usr/bin/env node
// Executable entrypoint for STG single-shot Programmatic Tool Calling.
import { runExecCli } from "../core/engine/exec-cli.mjs";

process.exit(runExecCli(process.argv));
