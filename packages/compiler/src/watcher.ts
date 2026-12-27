/**
 * File watching with a recursive fs.watch implementation and an automatic
 * polling fallback for platforms that do not support recursive watching.
 */
import { type FSWatcher, readdirSync, statSync, watch } from 'node:fs';

export interface WatchHandle {
  close(): void;
}

/**
 * Watch directories for changes. `onChange` is debounced and receives the
 * set of event kinds that fired ('change', 'rename', ...) and the set of
 * changed file paths (best effort; directory-level events may be empty).
 */
export function watchPaths(
  dirs: string[],
  onChange: (events: Set<string>, files: Set<string>) => void,
): WatchHandle {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  const pending = new Set<string>();
  const changedFiles = new Set<string>();
  let closed = false;
  const watchers: FSWatcher[] = [];

  const schedule = (event: string, file?: string): void => {
    pending.add(event);
    if (file !== undefined && file !== '') {
      changedFiles.add(file);
    }
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      if (closed) {
        return;
      }
      const events = new Set(pending);
      const files = new Set(changedFiles);
      pending.clear();
      changedFiles.clear();
      onChange(events, files);
    }, 80);
  };

  let recursiveWorks = false;
  for (const dir of dirs) {
    try {
      const watcher = watch(
        dir,
        { recursive: true },
        (event: string, filename: string | Buffer | null) => {
          const name = typeof filename === 'string' ? filename : '';
          if (name.includes('node_modules') || name.split(/[\\/]/)[0]?.startsWith('.')) {
            return;
          }
          schedule(event, name);
        },
      );
      watcher.on('error', () => {
        /* watcher-level failures fall back via the polling path */
      });
      watchers.push(watcher);
      recursiveWorks = true;
    } catch {
      recursiveWorks = false;
      break;
    }
  }

  if (!recursiveWorks) {
    // Polling fallback: stat the tree once per second and report changes.
    const known = new Map<string, number>();
    const poll = (): void => {
      if (closed) {
        return;
      }
      for (const dir of dirs) {
        scanDir(dir, known, (event, file) => schedule(event, file));
      }
      pollTimer = setTimeout(poll, 1000);
    };
    poll();
  }

  return {
    close() {
      closed = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
      if (pollTimer !== null) {
        clearTimeout(pollTimer);
      }
      for (const watcher of watchers) {
        watcher.close();
      }
    },
  };
}

function scanDir(
  dir: string,
  known: Map<string, number>,
  onChange: (event: string, file: string) => void,
): void {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry.startsWith('.')) {
      continue;
    }
    const full = `${dir}/${entry}`;
    let mtime: number;
    try {
      mtime = statSync(full).mtimeMs;
    } catch {
      continue;
    }
    const previous = known.get(full);
    if (previous === undefined) {
      onChange('rename', full);
    } else if (previous !== mtime) {
      onChange('change', full);
    }
    known.set(full, mtime);
  }
}
