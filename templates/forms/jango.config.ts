import { defineConfig } from 'jango-web';

export default defineConfig({
  app: {
    name: '__JANGO_APP_TITLE__',
    description: 'Form validation examples built with jango actions.',
  },
  dev: { port: 3000 },
  server: { port: 3000 },
});
