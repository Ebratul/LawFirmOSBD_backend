# Hooks

Registered in `.claude/settings.json`. Each script reads the tool call as JSON on stdin. Exit code 0 means continue; exit code 2 sends stderr back to Claude.

| Script | Event | Purpose |
|---|---|---|
| `protect-files.mjs` | Before Edit or Write | Blocks `.env*` (except `.env.example`), `package-lock.json` and existing migration SQL |
| `typecheck.mjs` | After Edit or Write | Runs `npm run typecheck` when a file in `src/` or `tests/` changes |

`protect-files.mjs` covers the Edit and Write tools only. A shell command can still change those files, so review diffs before committing.

Test a hook by hand (expect exit code 2):

```bash
echo '{"tool_input":{"file_path":"/x/.env"}}' | node .claude/hooks/protect-files.mjs; echo $?
```
