// PostToolUse: type-check after a backend TypeScript edit. Exit 2 shows the errors to Claude.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path ?? '';

if (/^(src|tests)\/.+\.ts$/.test(relative(root, file))) {
  const run = spawnSync('npm', ['run', '--silent', 'typecheck'], { cwd: root, encoding: 'utf8' });
  if (run.status !== 0) {
    console.error(`Type errors after editing ${relative(root, file)}:\n${run.stdout}${run.stderr}`);
    process.exit(2);
  }
}
