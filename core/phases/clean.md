# Phase: Clean (`/stg-clean`)

Safely remove STG project state under `.agents/stg/` in the CURRENT target project directory.

## Syntax

```text
/stg-clean [--epic <slug> | --mode <name> | --reports | --all]
```

## Scope Guard

- Run ONLY inside a target project repository, never inside `STG-workflow`.
- Touch ONLY files under `.agents/stg/` (and on `--all`, optionally remove ONLY the STG-managed block `# >>> STG-WORKFLOW MANAGED START` ... `# <<< STG-WORKFLOW MANAGED END` in `.gitignore` if present — never modifying any other `.gitignore` rules).
- NEVER touch plugin files, `AGENTS.md`, source code, or test files.

## Targets

- No args: `.agents/stg/stack.env` and `.agents/stg/layers/`
- `--epic <slug>`: `.agents/stg/<slug>/`
- `--mode <name>`: `.agents/stg/modes/<name>.env`
- `--reports`: `.agents/stg/reports/`
- `--all`: the entire `.agents/stg/` directory (plus optional removal of the managed STG block in `.gitignore` if present)

## Steps

1. Inspect the scoped target inside `.agents/stg/` and print exactly what will be removed (file contents for single files, directory listing for folders). When `--all` is passed, also check whether `.gitignore` contains the managed block `# >>> STG-WORKFLOW MANAGED START` ... `# <<< STG-WORKFLOW MANAGED END` and include it in the preview.
2. If the target does not exist, report that cleanly and stop without error.
3. **HALT** and ask the user for explicit confirmation (in the user's active conversation language via `UI.AskInteractive` when available, or yes/no text prompt) before deleting anything — and on `--all`, confirm whether to also remove the managed `.gitignore` block if present.
4. Only after explicit confirmation, delete ONLY the confirmed target (and remove only the managed block lines from `.gitignore` if confirmed, leaving all other `.gitignore` rules untouched) and confirm what was removed.
