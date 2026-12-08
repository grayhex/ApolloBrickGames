import { MINI_GAME_COUNT, miniEntry } from '../brick/games/mini';
import { pentixDef } from '../brick/games/pentix';
import { PRINCE_GAMES, PRINCE_GAME_COUNT, princeEntry } from '../brick/games/prince';
import { tetrisDef } from '../brick/games/tetris';
import type { ToyId } from '../app/toys';
import { isGameId } from '../games/catalog';

const LIMITS = { minibrick: MINI_GAME_COUNT, fm38: 2, prince118: PRINCE_GAME_COUNT } as const;
export type MiniToy = keyof typeof LIMITS;
export const isMiniToy = (id: ToyId | string): id is MiniToy => Object.hasOwn(LIMITS, id);

export function miniProfile(toy: MiniToy, variant: string) {
  if (!/^[1-9]\d*$/.test(variant)) return null;
  const index = Number(variant) - 1;
  if (index >= LIMITS[toy]) return null;
  const prince = toy === 'prince118' ? princeEntry(index) : null;
  const entry = prince ? { def: PRINCE_GAMES[prince.game]!.def, mode: prince.mode }
    : toy === 'fm38' ? { def: index ? pentixDef : tetrisDef, mode: 0 } : miniEntry(index);
  const gameId = toy === 'fm38' ? 'tetris' : prince ? PRINCE_GAMES[prince.game]!.id : entry.def.id;
  if (!isGameId(gameId)) return null;
  return { ...entry, gameId, modeNumber: toy === 'fm38' ? index : entry.mode, rulesetVersion: toy === 'minibrick' && index < 2 ? '2' : '1' };
}
