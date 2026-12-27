/**
 * @fumaly/exo/jsx-runtime — the automatic JSX runtime used by production builds.
 *
 * The JSX namespace is re-exported from the shared declaration file
 * (packages/jsx-runtime/src/jsx-types.d.ts); the release build ships it
 * inside dist/types.
 */
export { default, type ElementType, Fragment, jsx, jsxs } from '@fumaly/exo-jsx-runtime';
export type { JSX } from '../packages/jsx-runtime/src/jsx-types';
