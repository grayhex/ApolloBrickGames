import { expect, it } from 'vitest';
import { LcdDecay, LCD_RELAXATION_MS } from '../../src/render/lcdDecay';

it('fades from the last lit frame, refreshes on relight and clears after power loss', () => {
  const decay = new LcdDecay<number, string>();
  const active = (): number[] => {
    const out: number[] = [];
    decay.fading((_segment, opacity) => out.push(opacity));
    return out;
  };
  decay.light(1, 'cell');
  expect(active()).toEqual([]);
  decay.advance(LCD_RELAXATION_MS / 2);
  expect(active()[0]).toBeCloseTo(Math.exp(-0.5));
  decay.advance(LCD_RELAXATION_MS / 2);
  expect(active()[0]).toBeCloseTo(Math.exp(-1));
  decay.light(1, 'cell');
  expect(active()).toEqual([]);
  decay.advance(250);
  expect(active()).toEqual([]);
  decay.light(1, 'cell');
  decay.clear();
  decay.advance(16);
  expect(active()).toEqual([]);
});
