import { createHash } from 'node:crypto';

/**
 * Stable server action id: a truncated SHA-1 over the project-relative module
 * path and export name. Deterministic across machines and builds, and reveals
 * nothing about the implementation.
 */
export function actionId(relativeFile: string, exportName: string): string {
  return createHash('sha1')
    .update(`${relativeFile.split('\\').join('/')}\u0000${exportName}`)
    .digest('hex')
    .slice(0, 16);
}
