/**
 * Source transformation built on esbuild. jango.js owns all framework
 * behavior; esbuild is used strictly as a low-level TS/TSX -> JS
 * transpiler and bundler engine.
 */

import type { JangoMode } from '@fumaly/jango-shared';
import * as esbuild from 'esbuild';

export const JSX_IMPORT_SOURCE = 'jango.js';

export type EsbuildLoader = 'ts' | 'tsx' | 'js' | 'jsx' | 'css' | 'json';

/** Loader to use for a given file extension. */
export function loaderForExtension(ext: string): EsbuildLoader | null {
  switch (ext) {
    case '.ts':
      return 'ts';
    case '.tsx':
      return 'tsx';
    case '.mts':
      return 'ts';
    case '.js':
    case '.mjs':
      return 'js';
    case '.jsx':
      return 'jsx';
    case '.css':
      return 'css';
    case '.json':
      return 'json';
    default:
      return null;
  }
}

export interface TransformSourceOptions {
  filename: string;
  mode: JangoMode;
  platform: 'browser' | 'node';
  sourcemap?: boolean;
  target?: string;
}

export interface TransformResult {
  code: string;
  map: string | null;
}

/** Transform a single source file (TS/TSX/JSX) to JavaScript. */
export function transformSource(source: string, options: TransformSourceOptions): TransformResult {
  const ext = options.filename.slice(options.filename.lastIndexOf('.'));
  const loader = loaderForExtension(ext) ?? 'ts';
  if (loader === 'css' || loader === 'json') {
    return { code: source, map: null };
  }
  const result = esbuild.transformSync(source, {
    loader,
    jsx: 'automatic',
    jsxImportSource: JSX_IMPORT_SOURCE,
    jsxDev: options.mode === 'development',
    format: 'esm',
    target: options.target ?? 'es2022',
    sourcemap: options.sourcemap === false ? false : 'external',
    sourcefile: options.filename,
    logLevel: 'silent',
  });
  return { code: result.code, map: result.map ?? null };
}

/** Shared esbuild options for both dev and production builds. */
export function baseTransformOptions(options: {
  mode: JangoMode;
  platform: 'browser' | 'node';
  target?: string;
}): Pick<esbuild.TransformOptions, 'jsx' | 'jsxImportSource' | 'jsxDev' | 'format' | 'target'> {
  return {
    jsx: 'automatic',
    jsxImportSource: JSX_IMPORT_SOURCE,
    jsxDev: options.mode === 'development',
    format: 'esm',
    target: options.target ?? 'es2022',
  };
}
