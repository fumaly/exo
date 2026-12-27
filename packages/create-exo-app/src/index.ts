/**
 * create-exo-app — the official project scaffolding tool for `@fumaly/exo`.
 *
 * ```ts
 * import { scaffoldProject } from 'create-exo-app/scaffold';
 *
 * await scaffoldProject({ projectName: 'my-app', template: 'dashboard', install: true });
 * ```
 */
export {
  type CliOptions,
  HELP_TEXT,
  isPackageManagerName,
  isTemplateName,
  PACKAGE_MANAGERS,
  type PackageManagerName,
  parseArgs,
  TEMPLATE_NAMES,
  type TemplateName,
} from './args.js';
export { runCli } from './cli.js';
export {
  isValidPackageName,
  normalizePackageName,
  toDisplayName,
  validateProjectName,
} from './names.js';
export {
  commandFor,
  detectPackageManager,
  devCommand,
  installCommand,
  installDependencies,
  isPackageManagerAvailable,
  packageManagerFromLockfile,
  packageManagerFromUserAgent,
} from './package-manager.js';
export { ScaffoldError, type ScaffoldResult, scaffoldProject } from './scaffold.js';
export { TEMPLATES, type TemplateDefinition, templateNames } from './templates.js';
export { EXO_VERSION } from './version.js';
