/** Terminal build reporting. */
import { formatDuration, formatSize } from '@fumaly/jango-shared';
import type { BuildReport } from './build';
import type { DeployResult } from './deploy/types';

/** Print a production build report to the terminal. */
export function printBuildReport(report: BuildReport): void {
  const js = report.outputs.filter((output) => output.kind === 'js');
  const css = report.outputs.filter((output) => output.kind === 'css');
  const assets = report.outputs.filter((output) => output.kind === 'asset');
  const copied = report.outputs.filter((output) => output.kind === 'copy');
  const pages = report.routes.filter((route) => route.kind === 'page');
  const apis = report.routes.filter((route) => route.kind === 'api');

  const totalBytes = report.outputs.reduce((total, output) => total + output.bytes, 0);

  const lines = [
    '',
    `${report.outputs.length} file(s) written to ${report.outDir}`,
    `  ${pages.length} page route(s), ${apis.length} API route(s)`,
    `  ${js.length} JS, ${css.length} CSS, ${assets.length} asset(s), ${copied.length} copied`,
    `  total ${formatSize(totalBytes)} in ${formatDuration(report.ms)}`,
    '',
  ];
  console.log(lines.join('\n'));

  for (const warning of report.warnings) {
    console.warn(warning);
  }
}

/** Print the result of a deployment adapter run. */
export function printDeployResult(result: DeployResult): void {
  const lines = [
    '',
    `${result.artifacts.length} deployment file(s) written to ${result.outputDir}`,
    ...result.notes.map((note) => `  ${note}`),
  ];
  console.log(lines.join('\n'));
  for (const warning of result.warnings) {
    console.warn(`[jango] warning: ${warning}`);
  }
  if (result.deployCommand !== null) {
    console.log(`\nNext: ${result.deployCommand}`);
  }
}

export { formatDuration, formatSize };
