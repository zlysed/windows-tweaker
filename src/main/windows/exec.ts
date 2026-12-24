import { execFile } from 'node:child_process';
import { join } from 'node:path';

export interface RunResult {
  code: number;
  stdout: Buffer;
  stderr: Buffer;
}

export type Runner = (tool: 'reg.exe' | 'powercfg.exe', args: string[]) => Promise<RunResult>;

/** Runs a fixed System32 tool directly, never through a shell. */
export const runSystemTool: Runner = (tool, args) =>
  new Promise((resolve, reject) => {
    const file = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', tool);
    execFile(file, args, { windowsHide: true, timeout: 15000, encoding: 'buffer' }, (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') reject(new Error(`${tool} could not be run: ${error.message}`));
      else resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
