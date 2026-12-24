import type { ActionResult, TweakState, WindowsOverview } from '../../shared/api.ts';
import { bridge } from '../store.ts';
import { $, $$, h, toast, toggle } from '../ui/dom.ts';
import { renderActiveTweaks } from './dashboard.ts';

let busy = false;

async function act(action: () => Promise<ActionResult>): Promise<void> {
  if (busy) return;
  busy = true;
  $('#page-tweaks').classList.add('busy');
  try {
    const result = await action();
    if (!result.cancelled) toast(result.message, !result.ok);
  } catch (error) {
    console.error(error);
    toast('The action failed.', true);
  } finally {
    await refreshTweaks();
    busy = false;
    $('#page-tweaks').classList.remove('busy');
  }
}

function row(title: string, detail: string, ...controls: Node[]): HTMLElement {
  const text = h('div', 'setting-text', h('strong', '', title), h('small', '', detail));
  text.title = detail;
  return h('div', 'setting-row', text, h('div', 'row-controls', ...controls));
}

function restoreButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = h('button', 'text-button', 'Restore');
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

function tweakRow(tweak: TweakState): HTMLElement {
  const controls: Node[] = [];
  if (tweak.changed) controls.push(restoreButton(`Restore ${tweak.title}`, () => void act(() => bridge.restoreTweak(tweak.id))));
  controls.push(toggle(tweak.enabled, tweak.title, (on) => void act(() => bridge.setTweak(tweak.id, on)), !tweak.available));
  const detail = tweak.available ? `${tweak.description} ${tweak.applies}.` : `${tweak.description} Requires Windows 11.`;
  return row(tweak.title, detail, ...controls);
}

function render(overview: WindowsOverview): void {
  $('#tweaks-unsupported').hidden = overview.supported;
  const errors = $('#tweaks-errors');
  errors.hidden = overview.errors.length === 0;
  errors.textContent = overview.errors.join(' ');

  for (const group of ['appearance', 'comfort'] as const) {
    $(`#tweaks-${group}`).replaceChildren(...overview.tweaks.filter((t) => t.group === group).map(tweakRow));
  }

  const startup = $('#startup-list');
  startup.replaceChildren(...overview.startup.map((entry) => {
    const element = row(entry.name, `${entry.source} · ${entry.command}`,
      ...(entry.changed ? [h('em', 'tag accent', 'Changed here')] : []),
      toggle(entry.enabled, `Start ${entry.name} with Windows`, (on) => void act(() => bridge.setStartupEntry(entry.id, on)), !entry.manageable));
    return element;
  }));
  if (!overview.startup.length) startup.append(h('p', 'empty', overview.supported ? 'No startup entries found.' : 'Not available.'));

  const plans = $('#power-list');
  plans.replaceChildren(...overview.plans.map((plan) => {
    const button = h('button', plan.active ? 'chip active' : 'chip', plan.name);
    button.setAttribute('aria-pressed', String(plan.active));
    button.addEventListener('click', () => void act(() => bridge.setPowerPlan(plan.guid)));
    return button;
  }));
  if (!overview.plans.length) plans.append(h('p', 'empty', 'No power plans available.'));

  const changed = overview.powerChanged || [...overview.tweaks, ...overview.startup].some((item) => item.changed);
  $<HTMLButtonElement>('#restore-all').disabled = !changed;
  renderActiveTweaks(overview);
}

export async function refreshTweaks(): Promise<void> {
  render(await bridge.getWindowsOverview());
}

export function initTweaks(): void {
  $('#restore-all').addEventListener('click', () => void act(() => bridge.restoreAll()));
  $('#refresh-tweaks').addEventListener('click', () => void refreshTweaks());
  for (const button of $$<HTMLButtonElement>('[data-shortcut]')) {
    button.addEventListener('click', async () => {
      const result = await bridge.openShortcut(button.dataset.shortcut!);
      toast(result.message, !result.ok);
    });
  }
}
