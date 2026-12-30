/**
 * Server action discovery.
 *
 * Action modules are:
 * - every `.ts`/`.tsx` file under `src/actions/`
 * - every module under `src/` with a top-level `"use server"` directive
 *
 * Ids are derived from the project-relative path and export name, so the
 * server registry and the generated client stubs agree without sharing code.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { actionId, analyzeModule } from '@fumaly/jango-compiler';

export interface ActionExportInfo {
  name: string;
  id: string;
}

export interface ActionModuleInfo {
  /** Absolute file path. */
  file: string;
  /** Project-relative path with forward slashes. */
  relativeFile: string;
  exports: ActionExportInfo[];
}

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', '.git', '.jango', 'coverage']);

function isSourceFile(name: string): boolean {
  if (name.endsWith('.d.ts')) {
    return false;
  }
  if (/\.(test|spec)\.[jt]sx?$/.test(name)) {
    return false;
  }
  return SOURCE_EXTENSIONS.has(path.extname(name));
}

function walk(dir: string, files: string[]): void {
  let entries: import('node:fs').Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        walk(full, files);
      }
      continue;
    }
    if (entry.isFile() && isSourceFile(entry.name)) {
      files.push(full);
    }
  }
}

/** Discover action modules for a project. */
export function discoverActionModules(options: {
  root: string;
  srcDir: string;
  actionsDir?: string;
}): ActionModuleInfo[] {
  const actionsDir = options.actionsDir ?? path.join(options.srcDir, 'actions');
  const files = new Set<string>();

  if (isDirectory(actionsDir)) {
    const collected: string[] = [];
    walk(actionsDir, collected);
    for (const file of collected) {
      files.add(path.resolve(file));
    }
  }

  const allSources: string[] = [];
  walk(options.srcDir, allSources);
  for (const file of allSources) {
    const absolute = path.resolve(file);
    if (files.has(absolute)) {
      continue;
    }
    if (isInside(absolute, actionsDir)) {
      continue;
    }
    let source: string;
    try {
      source = readFileSync(absolute, 'utf8');
    } catch {
      continue;
    }
    if (!source.includes('use server')) {
      continue;
    }
    if (analyzeModule(source).hasUseServer) {
      files.add(absolute);
    }
  }

  const modules: ActionModuleInfo[] = [];
  for (const file of [...files].sort()) {
    let source: string;
    try {
      source = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const analysis = analyzeModule(source);
    const names = analysis.exports.filter((name) => name !== 'default' || analysis.hasDefault);
    if (names.length === 0) {
      continue;
    }
    const relativeFile = path.relative(options.root, file).split(path.sep).join('/');
    modules.push({
      file,
      relativeFile,
      exports: names.map((name) => ({ name, id: actionId(relativeFile, name) })),
    });
  }
  return modules;
}

function isDirectory(target: string): boolean {
  try {
    return statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function isInside(file: string, dir: string): boolean {
  const relative = path.relative(dir, file);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** Map of absolute action file -> stubs, for the client stub plugin. */
export function toActionStubMap(
  modules: ActionModuleInfo[],
): Map<string, Array<{ name: string; id: string }>> {
  const map = new Map<string, Array<{ name: string; id: string }>>();
  for (const module of modules) {
    map.set(path.resolve(module.file), module.exports);
  }
  return map;
}
