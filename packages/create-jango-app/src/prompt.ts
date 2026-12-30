/**
 * Minimal interactive prompts built on `node:readline/promises`.
 *
 * No dependency is used for prompts: the scaffolder must stay installable in
 * a bare `npx` environment.
 */
import { createInterface, type Interface } from 'node:readline/promises';
import type { Readable, Writable } from 'node:stream';

export class PromptCancelledError extends Error {
  constructor() {
    super('Cancelled.');
    this.name = 'PromptCancelledError';
  }
}

export interface PromptStreams {
  input: Readable;
  output: Writable;
  /** Where validation messages go (defaults to process.stderr). */
  errorOutput?: Writable;
}

export interface AskOptions {
  defaultValue?: string;
  /** Return an error message to re-ask, or null when the value is valid. */
  validate?: (value: string) => string | null;
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

export class Prompter {
  private readonly rl: Interface;
  private readonly output: Writable;
  private readonly errorOutput: Writable;
  private closed = false;

  constructor(streams: PromptStreams) {
    this.output = streams.output;
    this.errorOutput = streams.errorOutput ?? process.stderr;
    this.rl = createInterface({ input: streams.input, output: streams.output });
    // Ctrl+C / Ctrl+D abort the wizard instead of hanging.
    this.rl.on('SIGINT', () => {
      this.cancel();
    });
    this.rl.on('close', () => {
      this.closed = true;
    });
  }

  private cancel(): never {
    this.close();
    throw new PromptCancelledError();
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.rl.close();
    }
  }

  private async question(text: string): Promise<string> {
    if (this.closed) {
      throw new PromptCancelledError();
    }
    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const onClose = (): void => {
        if (!settled) {
          settled = true;
          reject(new PromptCancelledError());
        }
      };
      this.rl.once('close', onClose);
      this.rl
        .question(text)
        .then((answer) => {
          if (!settled) {
            settled = true;
            this.rl.off('close', onClose);
            resolve(answer);
          }
        })
        .catch((error: unknown) => {
          if (!settled) {
            settled = true;
            this.rl.off('close', onClose);
            reject(error);
          }
        });
    });
  }

  async ask(text: string, options: AskOptions = {}): Promise<string> {
    for (;;) {
      const suffix = options.defaultValue !== undefined ? ` (${options.defaultValue})` : '';
      const answer = (await this.question(`${text}${suffix}: `)).trim();
      if (answer === '') {
        if (options.defaultValue !== undefined) {
          return options.defaultValue;
        }
        this.errorOutput.write('A value is required.\n');
        continue;
      }
      const error = options.validate?.(answer) ?? null;
      if (error !== null) {
        this.errorOutput.write(`${error}\n`);
        continue;
      }
      return answer;
    }
  }

  async choose<T extends string>(
    text: string,
    choices: ReadonlyArray<Choice<T>>,
    defaultIndex = 0,
  ): Promise<T> {
    const lines = choices.map((choice, index) => {
      const marker = index === defaultIndex ? '❯' : ' ';
      const hint = choice.hint !== undefined ? ` - ${choice.hint}` : '';
      return `  ${marker} ${index + 1}. ${choice.label}${hint}`;
    });
    this.output.write(`${text}\n${lines.join('\n')}\n`);
    for (;;) {
      const answer = (
        await this.question(`Select 1-${choices.length} (${defaultIndex + 1}): `)
      ).trim();
      if (answer === '') {
        return (choices[defaultIndex] as Choice<T>).value;
      }
      const byNumber = Number.parseInt(answer, 10);
      if (Number.isInteger(byNumber) && byNumber >= 1 && byNumber <= choices.length) {
        return (choices[byNumber - 1] as Choice<T>).value;
      }
      const byValue = choices.find((choice) => choice.value === answer.toLowerCase());
      if (byValue !== undefined) {
        return byValue.value;
      }
      this.errorOutput.write(`Enter a number between 1 and ${choices.length}.\n`);
    }
  }

  async confirm(text: string, defaultValue: boolean): Promise<boolean> {
    const hint = defaultValue ? 'Y/n' : 'y/N';
    for (;;) {
      const answer = (await this.question(`${text} (${hint}): `)).trim().toLowerCase();
      if (answer === '') {
        return defaultValue;
      }
      if (answer === 'y' || answer === 'yes') {
        return true;
      }
      if (answer === 'n' || answer === 'no') {
        return false;
      }
      this.errorOutput.write('Answer "y" or "n".\n');
    }
  }
}
