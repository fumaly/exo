/** Dependency installation for `jango create --install`. */
import { spawn } from 'node:child_process';

export type PackageManager = 'pnpm' | 'npm' | 'yarn';

export async function detectPackageManager(): Promise<PackageManager> {
  // JANGO_PKG_MANAGER overrides detection; otherwise prefer pnpm, then npm.
  const override = process.env.JANGO_PKG_MANAGER;
  if (override === 'pnpm' || override === 'npm' || override === 'yarn') {
    return override;
  }
  if (await commandExists('pnpm')) {
    return 'pnpm';
  }
  return 'npm';
}

export function installDependencies(cwd: string, pm: PackageManager): Promise<void> {
  const command = pm === 'npm' ? 'npm install' : pm === 'pnpm' ? 'pnpm install' : 'yarn install';
  const [bin, ...rest] = command.split(' ');
  console.log(`Installing dependencies with ${command}...`);
  return new Promise((resolve, reject) => {
    const child = spawn(bin ?? 'npm', rest, { cwd, stdio: 'inherit' });
    child.on('exit', (code) => {
      if (code === 0) {
        console.log('Dependencies installed.');
        resolve();
      } else {
        reject(new Error(`${command} exited with code ${code}.`));
      }
    });
    child.on('error', (error) => {
      reject(new Error(`Failed to run ${command}: ${error.message}`));
    });
  });
}

function commandExists(bin: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(bin, ['--version'], { stdio: 'ignore' });
    child.on('exit', (code) => {
      resolve(code === 0);
    });
    child.on('error', () => {
      resolve(false);
    });
  });
}
