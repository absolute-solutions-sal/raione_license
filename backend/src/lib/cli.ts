import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { Password } from './schemas.js';

/** Parses `--key value` / `--flag` style arguments. */
export function parseArgs(argv: string[]): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

/** Reads a line from the terminal without echoing it. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const rlAny = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    let prompted = false;
    rlAny._writeToOutput = (s: string) => {
      if (!prompted) {
        rlAny.output.write(s);
        prompted = true;
      }
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

/** A strong random password: 24 characters from an unambiguous alphabet (~140 bits). */
export function generatePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%*-_';
  const bytes = randomBytes(24);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/**
 * Gets a new password: generated with --generate, otherwise typed twice at a
 * hidden prompt. Passwords are never accepted as command-line arguments,
 * where they would end up in shell history and process listings.
 */
export async function obtainPassword(args: Record<string, string | true>): Promise<{ password: string; generated: boolean }> {
  if (args.generate) return { password: generatePassword(), generated: true };
  if (!process.stdin.isTTY) {
    throw new Error('No terminal available for a password prompt. Re-run with --generate to create a random password.');
  }
  const first = await promptHidden('New password (min 12 chars): ');
  const check = Password.safeParse(first);
  if (!check.success) throw new Error(check.error.issues[0]!.message);
  const second = await promptHidden('Repeat password: ');
  if (first !== second) throw new Error('Passwords do not match');
  return { password: first, generated: false };
}
