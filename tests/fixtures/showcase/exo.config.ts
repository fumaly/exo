import { defineConfig } from '@fumaly/exo';

export default defineConfig({
  app: {
    name: 'Showcase App',
    description: 'Exercises routing, loaders, actions, forms, cookies and middleware.',
  },
  server: { port: 0, bodyLimit: 64 * 1024 },
  build: { outDir: 'dist', minify: true, sourcemap: false },
  data: { staleTime: 0 },
  security: { csp: true, allowNoOrigin: false },
});
