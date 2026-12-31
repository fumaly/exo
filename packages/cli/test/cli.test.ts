import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { VERSION } from 'create-jango-app';
import { afterAll, describe, expect, it } from 'vitest';
import { booleanFlag, numericFlag, parseArgs } from '../src/args';
import { createProject } from '../src/create';

const tempDirs: string[] = [];
afterAll(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe('parseArgs', () => {
  it('parses commands and positionals', () => {
    const parsed = parseArgs(['create', 'my-app']);
    expect(parsed.command).toBe('create');
    expect(parsed.positionals).toEqual(['my-app']);
    expect(parsed.unknownFlags).toEqual([]);
  });

  it('parses boolean flags', () => {
    const parsed = parseArgs(['dev', '--open']);
    expect(parsed.flags.get('open')).toBe(true);
  });

  it('parses value flags with a space', () => {
    const parsed = parseArgs(['dev', '--port', '4000']);
    expect(parsed.flags.get('port')).toBe('4000');
  });

  it('parses --key=value flags', () => {
    const parsed = parseArgs(['dev', '--port=4000']);
    expect(parsed.flags.get('port')).toBe('4000');
  });

  it('treats unknown flags as unknown', () => {
    const parsed = parseArgs(['dev', '--wat']);
    expect(parsed.unknownFlags).toEqual(['wat']);
  });

  it('handles --version and --help anywhere', () => {
    expect(parseArgs(['--version']).command).toBeNull();
    expect(parseArgs(['dev', '--help']).flags.has('help')).toBe(true);
  });

  it('stops positional collection after --', () => {
    const parsed = parseArgs(['create', '--', 'weird-name']);
    expect(parsed.positionals).toEqual(['weird-name']);
  });
});

describe('flag readers', () => {
  it('numericFlag parses and validates', () => {
    expect(numericFlag(new Map([['port', '3000']]), 'port')).toBe(3000);
    expect(numericFlag(new Map([['port', '3000']]), 'other')).toBeUndefined();
    expect(() => numericFlag(new Map([['port', 'nope']]), 'port')).toThrowError(
      /between 1 and 65535/,
    );
    expect(() => numericFlag(new Map([['port', '99999']]), 'port')).toThrowError(
      /between 1 and 65535/,
    );
    expect(() => numericFlag(new Map([['port', true]]), 'port')).toThrowError(
      /between 1 and 65535/,
    );
  });

  it('booleanFlag handles --no-x and defaults', () => {
    expect(booleanFlag(new Map([['open', true]]), 'open', false)).toBe(true);
    expect(booleanFlag(new Map([['no-open', true]]), 'open', true)).toBe(false);
    expect(booleanFlag(new Map([]), 'open', true)).toBe(true);
  });
});

describe('createProject', () => {
  it('creates a working project from the default template', async () => {
    const cwd = await mkdtemp(path.join(tmpdir(), 'jango-create-'));
    tempDirs.push(cwd);
    const previousCwd = process.cwd();
    process.chdir(cwd);
    try {
      const result = await createProject('my-test-app', { install: false });
      const target = result.directory;
      await expect(stat(target)).resolves.toBeTruthy();

      const pkg = JSON.parse(await readFile(path.join(target, 'package.json'), 'utf8'));
      expect(pkg.name).toBe('my-test-app');
      expect(pkg.scripts.dev).toBe('jango dev');
      expect(pkg.dependencies['jango-web']).toBe(`^${VERSION}`);

      const expectedFiles = [
        'package.json',
        'tsconfig.json',
        'jango.config.ts',
        'src/app.tsx',
        'src/app.css',
        'src/components/Counter.tsx',
        'src/pages/index.tsx',
        'src/pages/about.tsx',
        'public/favicon.svg',
        '.gitignore',
        'README.md',
      ];
      for (const file of expectedFiles) {
        const stats = await stat(path.join(target, file));
        expect(stats.isFile(), file).toBe(true);
      }

      const config = await readFile(path.join(target, 'jango.config.ts'), 'utf8');
      expect(config).toContain("'My Test App'"); // placeholder replaced

      const page = await readFile(path.join(target, 'src', 'pages', 'index.tsx'), 'utf8');
      expect(page).toContain('<h1>');
    } finally {
      process.chdir(previousCwd);
    }
  }, 30_000);

  it('rejects invalid project names', async () => {
    await expect(createProject('not a name!', { install: false })).rejects.toThrowError(
      /may only contain/,
    );
    await expect(createProject('', { install: false })).rejects.toThrowError(/cannot be empty/);
    await expect(createProject('../escape', { install: false })).rejects.toThrowError(
      /cannot contain/,
    );
  });

  it('refuses to overwrite an existing directory', async () => {
    const cwd = await mkdtemp(path.join(tmpdir(), 'jango-create-dup-'));
    tempDirs.push(cwd);
    const previousCwd = process.cwd();
    process.chdir(cwd);
    try {
      await createProject('dup-app', { install: false });
      await expect(createProject('dup-app', { install: false })).rejects.toThrowError(
        /already exists/,
      );
    } finally {
      process.chdir(previousCwd);
    }
  });
});
