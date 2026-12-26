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
      { find: '@fumaly/exo', replacement: r('./src/index.ts') },
      { find: '@exo-js/jsx-runtime/dev', replacement: r('./packages/jsx-runtime/src/dev.ts') },
      { find: /^@exo-js\/(.+)$/, replacement: `${r('./packages')}/$1/src/index.ts` },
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
