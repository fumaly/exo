/** Terminal-friendly formatting of esbuild diagnostics. */

export interface LocatedError {
  message: string;
  file?: string;
  line?: number;
  column?: number;
}

export function supportsColor(): boolean {
  return process.stdout.isTTY === true && process.env.NO_COLOR === undefined;
}

function ansi(code: string, text: string): string {
  return supportsColor() ? `\u001b[${code}m${text}\u001b[0m` : text;
}

/** Render a build error with an optional code frame for the terminal. */
export function formatBuildError(
  error: LocatedError & { lineText?: string },
  title = 'Build failed',
): string {
  const location =
    error.file !== undefined ? `${error.file}:${error.line ?? '?'}:${error.column ?? '?'}` : '';
  const header = `${ansi('31', '✖')} ${title}${location ? ansi('90', `  ${location}`) : ''}`;
  const lines: string[] = [header, `  ${error.message}`];
  if (error.lineText !== undefined && error.line !== undefined) {
    const prefix = `  ${error.line} | `;
    lines.push(`${ansi('90', prefix)}${error.lineText}`);
    if (error.column !== undefined) {
      const pad = ' '.repeat(Math.max(0, error.column - 1));
      lines.push(`${' '.repeat(prefix.length)}${ansi('32', `${pad}^`)}`);
    }
  }
  return lines.join('\n');
}

/** Convert esbuild diagnostics into formatted message strings. */
export function formatEsbuildMessages(
  messages: Array<{
    text: string;
    location?: { file: string; line: number; column: number; lineText?: string } | null;
  }>,
  title = 'Build failed',
): string[] {
  return messages.map((message) =>
    formatBuildError(
      {
        message: message.text,
        file: message.location?.file,
        line: message.location?.line,
        column: message.location?.column,
        lineText: message.location?.lineText,
      },
      title,
    ),
  );
}
