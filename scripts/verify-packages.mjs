/**
 * Release verification for the two published packages:
 *   - jango-web (framework, CLI and bundled templates)
 *   - create-jango-app (standalone scaffolder)
 *
 * Run after `pnpm build`:
 *   node scripts/verify-packages.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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

function packFiles(cwd) {
  // --ignore-scripts: prepack builds log to stdout and would corrupt the JSON.
  const output = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const start = output.search(/[[{]/);
  const parsed = JSON.parse(output.slice(start, endOfJson(output, start)));
  const [entry] = Array.isArray(parsed) ? parsed : Object.values(parsed);
  if (entry === undefined) {
    throw new Error(`npm pack produced no metadata for ${cwd}`);
  }
  return { entry, files: new Set(entry.files.map((file) => file.path)) };
}

function checkPackage({ dir, name, bin, binFile, required, forbiddenPrefixes }) {
  const manifest = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
  check(manifest.name === name, `${dir}: name is ${manifest.name}, expected "${name}"`);
  check(manifest.license === 'MIT', `${dir}: license must be MIT`);
  check(
    manifest.repository?.url?.includes('github.com/fumaly/jango'),
    `${dir}: repository URL must point at github.com/fumaly/jango`,
  );
  check(manifest.engines?.node === '>=22', `${dir}: engines.node must be >=22`);
  check(manifest.bin?.[bin] === `./${binFile}`, `${dir}: bin.${bin} must be "./${binFile}"`);

  const cliFile = path.join(dir, binFile ?? '');
  check(existsSync(cliFile), `${dir}: binary is missing: ${cliFile}`);
  if (existsSync(cliFile)) {
    check((statSync(cliFile).mode & 0o111) !== 0, `${dir}: binary is not executable: ${cliFile}`);
  }

  const { entry, files } = packFiles(dir);
  check(entry.name === name, `${dir}: packed name is ${entry.name}`);
  for (const file of required) {
    check(files.has(file), `${dir}: tarball is missing ${file}`);
  }
  for (const file of files) {
    for (const prefix of forbiddenPrefixes) {
      check(!file.startsWith(prefix), `${dir}: tarball leaks ${file}`);
    }
  }
  return { manifest, fileCount: files.size };
}

const framework = checkPackage({
  dir: root,
  name: 'jango-web',
  bin: 'jango',
  binFile: 'dist/cli.js',
  required: [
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
    'dist/scaffold-templates/minimal/_gitignore',
    'dist/scaffold-templates/minimal/src/pages/index.tsx',
    'dist/scaffold-templates/dashboard/package.json',
    'dist/scaffold-templates/dashboard/src/pages/dashboard/layout.tsx',
    'dist/scaffold-templates/blog/package.json',
    'dist/scaffold-templates/blog/src/pages/blog/[slug].tsx',
    'dist/scaffold-templates/blog/src/pages/not-found.tsx',
    'dist/scaffold-templates/forms/package.json',
    'dist/scaffold-templates/forms/src/actions/feedback.ts',
    'dist/scaffold-templates/forms/src/pages/feedback.tsx',
    'README.md',
    'LICENSE',
  ],
  forbiddenPrefixes: ['packages/', 'tests/', 'templates/'],
});

const createApp = checkPackage({
  dir: path.join(root, 'packages', 'create-jango-app'),
  name: 'create-jango-app',
  bin: 'create-jango-app',
  binFile: 'dist/bin.js',
  required: [
    'dist/bin.js',
    'dist/index.js',
    'dist/index.d.ts',
    'dist/scaffold-templates/minimal/package.json',
    'dist/scaffold-templates/dashboard/package.json',
    'dist/scaffold-templates/blog/package.json',
    'dist/scaffold-templates/forms/package.json',
    'README.md',
    'LICENSE',
  ],
  forbiddenPrefixes: ['src/', 'test/', 'templates/'],
});

check(
  framework.manifest.version === createApp.manifest.version,
  `package versions differ: jango-web ${framework.manifest.version}, create-jango-app ${createApp.manifest.version}`,
);

if (problems.length > 0) {
  console.error('[verify-packages] failed:');
  for (const problem of problems) {
    console.error(`  - ${problem}`);
  }
  process.exit(1);
}

console.log(
  `[verify-packages] ok: jango-web@${framework.manifest.version} (${framework.fileCount} files), ` +
    `create-jango-app@${createApp.manifest.version} (${createApp.fileCount} files)`,
);
