import { consoleEntries, type CabinetMenu } from './cabinet';
import { BRICK_GAMES } from '../brick/games';
import { h } from './dom';
import { onLangChange, t } from './i18n';
import type { ToyId, ToyModel } from './toys';

export interface ChallengeMode {
  game: number;
  variant: number;
  level: string | number;
  speed: number;
}

export function querySetting(params: URLSearchParams, key: string, min: number, max: number): number | undefined {
  const text = params.get(key);
  if (text === null || !/^\d+$/.test(text)) return undefined;
  const value = Number(text);
  return value >= min && value <= max ? value : undefined;
}

export function challengeMenu(model: ToyModel, params: URLSearchParams): CabinetMenu | undefined {
  if (!['game', 'variant', 'level', 'speed'].some(key => params.has(key))) return undefined;
  const entries = consoleEntries(model, BRICK_GAMES);
  const requested = querySetting(params, 'game', 1, entries.length);
  const game = requested === undefined ? Math.max(0, entries.findIndex(entry => model.defaultEntry ? entry.entryId === model.defaultEntry : entry.id === model.defaultGame)) : requested - 1;
  const entry = entries[game];
  const variant = querySetting(params, 'variant', 1, entry?.modes?.length ?? entry?.def?.modes.length ?? 1);
  return { game, mode: (variant ?? 1) - 1, speed: querySetting(params, 'speed', 0, 9) ?? 0, level: querySetting(params, 'level', 0, model.nativeDevice === 'e88' ? 12 : 9) ?? 0 };
}

export function mountChallengeLink(parent: HTMLElement, toy: ToyId, mode: () => ChallengeMode | null, signal: AbortSignal): void {
  const button = h('button', { type: 'button', class: 'btn challenge-link' });
  const status = h('span', { role: 'status', class: 'visually-hidden' });
  const fallback = h('input', { type: 'url', readonly: '', hidden: '' });
  const relabel = (): void => {
    button.textContent = t('challenge.copy');
    fallback.setAttribute('aria-label', t('challenge.copy'));
  };
  relabel();
  onLangChange(relabel, signal);
  button.addEventListener('click', async () => {
    const selected = mode();
    if (!selected) return;
    const url = new URL(import.meta.env.BASE_URL, location.origin);
    url.search = new URLSearchParams({
      toy, game: String(selected.game), variant: String(selected.variant), level: String(selected.level), speed: String(selected.speed),
      view: 'full', power: 'on',
    }).toString();
    try {
      await navigator.clipboard.writeText(url.href);
      fallback.hidden = true;
      status.textContent = t('challenge.copied');
    } catch {
      status.textContent = t('challenge.failed');
      fallback.value = url.href;
      fallback.hidden = false;
      fallback.select();
    }
  }, { signal });
  parent.append(button, status, fallback);
  signal.addEventListener('abort', () => { button.remove(); status.remove(); fallback.remove(); }, { once: true });
}
