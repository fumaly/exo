import { defineConfig } from 'jango-web';

export default defineConfig({
  app: {
    name: '__JANGO_APP_TITLE__',
    description: 'A blog powered by jango loaders and dynamic routes.',
  },
  dev: { port: 3000 },
  server: { port: 3000 },
});
