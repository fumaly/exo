/** `jango build`: production build, optionally with a deployment adapter. */
import {
  BuildFailureError,
  buildProject,
  deployProject,
  getAdapter,
  loadProjectConfig,
  printBuildReport,
  printDeployResult,
} from '@fumaly/jango-bundler';
import { ConfigError, DEPLOY_TARGETS, type DeployTarget } from '@fumaly/jango-shared';

export function parseDeployTarget(value: string): DeployTarget {
  if (!DEPLOY_TARGETS.includes(value as DeployTarget)) {
    throw new Error(
      `Unknown deploy target "${value}". Available targets: ${DEPLOY_TARGETS.join(', ')}.`,
    );
  }
  return value as DeployTarget;
}

export async function runBuild(options: { outDir?: string; target?: string }): Promise<void> {
  const root = process.cwd();
  const deployTarget = options.target !== undefined ? parseDeployTarget(options.target) : undefined;
  const { config } = await loadProjectConfig(root, 'production', {
    outDir: options.outDir,
    deployTarget,
  });
  console.log(
    `[jango] Building production bundle (${config.build.minify ? 'minified' : 'not minified'})...`,
  );
  try {
    const report = await buildProject(config);
    printBuildReport(report);
    if (config.deploy.target !== null) {
      console.log(`[jango] Preparing ${getAdapter(config.deploy.target).label} output...`);
      const result = await deployProject(config, report, config.deploy.target);
      printDeployResult(result);
    }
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
