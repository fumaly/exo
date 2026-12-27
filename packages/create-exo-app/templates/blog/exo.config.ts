import { defineConfig } from '@fumaly/exo';

export default defineConfig({
  app: {
    name: '__EXO_APP_TITLE__',
    description: 'A blog powered by exo loaders and dynamic routes.',
  },
  dev: { port: 3000 },
  server: { port: 3000 },
});
