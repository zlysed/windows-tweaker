import type { PowerPlan } from '../../shared/api.ts';
import type { Runner } from './exec.ts';

const KNOWN: Record<string, string> = {
  '381b4222-f694-41f0-9685-ff5bb260df2e': 'Balanced',
  '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c': 'High performance',
  'a1841308-3541-4fab-bc81-f71556f20b4a': 'Power saver',
  'e9a42b02-d5df-448d-aa00-03f14749eb61': 'Ultimate performance'
};

const OEM: Record<number, string> = { 0x84: 'ä', 0x94: 'ö', 0x81: 'ü', 0x8e: 'Ä', 0x99: 'Ö', 0x9a: 'Ü', 0xe1: 'ß', 0x82: 'é' };

function decodeConsole(bytes: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return Array.from(bytes, (b) => (b < 128 ? String.fromCharCode(b) : (OEM[b] ?? '?'))).join('');
  }
}

export function parsePlans(output: string): PowerPlan[] {
  const plans: PowerPlan[] = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\s+\((.*)\)\s*(\*)?/i.exec(line);
    if (!match) continue;
    const guid = match[1]!.toLowerCase();
    plans.push({ guid, name: KNOWN[guid] ?? match[2]!, active: match[3] === '*' });
  }
  return plans;
}

export async function listPlans(run: Runner): Promise<PowerPlan[]> {
  const result = await run('powercfg.exe', ['/list']);
  if (result.code !== 0) throw new Error('Windows did not return the list of power plans.');
  return parsePlans(decodeConsole(result.stdout));
}

export async function activatePlan(run: Runner, guid: string): Promise<void> {
  const result = await run('powercfg.exe', ['/setactive', guid]);
  if (result.code !== 0) throw new Error('Windows could not switch the power plan.');
}
