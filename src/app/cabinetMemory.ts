import type { InputFrame } from '../core';
import type { ReplayFrame } from '../core/replay';
import type { Cabinet, CabinetMenu } from './cabinet';

const LIMIT = 1_000_000;
const CONTROL = ['start', 'pause', 'resume', 'startButton', 'powerOn', 'restart'] as const;
type Control = (typeof CONTROL)[number];
type Command = [Control] | ['selectGame', string] | ['step' | 'menu', ...ReplayFrame];

type JournalTarget = Pick<Cabinet, 'start' | 'pause' | 'resume' | 'startButton' | 'powerOn' | 'restart' | 'step' | 'menu'> & {
  selectGame(id: string): boolean | void;
};

export interface CabinetMemory {
  seed: number;
  configuration: string;
  commands: Command[];
  menu?: CabinetMenu;
}

export class CabinetJournal {
  readonly state: CabinetMemory;
  private ticks = 0;

  constructor(seed: number, configuration: string, menu?: CabinetMenu) {
    this.state = { seed, configuration, commands: [], ...(menu ? { menu } : {}) };
  }

  frame(kind: 'step' | 'menu', frame: InputFrame): void {
    this.ticks++;
    if (this.ticks > LIMIT) return;
    const { pressed, held, released } = frame;
    const last = this.state.commands.at(-1);
    if (last?.[0] === kind && last[1] === pressed && last[2] === held && last[3] === released) {
      last[4]++;
    } else {
      this.state.commands.push([kind, pressed, held, released, 1]);
    }
  }

  command(kind: Control): void {
    this.state.commands.push([kind]);
  }

  select(id: string): void {
    this.state.commands.push(['selectGame', id]);
  }

  snapshot(): CabinetMemory | null {
    return this.ticks <= LIMIT ? this.state : null;
  }

  static restore<T extends JournalTarget>(raw: unknown, configuration: string, create: (seed: number, menu?: CabinetMenu) => T):
    { cabinet: T; journal: CabinetJournal } | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const saved = raw as Partial<CabinetMemory>;
    const { seed, commands } = saved;
    if (saved.configuration !== configuration || typeof seed !== 'number' ||
        !Number.isSafeInteger(seed) || !Array.isArray(commands) || commands.length > LIMIT) return null;
    const menu = saved.menu;
    if (menu !== undefined && (typeof menu !== 'object' || menu === null ||
        !['game', 'mode', 'level', 'speed'].every(key => {
          const n = menu[key as keyof CabinetMenu];
          return n === undefined || (Number.isSafeInteger(n) && n >= 0 && n <= 1000);
        }))) return null;
    const journal = new CabinetJournal(seed, configuration, menu);
    const cabinet = create(seed, menu);
    for (const row of commands) {
      if (!Array.isArray(row)) return null;
      const name = row[0];
      if (name === 'step' || name === 'menu') {
        const [, pressed, held, released, count] = row;
        if (row.length !== 5 || ![pressed, held, released].every(mask => Number.isInteger(mask) && mask >= 0 && mask <= 65535) ||
            !Number.isInteger(count) || count < 1 || journal.ticks + count > LIMIT) return null;
        for (let i = 0; i < count; i++) {
          const frame = { pressed, held, released };
          cabinet[name](frame);
          journal.frame(name, frame);
        }
      } else if (name === 'selectGame' && row.length === 2 && typeof row[1] === 'string') {
        if (cabinet.selectGame(row[1]) === false) return null;
        journal.select(row[1]);
      } else if (row.length === 1 && name !== 'selectGame' && CONTROL.some(control => control === name)) {
        if (name === 'startButton') (cabinet.startButton ?? cabinet.pause).call(cabinet);
        else cabinet[name]();
        journal.command(name);
      } else {
        return null;
      }
    }
    return { cabinet, journal };
  }
}
