// PreToolUse: block edits to secrets, lockfiles and applied migrations. Exit 2 blocks the tool call.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path ?? '';
const name = basename(file);

let reason;
if (/^\.env(\..+)?$/.test(name) && name !== '.env.example') {
  reason = 'Environment files hold secrets. Edit .env.example and ask the owner to set the real value.';
} else if (name === 'package-lock.json') {
  reason = 'Change dependencies with npm, not by editing the lockfile.';
} else if (/\/migrations\/.+\/migration\.sql$/.test(file)) {
  reason = 'Migrations are append-only. Create a new migration instead.';
}

if (reason) {
  console.error(`Blocked ${name}: ${reason}`);
  process.exit(2);
}
