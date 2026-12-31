/**
 * Node.js server deployment.
 *
 * The production build already contains a runnable server (`dist/server/entry.js`),
 * so this adapter validates the artifacts and reports how to run them instead
 * of producing a second copy.
 */
import { access } from 'node:fs/promises';
import path from 'node:path';
import { projectPath } from './fs-utils';
import type { DeployContext, DeploymentAdapter, DeployResult } from './types';

export const nodeAdapter: DeploymentAdapter = {
  target: 'node',
  label: 'Node.js server',
  description: 'Self-hosted Node.js server (dist/server/entry.js) behind a reverse proxy.',
  async emit(context: DeployContext): Promise<DeployResult> {
    const { config, report } = context;
    const entryFile = path.resolve(config.root, config.build.outDir, 'server', 'entry.js');
    try {
      await access(entryFile);
    } catch {
      throw new Error(
        `[jango] Missing ${projectPath(config.root, entryFile)}. Run "jango build" before deploying.`,
      );
    }
    return {
      target: 'node',
      outputDir: projectPath(config.root, entryFile),
      artifacts: [
        {
          path: projectPath(config.root, entryFile),
          kind: 'function',
          bytes: 0,
        },
      ],
      notes: [
        'Run with: node dist/server/entry.js (PORT and HOST are honoured).',
        'Put a reverse proxy (nginx, Caddy, a load balancer) in front and set server.trustProxy = true so X-Forwarded-* headers are honoured.',
        'Serve dist/client from the same origin; the Node server serves it directly by default.',
        'Read your session secret (at least 32 characters) from an environment variable so signatures stay stable across restarts.',
      ],
      warnings: report.warnings,
      deployCommand: null,
      serverRendered: true,
    };
  },
};
