/** `jango build`: production build. */
import {
  BuildFailureError,
  buildProject,
  loadProjectConfig,
  printBuildReport,
} from '@fumaly/jango-bundler';
import { ConfigError } from '@fumaly/jango-shared';

export async function runBuild(options: { outDir?: string }): Promise<void> {
  const root = process.cwd();
  const { config } = await loadProjectConfig(root, 'production', { outDir: options.outDir });
  console.log(
    `[jango] Building production bundle (${config.build.minify ? 'minified' : 'not minified'})...`,
  );
  try {
    const report = await buildProject(config);
    printBuildReport(report);
  } catch (error) {
    if (error instanceof BuildFailureError) {
      console.error(`\n${error.formattedErrors.join('\n')}\n`);
      throw new Error(`Build failed with ${error.formattedErrors.length} error(s).`);
    }
    if (error instanceof ConfigError) {
      throw error;
    }
    throw error;
  }
}
