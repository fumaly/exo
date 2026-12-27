/**
 * Release verification: checks that both publishable packages agree on the
 * version and that their tarballs contain everything the docs promise.
 *
 * Run after `pnpm build` (the framework `prepack` also builds):
 *   node scripts/verify-packages.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scaffolderRoot = path.join(root, 'packages', 'create-exo-app');

const problems = [];
function check(condition, message) {
  if (!condition) {
    problems.push(message);
  }
}

/** Index just past the JSON value that starts at `start` (npm appends a filename line). */
function endOfJson(text, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === '[' || char === '{') {
      depth += 1;
    } else if (char === ']' || char === '}') {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
  }
  return text.length;
}

function packJson(cwd) {
  // `--ignore-scripts`: the framework's prepack build logs to stdout and would
  // corrupt the JSON. The build output is verified separately below.
  const output = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const start = output.search(/[[{]/);
  const parsed = JSON.parse(output.slice(start, endOfJson(output, start)));
  // npm <11 prints an array; npm 11+ prints an object keyed by package name.
  const [entry] = Array.isArray(parsed) ? parsed : Object.values(parsed);
  if (entry === undefined) {
    throw new Error(`npm pack produced no metadata for ${cwd}`);
  }
  return entry;
}

const frameworkPkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const scaffolderPkg = JSON.parse(await readFile(path.join(scaffolderRoot, 'package.json'), 'utf8'));

check(
  frameworkPkg.name === '@fumaly/exo',
  `framework package name is ${frameworkPkg.name}, expected "@fumaly/exo"`,
);
check(
  scaffolderPkg.name === 'create-exo-app',
  `scaffolder package name is ${scaffolderPkg.name}, expected "create-exo-app"`,
);
check(
  frameworkPkg.version === scaffolderPkg.version,
  `version mismatch: @fumaly/exo ${frameworkPkg.version} vs create-exo-app ${scaffolderPkg.version}`,
);
check(frameworkPkg.license === 'MIT', 'framework license must be MIT');
check(scaffolderPkg.license === 'MIT', 'scaffolder license must be MIT');
check(
  frameworkPkg.repository?.url?.includes('github.com/fumaly/exo'),
  'framework repository URL must point at github.com/fumaly/exo',
);
check(
  scaffolderPkg.repository?.url?.includes('github.com/fumaly/exo'),
  'scaffolder repository URL must point at github.com/fumaly/exo',
);
check(frameworkPkg.engines?.node === '>=22', 'framework engines.node must be >=22');
check(scaffolderPkg.engines?.node === '>=22', 'scaffolder engines.node must be >=22');
check(frameworkPkg.bin?.exo === './dist/cli.js', 'framework bin must expose exo');
check(
  scaffolderPkg.bin?.['create-exo-app'] === './dist/bin.js',
  'scaffolder bin must expose create-exo-app',
);

for (const [name, file] of [
  ['framework CLI', path.join(root, 'dist', 'cli.js')],
  ['scaffolder bin', path.join(scaffolderRoot, 'dist', 'bin.js')],
]) {
  check(existsSync(file), `${name} is missing: ${file}`);
  if (existsSync(file)) {
    const mode = statSync(file).mode;
    check((mode & 0o111) !== 0, `${name} is not executable: ${file}`);
  }
}

const frameworkFiles = new Set(packJson(root).files.map((file) => file.path));
const scaffolderFiles = new Set(packJson(scaffolderRoot).files.map((file) => file.path));

const frameworkRequired = [
  'dist/index.js',
  'dist/cli.js',
  'dist/server.js',
  'dist/router.js',
  'dist/client.js',
  'dist/actions.js',
  'dist/jsx-runtime.js',
  'dist/jsx-dev-runtime.js',
  'dist/types/src/index.d.ts',
  'dist/scaffold-templates/minimal/package.json',
  'dist/scaffold-templates/dashboard/package.json',
  'dist/scaffold-templates/blog/package.json',
  'dist/scaffold-templates/forms/package.json',
  'README.md',
  'LICENSE',
];
for (const file of frameworkRequired) {
  check(frameworkFiles.has(file), `@fumaly/exo tarball is missing ${file}`);
}

const scaffolderRequired = [
  'dist/bin.js',
  'dist/index.js',
  'dist/scaffold.js',
  'dist/templates.js',
  'dist/index.d.ts',
  'templates/minimal/package.json',
  'templates/minimal/_gitignore',
  'templates/minimal/src/pages/index.tsx',
  'templates/dashboard/src/pages/dashboard/layout.tsx',
  'templates/blog/src/pages/blog/[slug].tsx',
  'templates/blog/src/pages/not-found.tsx',
  'templates/forms/src/actions/feedback.ts',
  'templates/forms/src/pages/feedback.tsx',
  'README.md',
  'LICENSE',
];
for (const file of scaffolderRequired) {
  check(scaffolderFiles.has(file), `create-exo-app tarball is missing ${file}`);
}

for (const file of frameworkFiles) {
  check(!file.startsWith('packages/'), `@fumaly/exo tarball leaks workspace file ${file}`);
  check(!file.startsWith('tests/'), `@fumaly/exo tarball leaks test file ${file}`);
}
for (const file of scaffolderFiles) {
  check(!file.startsWith('test/'), `create-exo-app tarball leaks test file ${file}`);
  check(!file.startsWith('src/'), `create-exo-app tarball leaks TypeScript sources (${file})`);
}

if (problems.length > 0) {
  console.error('[verify-packages] failed:');
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  process.exit(1);
}

console.log(
  `[verify-packages] ok: @fumaly/exo@${frameworkPkg.version} (${frameworkFiles.size} files), ` +
    `create-exo-app@${scaffolderPkg.version} (${scaffolderFiles.size} files)`,
);
