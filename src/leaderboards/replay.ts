import { miniBrickInput } from '../brick/replayInput';
import type { BrickGame } from '../brick/types';
import { isMiniToy, miniProfile } from './miniProfile';
import { createCabinet, type Cabinet } from '../app/cabinet';
import { TOYS } from '../app/toys';
import { BRICK_SEED_STRIDE } from '../brick/console';
import { BRICK_GAMES } from '../brick/games';
import { actionBit, appendReplayFrame, CORE_ACTIONS, Game, type GameContext, type InputFrame, type ReplayFrame } from '../core';
import { nativeVariant } from '../devices/catalog';
import { categoryFor, selection, type RunSelection } from './category';

export const REPLAY_BYTES = 120_000;
export const MAX_RUN_TICKS = 216_000;
const MAX_ROWS = 8000;
const START = actionBit('start');
const MATRIX_MASK = CORE_ACTIONS & ~actionBit('pause');

export interface RunReplay {
  version: 1;
  selection: RunSelection;
  level: number;
  speed: number;
  seed: number;
  frames: ReplayFrame[];
  contentVersion?: number;
  contentRulesVersion?: number;
}

export class RunFrames {
  private ticks = 0;
  private readonly frames: ReplayFrame[] = [];

  push(frame: InputFrame): void {
    this.ticks++;
    if (this.ticks <= MAX_RUN_TICKS && this.frames.length <= MAX_ROWS) appendReplayFrame(this.frames, frame);
  }

  snapshot(): ReplayFrame[] | null {
    return this.ticks <= MAX_RUN_TICKS && this.frames.length <= MAX_ROWS ? this.frames.map(row => [...row]) : null;
  }

  static restore(value: unknown, mask = CORE_ACTIONS): RunFrames {
    const out = new RunFrames();
    if (value === null) out.ticks = MAX_RUN_TICKS + 1;
    else {
      for (const row of parseFrames(value, mask, true)) {
        out.frames.push(row);
        out.ticks += row[3];
      }
    }
    return out;
  }
}

function parseFrames(value: unknown, mask: number, empty = false): ReplayFrame[] {
  if (!Array.isArray(value) || (!empty && !value.length) || value.length > MAX_ROWS) throw new Error('Invalid replay frames');
  let ticks = 0;
  for (const row of value) {
    if (!Array.isArray(row) || row.length !== 4) throw new Error('Invalid replay frame');
    const [pressed, held, released, count] = row as ReplayFrame;
    if (![pressed, held, released].every(n => Number.isSafeInteger(n) && n >= 0 && n <= mask && (n & ~mask) === 0) ||
        !Number.isSafeInteger(count) || count < 1 || (ticks += count) > MAX_RUN_TICKS) throw new Error('Invalid replay input or duration');
  }
  return value as ReplayFrame[];
}

export function parseRunReplay(value: unknown): RunReplay {
  if (!value || typeof value !== 'object') throw new Error('Replay required');
  const raw = value as Partial<RunReplay>;
  const selected = selection(raw.selection);
  const mario = selected.gameId === 'mario';
  if (raw.version !== 1 || raw.level !== (mario ? 1 : 0) || raw.speed !== 0 ||
      typeof raw.seed !== 'number' || !Number.isInteger(raw.seed) || raw.seed < 0 || raw.seed > 0xffffffff) throw new Error('Invalid replay header');
  const frames = parseFrames(raw.frames, mario ? CORE_ACTIONS : MATRIX_MASK);
  if (JSON.stringify(frames).length > REPLAY_BYTES - 1000) throw new Error('Replay too large');
  if (mario && (!Number.isSafeInteger(raw.contentVersion) || !Number.isSafeInteger(raw.contentRulesVersion))) throw new Error('Missing content version');
  return {
    version: 1, selection: selected, level: raw.level, speed: raw.speed, seed: raw.seed, frames,
    ...(mario ? { contentVersion: raw.contentVersion!, contentRulesVersion: raw.contentRulesVersion! } : {}),
  };
}

export function makeRunReplay(selected: RunSelection, seed: number, frames: ReplayFrame[], context?: GameContext): RunReplay {
  return {
    version: 1, selection: selected, level: context ? 1 : 0, speed: 0, seed: seed >>> 0, frames,
    ...(context ? { contentVersion: context.contentVersion, contentRulesVersion: context.rules.version } : {}),
  };
}

export function replayCabinet(replay: RunReplay): Cabinet {
  const selected = replay.selection;
  const model = TOYS[selected.toyId];
  const native = nativeVariant(selected.profileId ?? '', selected.variantId ?? '');
  const game = { id: selected.gameId, label: '', status: 'ready' as const, modes: [selected.mode], ...(native ? { entryId: native.entryId } : {}) };
  const cabinet = createCabinet({ ...model, games: [game], defaultGame: game.id, ...(native ? { defaultEntry: native.entryId } : {}) }, {
    seed: model.menu ? (replay.seed - BRICK_SEED_STRIDE) >>> 0 : replay.seed,
    loadHi: () => 0, defs: BRICK_GAMES, menu: { game: 0, speed: replay.speed, level: replay.level },
  });
  cabinet.selectGame(native?.entryId ?? game.id);
  cabinet.start();
  return cabinet;
}

export function replayMatrixStep(cabinet: Cabinet, frame: InputFrame): void {
  if (frame.pressed & START) (cabinet.startButton ?? cabinet.pause).call(cabinet);
  else {
    if (cabinet.phase === 'paused') cabinet.resume();
    cabinet.step(frame);
  }
}

export function* replayInputs(frames: readonly ReplayFrame[]): Generator<InputFrame> {
  for (const [pressed, held, released, count] of frames) {
    const frame = { pressed, held, released };
    for (let i = 0; i < count; i++) yield frame;
  }
}

export function replayMario(replay: RunReplay, ctx: GameContext): Game {
  if (ctx.contentVersion !== replay.contentVersion || ctx.rules.version !== replay.contentRulesVersion) throw new Error('Replay content version mismatch');
  return new Game(ctx, replay.seed);
}

export function replayMiniGame(replay: RunReplay): BrickGame {
  const { toyId, variantId } = replay.selection;
  const profile = isMiniToy(toyId) && variantId ? miniProfile(toyId, variantId) : null;
  if (!profile) throw new Error('Invalid compact-console replay');
  const game = profile.def.create({ seed: replay.seed, mode: profile.mode, level: replay.level + 1, speed: replay.speed + 1, levelLimit: 13 });
  game.start();
  return game;
}

export function replayMiniStep(game: BrickGame, replay: RunReplay, frame: InputFrame): ReturnType<BrickGame['step']> {
  if (frame.pressed & START) return game.startButton?.() ?? game.pause();
  if (game.phase === 'paused') game.resume();
  const prince = replay.selection.toyId === 'prince118';
  return game.step(miniBrickInput(frame, prince, replay.selection.gameId === 'tetris'));
}

export function verifyScore(replay: RunReplay, ctx: () => GameContext, category: string, toyId: string): number {
  if (categoryFor(replay.selection) !== category || replay.selection.toyId !== toyId) throw new Error('Replay does not match registered mode');
  if (replay.selection.gameId === 'mario') {
    const game = replayMario(replay, ctx());
    const terminal = (): boolean => game.state.phase === 'gameOver' || game.state.phase === 'completed';
    for (const frame of replayInputs(replay.frames)) {
      if (terminal()) throw new Error('Input after game over');
      game.step(frame);
    }
    if (!terminal()) throw new Error('Incomplete replay');
    return game.state.score;
  }
  if (isMiniToy(replay.selection.toyId)) {
    const game = replayMiniGame(replay);
    for (const frame of replayInputs(replay.frames)) {
      if (game.phase === 'over') throw new Error('Input after game over');
      replayMiniStep(game, replay, frame);
    }
    if (game.phase !== 'over') throw new Error('Incomplete replay');
    return game.score;
  }
  const cabinet = replayCabinet(replay);
  for (const frame of replayInputs(replay.frames)) {
    if (cabinet.phase === 'over') throw new Error('Input after game over');
    replayMatrixStep(cabinet, frame);
  }
  if (cabinet.phase !== 'over') throw new Error('Incomplete replay');
  return cabinet.score;
}
