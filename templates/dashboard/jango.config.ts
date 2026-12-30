import { defineConfig } from 'jango-web';

export default defineConfig({
  app: {
    name: '__JANGO_APP_TITLE__',
    description: 'An operations dashboard built with jango.',
  },
  dev: { port: 3000 },
  server: { port: 3000 },
});
