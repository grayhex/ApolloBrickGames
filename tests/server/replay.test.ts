import { expect, it } from 'vitest';
import { BRICK_GAMES } from '../../src/brick/games';
import { makeBrickInput, type BrickAction, type BrickGame, type BrickGameDef } from '../../src/brick/types';
import { NATIVE_MENUS } from '../../src/devices/catalog';
import { nativeDefinition } from '../../src/devices/profiles';
import { FMConsole } from '../../src/brick/fmConsole';
import { MiniConsole } from '../../src/brick/miniConsole';
import { PrinceConsole } from '../../src/brick/princeConsole';
import { miniBrickInput } from '../../src/brick/replayInput';
import { miniProfile } from '../../src/leaderboards/miniProfile';
import { Game, makeFrame, NEUTRAL_FRAME } from '../../src/core';
import { categoryFor, selection, STANDARD_START } from '../../src/leaderboards/category';
import { makeRunReplay, parseRunReplay, RunFrames, verifyScore } from '../../src/leaderboards/replay';
import { roomReplayContext } from '../../src/server/roomReplay';

const cases = [
  ...Object.entries(BRICK_GAMES),
  ...Object.values(NATIVE_MENUS).flat().filter(entry => entry.available).map(entry => [entry.entryId, nativeDefinition(entry)!] as const),
];
const actions: readonly BrickAction[] = ['left', 'right', 'up', 'down', 'rotate', 'fire'];
const sample = (game: BrickGame): unknown[] => {
  const events = [game.start()];
  for (let i = 0; i < 150; i++) {
    const button = actions[Math.floor(i / 11) % actions.length]!;
    events.push(game.step(makeBrickInput(i % 11 === 0 ? [button] : [], [button])));
  }
  return [game.phase, game.score, game.tick, game.lives, game.cells(), game.preview(), events];
};

it.each(cases)('%s repeats the same run from a seed for every mode', (_id, definition: BrickGameDef) => {
  for (let mode = 0; mode < definition.modes.length; mode++) {
    const options = { mode, level: 2, speed: 3, seed: (123 + mode) >>> 0 };
    expect(sample(definition.create(options)), `mode ${mode}`).toEqual(sample(definition.create(options)));
  }
});

it('verifies production Mario content and rejects extra ticks and uncapped RLE counts', () => {
  const ctx = roomReplayContext();
  const selected = selection({ toyId: 'mario', gameId: 'mario', mode: 0, rulesetVersion: '1', startProfile: STANDARD_START });
  const game = new Game(ctx, 5);
  const frames = new RunFrames();
  for (let i = 0; i < 15_000 && game.state.phase !== 'gameOver'; i++) {
    const frame = game.state.phase === 'ready' ? makeFrame({ pressed: ['start'] }) : NEUTRAL_FRAME;
    frames.push(frame);
    game.step(frame);
  }
  expect(game.state.phase).toBe('gameOver');
  const replay = makeRunReplay(selected, game.state.seed, frames.snapshot()!, ctx);
  expect(verifyScore(parseRunReplay(replay), roomReplayContext, categoryFor(selected), 'mario')).toBe(game.state.score);
  expect(() => parseRunReplay({ ...replay, frames: [[0, 0, 0, 999_999_999]] })).toThrow();
  expect(() => verifyScore({ ...replay, frames: [...replay.frames, [0, 0, 0, 1]] }, roomReplayContext, categoryFor(selected), 'mario')).toThrow(/after game over/);
});

it.each([
  ['minibrick', 2, MiniConsole],
  ['fm38', 1, FMConsole],
  ['prince118', 1, PrinceConsole],
] as const)('%s replays a complete physical-profile run', (toyId, index, Console) => {
  const cabinet = new Console({ seed: 17, game: index });
  cabinet.restart();
  cabinet.start();
  const variantId = String(index + 1);
  const profile = miniProfile(toyId, variantId)!;
  const selected = selection({
    toyId, profileId: toyId, variantId, gameId: profile.gameId, mode: profile.modeNumber,
    rulesetVersion: profile.rulesetVersion, startProfile: STANDARD_START,
  });
  const frames = new RunFrames();
  const frame = makeFrame({ held: ['down'] });
  for (let i = 0; i < 15_000 && cabinet.phase === 'playing'; i++) {
    frames.push(frame);
    cabinet.step(miniBrickInput(frame, toyId === 'prince118'));
  }
  expect(cabinet.phase).toBe('over');
  const replay = parseRunReplay(makeRunReplay(selected, cabinet.runSeed, frames.snapshot()!));
  expect(verifyScore(replay, roomReplayContext, categoryFor(selected), toyId)).toBe(cabinet.score);
});
