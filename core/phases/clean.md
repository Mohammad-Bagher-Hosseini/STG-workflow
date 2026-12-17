# Phase: Clean (`/stg-clean`)

Safely remove STG project state under `.agents/stg/` in the CURRENT target project directory.

## Syntax

```text
/stg-clean [--epic <slug> | --mode <name> | --reports | --all]
```

## Scope Guard

- Run ONLY inside a target project repository, never inside `STG-workflow`.
- Touch ONLY files under `.agents/stg/`.
- NEVER touch plugin files, `AGENTS.md`, source code, or test files.

## Targets

- No args: `.agents/stg/stack.env` and `.agents/stg/layers/`
- `--epic <slug>`: `.agents/stg/<slug>/`
- `--mode <name>`: `.agents/stg/modes/<name>.env`
- `--reports`: `.agents/stg/reports/`
- `--all`: the entire `.agents/stg/` directory

## Steps

1. Inspect the scoped target inside `.agents/stg/` and print exactly what will be removed (file contents for single files, directory listing for folders).
2. If the target does not exist, report that cleanly and stop without error.
3. **HALT** and ask the user for explicit confirmation (via `UI.AskInteractive` when available, or yes/no text prompt) before deleting anything.
4. Only after explicit confirmation, delete the exact scoped target and confirm what was removed.
