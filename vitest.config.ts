import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const r = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      // The published package resolves through package.json exports (dist/).
      // Inside this repository, tests and tooling resolve the same names to
      // source so the workspace works before a release bundle is built.
      { find: 'jango-web/jsx-dev-runtime', replacement: r('./src/jsx-dev-runtime.ts') },
      { find: 'jango-web/jsx-runtime', replacement: r('./src/jsx-runtime.ts') },
      { find: 'jango-web/server', replacement: r('./src/server.ts') },
      { find: 'jango-web/router', replacement: r('./src/router.ts') },
      { find: 'jango-web/client', replacement: r('./src/client.ts') },
      { find: 'jango-web/actions', replacement: r('./src/actions.ts') },
      { find: 'jango-web', replacement: r('./src/index.ts') },
      { find: 'create-jango-app', replacement: r('./packages/create-jango-app/src/index.ts') },
      { find: '@fumaly/jango-router/node', replacement: r('./packages/router/src/node.ts') },
      {
        find: '@fumaly/jango-jsx-runtime/dev',
        replacement: r('./packages/jsx-runtime/src/dev.ts'),
      },
      { find: /^@fumaly\/jango-(.+)$/, replacement: `${r('./packages')}/$1/src/index.ts` },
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
