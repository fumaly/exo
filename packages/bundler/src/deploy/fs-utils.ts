/** Small filesystem helpers shared by the deployment adapters. */
import type { Dirent } from 'node:fs';
import { copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

export interface CopiedFile {
  /** Path relative to the destination root, POSIX separators. */
  relative: string;
  bytes: number;
}

/** Recursively copy a directory, returning the copied files. */
export async function copyDirectory(
  from: string,
  to: string,
  destinationRoot: string = to,
): Promise<CopiedFile[]> {
  const copied: CopiedFile[] = [];
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copied.push(...(await copyDirectory(source, target, destinationRoot)));
    } else if (entry.isFile()) {
      await copyFile(source, target);
      copied.push({
        relative: path.relative(destinationRoot, target).split(path.sep).join('/'),
        bytes: (await stat(source)).size,
      });
    }
  }
  return copied;
}

/** List every file below a directory (POSIX paths, relative to it). */
export async function listFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    let entries: Dirent[];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        await walk(path.join(dir, entry.name), relative);
      } else if (entry.isFile()) {
        files.push(relative);
      }
    }
  };
  await walk(root, '');
  return files.sort();
}

/** Remove a directory tree, ignoring a missing directory. */
export async function removeDirectory(target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
}

/** Path relative to the project root, POSIX separators. */
export function projectPath(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join('/');
}
