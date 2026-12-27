/** Post-build step: make the CLI entry executable. */
import { chmod } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
await chmod(path.join(dist, 'bin.js'), 0o755);
