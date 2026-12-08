import { createContext, DEMO_BEHAVIORS, validationEnv, type GameContext } from '../core';
import { assemblePack } from '../content/validate';
import { GLYPH_NAMES } from '../render/glyphs';
import manifest from '../../public/content/room/pack.json';
import screen from '../../public/content/room/screen.json';
import rules from '../../public/content/room/rules.json';
import assets from '../../public/content/room/assets.json';
import animations from '../../public/content/room/animations.json';
import level0 from '../../public/content/room/levels/mario-1.json';
import level1 from '../../public/content/room/levels/mario-2.json';
import level2 from '../../public/content/room/levels/mario-3.json';
import level3 from '../../public/content/room/levels/mario-4.json';
import level4 from '../../public/content/room/levels/mario-5.json';
import level5 from '../../public/content/room/levels/mario-6.json';
import level6 from '../../public/content/room/levels/mario-7.json';
import level7 from '../../public/content/room/levels/mario-8.json';
import level8 from '../../public/content/room/levels/mario-9.json';
import level9 from '../../public/content/room/levels/mario-2-bonus.json';
import level10 from '../../public/content/room/levels/mario-3-boss.json';
import level11 from '../../public/content/room/levels/mario-4-bonus.json';
import level12 from '../../public/content/room/levels/mario-5-boss.json';
import level13 from '../../public/content/room/levels/mario-6-bonus.json';
import level14 from '../../public/content/room/levels/mario-7-boss.json';
import level15 from '../../public/content/room/levels/mario-8-bonus.json';
import level16 from '../../public/content/room/levels/mario-9-boss.json';
import level17 from '../../public/content/room/levels/sewer-exit.json';
import level18 from '../../public/content/room/levels/tunnel-run.json';
import level19 from '../../public/content/room/levels/custom-1.json';

let context: GameContext | undefined;
export function roomReplayContext(): GameContext {
  return context ??= createContext(assemblePack({ manifest, screen, rules, assets, animations, levels: [level0, level1, level2, level3, level4, level5, level6, level7, level8, level9, level10, level11, level12, level13, level14, level15, level16, level17, level18, level19] }, validationEnv(DEMO_BEHAVIORS, GLYPH_NAMES)));
}
