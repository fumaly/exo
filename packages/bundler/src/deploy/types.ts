/** Shared types for the deployment adapters. */
import type { DeployTarget, ResolvedConfig } from '@fumaly/jango-shared';
import type { BuildReport } from '../build';

export interface DeployArtifact {
  /** Path relative to the project root. */
  path: string;
  kind: 'config' | 'function' | 'static' | 'manifest' | 'html';
  bytes: number;
}

export interface DeployResult {
  target: DeployTarget;
  /** Directory (relative to the project root) holding the deploy output. */
  outputDir: string;
  artifacts: DeployArtifact[];
  /** Platform-specific notes printed after a build. */
  notes: string[];
  warnings: string[];
  /** Command that publishes the emitted output, if the platform has one. */
  deployCommand: string | null;
  /** True when the adapter emitted a runtime (SSR) artifact. */
  serverRendered: boolean;
}

export interface DeployContext {
  config: ResolvedConfig;
  report: BuildReport;
  log: (message: string) => void;
}

export interface DeploymentAdapter {
  target: DeployTarget;
  label: string;
  /** One-line description used by `jango deploy --help` and diagnostics. */
  description: string;
  emit(context: DeployContext): Promise<DeployResult>;
}
