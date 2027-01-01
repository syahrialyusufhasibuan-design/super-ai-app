// Pasang hook git proyek secara otomatis agar nexus-100-source selalu sinkron.
// Dipanggil oleh npm melalui skrip "postinstall"; aman dijalankan berulang.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(resolve(root, '.githooks'))) process.exit(0);

try {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, stdio: 'ignore' });
} catch {
  // Git tidak tersedia atau folder bukan repo git — abaikan.
}
