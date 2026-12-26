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
 * set of event kinds that fired ('change', 'rename', ...). Rename events
 * are surfaced as-is; callers re-scan their trees to detect adds/removes.
 */
export function watchPaths(dirs: string[], onChange: (events: Set<string>) => void): WatchHandle {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  const pending = new Set<string>();
  let closed = false;
  const watchers: FSWatcher[] = [];

  const schedule = (event: string): void => {
    pending.add(event);
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      if (closed) {
        return;
      }
      const events = new Set(pending);
      pending.clear();
      onChange(events);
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
          schedule(event);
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
        scanDir(dir, known, schedule);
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

function scanDir(dir: string, known: Map<string, number>, onChange: (e: string) => void): void {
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
      onChange('rename');
    } else if (previous !== mtime) {
      onChange('change');
    }
    known.set(full, mtime);
  }
}
