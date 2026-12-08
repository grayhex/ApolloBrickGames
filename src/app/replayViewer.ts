import { h } from './dom';
import { onLangChange, t } from './i18n';

interface Playback {
  step(): boolean;
  tickHz: number;
}

export class ReplayViewer {
  private readonly panel = h('div', { class: 'replay-viewer', hidden: '' });
  private readonly status = h('span', { role: 'status' });
  private readonly speed = h('select', {},
    ...[1, 2, 4].map(n => h('option', { value: String(n) }, `${n}x`)));
  private readonly close = h('button', { type: 'button', class: 'btn' });
  private playback: Playback | null = null;
  private previous: number | null = null;
  private elapsed = 0;

  private readonly onExit: () => void;
  constructor(area: HTMLElement, toy: HTMLElement, signal: AbortSignal, onExit: () => void) {
    this.onExit = onExit;
    this.panel.append(this.status, this.speed, this.close);
    area.append(this.panel);
    const relabel = (): void => {
      this.status.textContent = t('replay.watching');
      this.speed.setAttribute('aria-label', t('replay.speed'));
      this.close.textContent = t('common.close');
    };
    relabel();
    onLangChange(relabel, signal);
    this.close.addEventListener('click', () => this.stop(), { signal });
    window.addEventListener('keydown', event => {
      if (!this.active || event.key === 'Tab' || (event.key !== 'Escape' && this.panel.contains(event.target as Node))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.stop();
    }, { capture: true, signal });
    let dismissButton: Element | null = null;
    window.addEventListener('pointerdown', event => {
      dismissButton = null;
      if (!this.active || !(event.target instanceof Element) || this.panel.contains(event.target)) return;
      const button = event.target.closest('button');
      if (!button || (!toy.contains(button) && !button.hasAttribute('data-remote'))) return;
      dismissButton = button;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.stop();
    }, { capture: true, signal });
    window.addEventListener('click', event => {
      if (dismissButton && event.target instanceof Node && dismissButton.contains(event.target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      dismissButton = null;
    }, { capture: true, signal });
    signal.addEventListener('abort', () => this.panel.remove(), { once: true });
  }

  get active(): boolean { return this.playback !== null; }

  start(playback: Playback): void {
    this.playback = playback;
    this.previous = null;
    this.elapsed = 0;
    this.speed.value = '1';
    this.panel.hidden = false;
  }

  frame(now: number): void {
    if (!this.playback) return;
    if (this.previous !== null) this.elapsed += Math.min(100, now - this.previous) * Number(this.speed.value);
    this.previous = now;
    const interval = 1000 / this.playback.tickHz;
    while (this.elapsed >= interval) {
      this.elapsed -= interval;
      if (!this.playback.step()) { this.stop(); break; }
    }
  }

  stop(): void {
    if (!this.playback) return;
    this.playback = null;
    this.panel.hidden = true;
    this.onExit();
  }
}
