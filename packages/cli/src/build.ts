/** `jango build`: production build, optionally with a deployment adapter. */
import {
  BuildFailureError,
  buildProject,
  deployProject,
  detectBuildTarget,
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

    let target = config.deploy.target;
    if (target === null) {
      const detected = detectBuildTarget();
      if (detected !== null) {
        console.log(`[jango] Detected ${detected.target} from ${detected.reason}.`);
        target = detected.target;
      }
    }

    if (target !== null) {
      if (process.env.VERCEL === '1' && target !== 'vercel') {
        console.warn(
          `[jango] warning: this build runs on Vercel but the deploy target is "${target}". ` +
            'Vercel only serves .vercel/output, so every route will return 404. ' +
            'Remove deploy.target/--target or set it to "vercel".',
        );
      }
      console.log(`[jango] Preparing ${getAdapter(target).label} output...`);
      const result = await deployProject(config, report, target);
      // On Vercel the platform uploads the output itself once the build command exits.
      printDeployResult(
        process.env.VERCEL === '1' && result.target === 'vercel'
          ? { ...result, deployCommand: null }
          : result,
      );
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
