/** Framework version, inlined at build time from the root package.json. */
import pkg from '../../../package.json';

export const VERSION: string = pkg.version;
export const HOMEPAGE: string = pkg.homepage ?? 'https://github.com/fumaly/exo';
