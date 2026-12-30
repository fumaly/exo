import { defineConfig } from 'jango-web';

export default defineConfig({
  app: {
    name: '__JANGO_APP_TITLE__',
    description: 'A minimal jango application.',
  },
  dev: { port: 3000 },
  server: { port: 3000 },
});
