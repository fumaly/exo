import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const r = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      // The published package resolves through package.json exports (dist/).
      // Inside this repository, tests and tooling resolve the same names to
      // source so the workspace works before a release bundle is built.
      { find: '@fumaly/exo/jsx-dev-runtime', replacement: r('./src/jsx-dev-runtime.ts') },
      { find: '@fumaly/exo/jsx-runtime', replacement: r('./src/jsx-runtime.ts') },
      { find: '@fumaly/exo/server', replacement: r('./src/server.ts') },
      { find: '@fumaly/exo/router', replacement: r('./src/router.ts') },
      { find: '@fumaly/exo/client', replacement: r('./src/client.ts') },
      { find: '@fumaly/exo/actions', replacement: r('./src/actions.ts') },
      { find: '@fumaly/exo', replacement: r('./src/index.ts') },
      { find: '@fumaly/exo-router/node', replacement: r('./packages/router/src/node.ts') },
      { find: '@fumaly/exo-jsx-runtime/dev', replacement: r('./packages/jsx-runtime/src/dev.ts') },
      { find: /^@fumaly\/exo-(.+)$/, replacement: `${r('./packages')}/$1/src/index.ts` },
      {
        find: 'create-exo-app/scaffold',
        replacement: r('./packages/create-exo-app/src/scaffold.ts'),
      },
      {
        find: 'create-exo-app/templates',
        replacement: r('./packages/create-exo-app/src/templates.ts'),
      },
      { find: 'create-exo-app', replacement: r('./packages/create-exo-app/src/index.ts') },
    ],
  },
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['packages/*/test/**/*.test.?(c|m)[jt]s?(x)'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.?(c|m)[jt]s?(x)'],
          environment: 'node',
          testTimeout: 180_000,
          hookTimeout: 300_000,
          fileParallelism: false,
          globalSetup: ['tests/integration/global-setup.ts'],
        },
      },
    ],
  },
});
