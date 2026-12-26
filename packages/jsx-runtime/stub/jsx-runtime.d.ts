/**
 * Repository typecheck entry for the "@fumaly/exo/jsx-runtime" subpath.
 *
 * TypeScript's JSX namespace resolution only consults declaration-file
 * modules, so `tsconfig.json` paths map the subpath here during development.
 * The published package provides the same types through dist/types.
 */
export { type ElementType, Fragment, jsx, jsxs } from '../src/index';
export type { JSX } from '../src/jsx-types';
