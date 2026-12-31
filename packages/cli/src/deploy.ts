/** `jango deploy`: build and emit the artifacts for a hosting platform. */
import {
  buildProject,
  deployProject,
  detectPlatform,
  getAdapter,
  loadProjectConfig,
  printBuildReport,
  printDeployResult,
} from '@fumaly/jango-bundler';
import { DEPLOY_TARGETS, type DeployTarget } from '@fumaly/jango-shared';
import { parseDeployTarget } from './build';

export interface DeployOptions {
  target?: string;
}

export async function runDeploy(options: DeployOptions): Promise<void> {
  const root = process.cwd();
  const requested = options.target !== undefined ? parseDeployTarget(options.target) : undefined;
  const { config } = await loadProjectConfig(root, 'production', { deployTarget: requested });

  let target: DeployTarget | null = config.deploy.target;
  if (target === null) {
    const detected = detectPlatform();
    if (detected !== null) {
      console.log(`[jango] Detected ${detected.target} from ${detected.reason}.`);
      target = detected.target;
    }
  }
  if (target === null) {
    throw new Error(
      `No deploy target selected. Pass --target <${DEPLOY_TARGETS.join('|')}> or set deploy.target in jango.config.ts.`,
    );
  }

  const adapter = getAdapter(target);
  console.log(`[jango] Deploy target: ${adapter.label} (${adapter.description})`);

  const report = await buildProject(config);
  printBuildReport(report);

  const result = await deployProject(config, report, target);
  printDeployResult(result);
}
