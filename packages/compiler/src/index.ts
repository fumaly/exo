export { actionId } from './actions';
export {
  analyzeModule,
  findExportedDeclarations,
  findExportLists,
  generateActionStub,
  type ModuleAnalysis,
  maskSource,
  removeUnusedImports,
  stripExports,
  stripServerOnlyExports,
} from './analysis';
export { formatBuildError, formatEsbuildMessages, type LocatedError } from './errors';
export {
  type ActionStub,
  type ActionStubMap,
  serverActionStubPlugin,
  serverOnlyGuardPlugin,
  stripServerExportsPlugin,
  virtualEntryPlugin,
} from './plugins';
export {
  baseTransformOptions,
  type EsbuildLoader,
  JSX_IMPORT_SOURCE,
  loaderForExtension,
  type TransformResult,
  type TransformSourceOptions,
  transformSource,
} from './transform';
export { type WatchHandle, watchPaths } from './watcher';
