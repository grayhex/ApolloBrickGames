import { LcdDecay } from './lcdDecay';
import { cellsOf, FIELD_COLUMNS, FIELD_ROWS, type PieceKind } from '../tetris';
import { seaCupPath } from './seaCup';

/**
 * Экран «Часов+99» и «Морского боя» (заглушка-тетрис): LCD с матрицей 10 × 20 и боковой панелью, как на фотографиях оригинала —
 * рекорд или счёт семью цифрами, нота (звук), NEXT 4 × 4, SPEED, LEVEL. У «Часов+99» сверху панели ещё значки PM, часов и игры,
 * у «Морского боя» внизу — чашка. Это не картинки, а сегменты: включённые рисуются чернилами, остальные — бледным «призраком»
 * (слой «Сегменты»), как у настоящего жидкокристалла. Рисунок ячейки: звёздочка («Часы+99») или точка в прямоугольнике («Морской бой»).
 * Холст логический 264 × 320 (ячейка 16), масштабируется под окно без растяжения; фон даёт само окно (`--lcd-bg`).
 */

export const SCREEN_WIDTH = 264;
export const SCREEN_HEIGHT = 320;
const CELL = 16;
const PANEL_CX = 216; // середина боковой панели
const DIVIDER_X = 162;

export type TetrisGlyph = 'star' | 'square';
/**
 * Боковая панель: у «Часов+99» значки режима сверху, у «Морского боя» чашка внизу; у «168 в 1 танк» (по фотографиям) чашка внизу — значок паузы
 * (горит на паузе и при полной заливке). У обеих игрушек с чашкой (по фотографиям) NEXT — сегмент (горит, когда у игры есть превью), а старшая цифра счёта,
 * SPEED и LEVEL умеет показывать только «1».
 */
export type TetrisPanel = 'clock' | 'sea' | 'seabattle' | 'tank' | 'classic';

export interface TetrisScreenOptions {
  glyph: TetrisGlyph;
  panel: TetrisPanel;
  /** Цвет включённых сегментов. */
  ink: string;
}

/** Настроение человечка на панели «Brick Game»: стоит, радуется (руки вверх, улыбка) или огорчён (руки опущены, грустное лицо, слезинка). */
export type Mood = 'idle' | 'cheer' | 'sad';

export interface TetrisScene {
  rotationDirection?: 1 | -1;
  /** Поле с фигурой на нём: FIELD_COLUMNS × FIELD_ROWS, 0 — пусто. */
  cells: Uint8Array;
  /** Сгорающие ряды (мигают) и сколько тактов анимации осталось. */
  clearRows: readonly number[];
  clearTimer: number;
  /** Конец игры: сколько рядов снизу уже залито. */
  overFill: number;
  next: PieceKind | null;
  score: number;
  hiScore: number;
  speed: number;
  level: number;
  sound: boolean;
  phase: 'ready' | 'playing' | 'paused' | 'over';
  tick: number;
  /** Все сегменты включены (вспышка при включении игрушки). */
  allOn: boolean;
  /** Игры консоли с меню: превью 4 × 4 (16 значений) или `null`, если превью нет (NEXT не горит). Если поле задано, `next` не используется. */
  preview?: Uint8Array | null;
  /** Игры консоли с меню: значение клетки (матрицы и превью), которое мигает (у этих игр — 2). */
  blinkValue?: number;
  /** Игры консоли с меню: настроение человечка (панель «classic»); по умолчанию — стоит. */
  mood?: Mood;
  /** Заставка «Морского боя»: все сегменты боковой панели погашены (на видео оригинала панель пуста, пока идёт анимация на матрице). */
  panelOff?: boolean;
  /** Game A uses preview rods, with NEXT and SPEED captions unlit. */
  navalPanel?: boolean;
  /** Life rods are not a next-piece preview. */
  nextLabelOff?: boolean;
  /** Меню консоли: число снятых рядов в партии с рекордом очков (E‑88 по ROM чередует HI-SCORE и LINES). */
  hiLines?: number;
  /** Меню консоли: сколько тактов идёт меню (для чередования надписей); в партии — 0. */
  menuTick?: number;
}

/** Мигающие клетки: полпериода в тактах. */
const BLINK_HALF_TICKS = 15;

// Сегменты цифры: a (верх), b (верх-право), c (низ-право), d (низ), e (низ-лево), f (верх-лево), g (середина).
const DIGITS: readonly string[] = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];

const GHOST_ALPHA = 0.12;

/**
 * Панель «Морского боя» (размеры в единицах холста, сняты с фотографий и видео оригинала): подписи HI-SCORE, SPEED, LEVEL и NEXT — тоже сегменты
 * (на пустой панели заставки их нет), семь полных цифр счёта, у SPEED и LEVEL одна цифра, нота и NEXT 4 × 4 разнесены по высоте панели.
 */
const SEA = {
  /** Середина панели: на ней стоят подписи NEXT, SPEED, LEVEL, сетка NEXT, цифры SPEED/LEVEL и чашка. */
  cx: 209.7,
  label: { size: 13.5, spacing: 1.1 },
  score: { hiX: 173, scoreX: 195, baseline: 12.6, digitsX: 174.4, digitsY: 27, w: 8.8, h: 22.3, step: 11.6 },
  note: { x: 209, y: 69, scale: 0.92 },
  next: { label: 97, x: 182, top: 105.5, size: 14 },
  /** Цифры SPEED и LEVEL: старшая (умеет показывать только «1») стоит левее единиц на ширину цифры и просвет. */
  speed: { label: 182, digitY: 190.5, level: 278, levelDigitY: 231.5, w: 13.5, h: 27.5, x: 207, tensGap: 4 },
} as const;

/** Хэш для «рассыпания» экрана (детерминированный, без Math.random). */
function hash(a: number, b: number): number {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  return (x >>> 0) / 4294967296;
}

export class TetrisScreen {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly options: TetrisScreenOptions;
  private ghost = false;
  private blank = false;
  private signature = '';
  private previousCells = new Uint8Array(0);
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  constructor(canvas: HTMLCanvasElement, options: TetrisScreenOptions) {
    this.canvas = canvas;
    this.options = options;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D недоступен');
    this.ctx = ctx;
  }

  private decayEnabled = false;
  private readonly decay = new LcdDecay<number, number>();

  setDecay(on: boolean): void {
    if (on === this.decayEnabled) return;
    this.decayEnabled = on;
    this.decay.clear();
    this.signature = '';
  }

  /** Есть ли слой неактивных сегментов (у этого экрана — всегда). */
  get hasGhostLayer(): boolean {
    return true;
  }

  setGhost(on: boolean): void {
    if (this.ghost !== on) this.signature = '';
    this.ghost = on;
  }

  /** Размер окна в CSS-пикселях и плотность пикселей: холст вписывается без растяжения. */
  resize(width: number, height: number, dpr: number): void {
    const w = Math.max(1, Math.round(width * dpr));
    const h = Math.max(1, Math.round(height * dpr));
    this.signature = '';
    this.blank = false;
    this.canvas.width = w;
    this.canvas.height = h;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.scale = Math.min(w / SCREEN_WIDTH, h / SCREEN_HEIGHT);
    this.offsetX = (w - SCREEN_WIDTH * this.scale) / 2;
    this.offsetY = (h - SCREEN_HEIGHT * this.scale) / 2;
  }

  clear(): void {
    this.signature = '';
    this.decay.clear();
    this.clearSurface();
  }

  private clearSurface(): void {
    if (this.blank) return;
    this.blank = true;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // The separator is printed on the LCD glass and remains visible when powered off.
    this.ctx.save();
    this.ctx.setTransform(this.scale, 0, 0, this.scale, this.offsetX, this.offsetY);
    this.ctx.globalAlpha = 1;
    this.ctx.fillStyle = this.options.ink;
    this.ctx.strokeStyle = this.options.ink;
    this.ctx.fillRect(DIVIDER_X, 0, 1.4, SCREEN_HEIGHT);
    this.ctx.restore();
  }

  /** Шутка со шлейфом: куски экрана гаснут (`level` 0…1); зерно меняется — куски мерцают. */
  dropout(level: number, seed: number): void {
    // The next frame must restore the undamaged image even if the game did not change.
    this.signature = '';
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    const count = Math.round(level * 260);
    for (let i = 0; i < count; i++) {
      const x = Math.floor(hash(seed, i * 2) * SCREEN_WIDTH);
      const y = Math.floor(hash(seed, i * 2 + 1) * SCREEN_HEIGHT);
      const w = 6 + Math.floor(hash(i, seed) * 26);
      const h = 4 + Math.floor(hash(seed + 7, i) * 12);
      ctx.fillRect(this.offsetX + x * this.scale, this.offsetY + y * this.scale, w * this.scale, h * this.scale);
    }
    ctx.restore();
  }

  render(scene: TetrisScene, dt = 0): void {
    // Compare visible state, not simulation ticks: an unmoved piece needs no repaint.
    const blink = scene.clearTimer > 0 && Math.floor(scene.clearTimer / 4) % 2 === 1;
    const hi = scene.phase === 'over' && scene.overFill >= FIELD_ROWS ? Math.floor(scene.tick / 90) % 2 : 0;
    const blinkOn = scene.blinkValue === undefined || Math.floor(scene.tick / BLINK_HALF_TICKS) % 2 === 0;
    const hasPreview = scene.preview !== undefined && scene.preview !== null;
    const pose = this.options.panel === 'classic' ? (scene.mood ?? 'idle') : '';
    const signature = `${pose}|${blink}|${scene.clearRows.join(',')}|${scene.overFill}|${scene.next}|${scene.score}|${scene.hiScore}|${scene.speed}|${scene.level}|${scene.sound}|${scene.phase}|${scene.allOn}|${hi}|${blinkOn}|${hasPreview}|${scene.preview?.join('') ?? ''}|${scene.panelOff === true}|${scene.navalPanel === true}|${scene.nextLabelOff === true}`;
    if (
      !this.decayEnabled && signature === this.signature &&
      scene.cells.length === this.previousCells.length &&
      scene.cells.every((cell, i) => cell === this.previousCells[i])
    )
      return;
    const ctx = this.ctx;
    this.clearSurface();
    this.decay.advance(dt);
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offsetX, this.offsetY);
    ctx.fillStyle = this.options.ink;
    ctx.strokeStyle = this.options.ink;
    this.drawMatrix(scene);
    ctx.globalAlpha = 1;
    this.drawPanel(scene);
    ctx.globalAlpha = 1;
    this.blank = false;
    this.signature = signature;
    this.previousCells = scene.cells.slice();
  }

  // ── Матрица ────────────────────────────────────────────────────────────
  private drawMatrix(scene: TetrisScene): void {
    const blinkOff = scene.clearTimer > 0 && Math.floor(scene.clearTimer / 4) % 2 === 1;
    const blinkHidden = scene.blinkValue !== undefined && Math.floor(scene.tick / BLINK_HALF_TICKS) % 2 === 1 && !scene.allOn;
    for (let y = 0; y < FIELD_ROWS; y++) {
      const clearing = scene.clearRows.includes(y);
      for (let x = 0; x < FIELD_COLUMNS; x++) {
        const value = scene.cells[y * FIELD_COLUMNS + x] ?? 0;
        let lit = scene.allOn || value !== 0;
        if (blinkHidden && value === scene.blinkValue) lit = false;
        if (clearing && blinkOff) lit = false;
        if (scene.overFill > 0 && y >= FIELD_ROWS - scene.overFill) lit = true;
        const index = y * FIELD_COLUMNS + x;
        if (lit && this.decayEnabled) this.decay.light(index, index);
        this.cell(x * CELL, y * CELL, CELL, lit);
      }
    }
    if (this.decayEnabled) {
      this.decay.fading((index, opacity) => {
        this.cell((index % FIELD_COLUMNS) * CELL, Math.floor(index / FIELD_COLUMNS) * CELL, CELL, true, opacity);
      });
    }
  }

  /** Одна ячейка: включённая — полным рисунком, выключенная — бледным (если слой сегментов включён). */
  private cell(x: number, y: number, size: number, lit: boolean, opacity = 1): void {
    if (!lit && !this.ghost) return;
    const ctx = this.ctx;
    ctx.globalAlpha = lit ? opacity : GHOST_ALPHA;
    if (this.options.glyph === 'star') {
      // Рамка ячейки и звёздочка-«цветок» из шести лепестков.
      ctx.lineWidth = 0.9;
      ctx.strokeRect(x + 0.7, y + 0.7, size - 1.4, size - 1.4);
      const cx = x + size / 2;
      const cy = y + size / 2;
      const r = size * 0.36;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + Math.PI / 6;
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.55, r * 0.24, a, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Original Sea LCD has an asymmetric lower/right bevel inside the frame.
      if (this.options.panel === 'seabattle') {
        const p = (a: number, b: number): void => ctx.lineTo(x + a * size, y + b * size);
        ctx.beginPath(); ctx.moveTo(x + .2 * size, y + .8 * size);
        p(.34,.66); p(.66,.66); p(.66,.34); p(.8,.2); p(.8,.8); ctx.closePath(); ctx.fill();
      }
      // Прямоугольник и точка в нём.
      ctx.lineWidth = size * 0.11;
      ctx.strokeRect(x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8);
      ctx.fillRect(x + size * 0.34, y + size * 0.34, size * 0.32, size * 0.32);
    }
    ctx.globalAlpha = 1;
  }

  // ── Боковая панель ─────────────────────────────────────────────────────
  private drawPanel(scene: TetrisScene): void {
    if (this.options.panel === 'seabattle') {
      this.drawSeaPanel(scene);
      return;
    }
    const sea = this.options.panel !== 'clock'; // раскладка «Морского боя»: без значков сверху, внизу значок игры
    const tank = this.options.panel === 'tank'; // «168 в 1 танк»: чашка — значок паузы (по фотографиям оригинала)
    const lcd = sea && this.options.panel !== 'classic'; // «Морской бой» и «168 в 1 танк» — один LCD: старшие цифры только «1», NEXT — сегмент (по фотографиям обоих)
    const all = scene.allOn;
    const showHi = scene.phase === 'ready' || (scene.phase === 'over' && scene.overFill >= FIELD_ROWS && Math.floor(scene.tick / 90) % 2 === 1);
    const value = showHi ? scene.hiScore : scene.score;
    const segmentAlpha = (on: boolean): number => (on ? 1 : this.ghost ? GHOST_ALPHA : 0);

    // «Часы+99»: значки режима сверху панели; в игре горит значок игры, часов у заглушки нет (чёрточка и PM — бледные).
    const top = sea ? 0 : 30;
    if (!sea) {
      this.text('PM', 176, 19, 12, this.ghost || all ? (all ? 1 : GHOST_ALPHA) : 0, 'left');
      this.clockIcon(216, 14, all ? 1 : this.ghost ? GHOST_ALPHA : 0);
      this.pieceIcon(250, 14, scene.phase === 'ready' && !all ? (this.ghost ? GHOST_ALPHA : 0) : 1);
      this.ctx.globalAlpha = 1;
      this.ctx.fillRect(DIVIDER_X, 28, SCREEN_WIDTH - DIVIDER_X, 1.2);
    }

    // Счёт или рекорд: подпись и семь цифр (у «168 в 1» старшая цифра — только «1»: счёт до 1 999 999).
    this.text(showHi || all ? 'HI-SCORE' : 'SC', PANEL_CX, top + 11, 9.5, 1, 'center');
    const shown = lcd ? Math.min(value, 1_999_999) : Math.min(value, 9_999_999);
    this.number(String(shown).padStart(7, '0'), 7, 171, top + 16, 11, 20, all, false, lcd);
    this.note(PANEL_CX, top + (sea ? 54 : 58), all || scene.sound);

    // NEXT 4 × 4. У «168 в 1» подпись и сетка — сегменты: горят, когда у игры есть превью (следующая фигура, жизни).
    const nextTop = sea ? 84 : 112;
    const previewOn = scene.preview !== undefined ? scene.preview !== null : true;
    this.text('NEXT', PANEL_CX, nextTop - 6, 9.5, lcd ? segmentAlpha(all || previewOn) : 1, 'center');
    const shape = scene.next && scene.phase !== 'ready' ? cellsOf(scene.next, 0) : [];
    const blinkHidden = scene.blinkValue !== undefined && Math.floor(scene.tick / BLINK_HALF_TICKS) % 2 === 1;
    const size = 15;
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        let lit: boolean;
        if (scene.preview !== undefined) {
          const cell = scene.preview?.[gy * 4 + gx] ?? 0;
          lit = all || (cell !== 0 && !(blinkHidden && cell === scene.blinkValue));
        } else {
          lit = all || shape.some(([dx, dy]) => dx === gx && dy === gy);
        }
        this.cell(PANEL_CX - 30 + gx * size, nextTop + gy * size, size, lit);
      }
    }

    // SPEED и LEVEL: два двузначных числа и подписи.
    const speedLabel = nextTop + 60 + 20;
    this.text('SPEED', PANEL_CX, speedLabel, 9.5, 1, 'center');
    this.number(String(scene.speed).padStart(2, '0'), 2, PANEL_CX - 17, speedLabel + 6, 14, 24, all, true, lcd);
    this.number(String(scene.level).padStart(2, '0'), 2, PANEL_CX - 17, speedLabel + 6 + 31, 14, 24, all, true, lcd);
    this.text('LEVEL', PANEL_CX, speedLabel + 6 + 31 + 24 + 14, 9.5, 1, 'center');

    // Чашка в углу панели. У «Морского боя» — виден при включении и на экране ожидания; у «168 в 1» — значок паузы: горит на паузе и при полной заливке.
    if (this.options.panel === 'classic') {
      this.man(PANEL_CX, scene.mood ?? 'idle', all);
    } else if (sea) {
      const on = tank ? all || scene.phase === 'paused' : all || scene.phase === 'ready';
      this.cup(PANEL_CX, 296, segmentAlpha(on));
    }
  }

  /** Панель «Морского боя» по фотографиям и видео оригинала: раскладка `SEA`, подписи-сегменты, одна цифра SPEED и LEVEL, чашка — значок паузы (допущение: как у «168 в 1 танк»). */
  private drawSeaPanel(scene: TetrisScene): void {
    const off = scene.panelOff === true;
    const all = scene.allOn;
    const segmentAlpha = (on: boolean): number => (on ? 1 : this.ghost ? GHOST_ALPHA : 0);
    const printed = segmentAlpha(all || !off);
    const showHi = scene.phase === 'over' && scene.overFill >= FIELD_ROWS && Math.floor(scene.tick / 90) % 2 === 1;
    const value = showHi ? scene.hiScore : scene.score;

    // Счёт: «HI-» горит, когда показан рекорд; семь полных цифр (при погашенной панели — ни одной).
    this.text('HI-', SEA.score.hiX, SEA.score.baseline, 9.5, segmentAlpha(all || showHi), 'left');
    this.label('SCORE', SEA.score.scoreX, SEA.score.baseline, 'left', printed);
    const text = String(Math.min(value, 9_999_999)).padStart(7, '0');
    const step = SEA.score.step;
    for (let i = 0; i < 7; i++) {
      this.digit(SEA.score.digitsX + i * step, SEA.score.digitsY, SEA.score.w, SEA.score.h, off ? null : Number(text[i]), all);
    }
    this.note(SEA.note.x, SEA.note.y, all || (!off && scene.sound), SEA.note.scale);

    // NEXT 4 × 4: горит, когда у игры есть превью (следующая фигура, палки анимации игры A).
    const previewOn = !off && scene.preview !== undefined && scene.preview !== null;
    this.label('NEXT', SEA.cx, SEA.next.label, 'center', segmentAlpha(all || (previewOn && !scene.navalPanel && !scene.nextLabelOff)));
    const blinkHidden = scene.blinkValue !== undefined && Math.floor(scene.tick / BLINK_HALF_TICKS) % 2 === 1;
    const size = SEA.next.size;
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const cell = scene.preview?.[gy * 4 + gx] ?? 0;
        this.cell(SEA.next.x + gx * size, SEA.next.top + gy * size, size, all || (!off && cell !== 0 && !(blinkHidden && cell === scene.blinkValue)));
      }
    }

    // SPEED и LEVEL: подпись, две цифры (старшая показывает только «1») — скорость сверху, уровень снизу, подпись LEVEL под ними.
    const { speed } = SEA;
    const tensX = speed.x - speed.w - speed.tensGap;
    this.label('SPEED', SEA.cx, speed.label, 'center', segmentAlpha(all || (!off && !scene.navalPanel && !scene.nextLabelOff)));
    this.digit(tensX, speed.digitY, speed.w, speed.h, !off && scene.speed >= 10 ? 1 : null, all, true);
    this.digit(speed.x, speed.digitY, speed.w, speed.h, off ? null : scene.speed % 10, all);
    this.digit(tensX, speed.levelDigitY, speed.w, speed.h, !off && scene.level >= 10 ? 1 : null, all, true);
    this.digit(speed.x, speed.levelDigitY, speed.w, speed.h, off ? null : scene.level % 10, all);
    this.label('LEVEL', SEA.cx, speed.level, 'center', printed);

    // Чашка — значок паузы (допущение, как у «168 в 1 танк»); контуры сняты с фото.
    this.seaCup(segmentAlpha(all || (!off && scene.phase === 'paused')));
  }

  /** Чашка с паром, ручкой и блюдцем по фото оригинала. */
  private seaCup(alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fill(seaCupPath(), 'evenodd');
    ctx.restore();
  }

  /** Печатная подпись панели «Морского боя»: чуть шире обычного шрифта, как у LCD оригинала. */
  private label(text: string, x: number, baseline: number, align: CanvasTextAlign, alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.letterSpacing = `${SEA.label.spacing}px`;
    this.text(text, x, baseline, text === 'SPEED' || text === 'LEVEL' ? 15.2 : SEA.label.size, alpha, align, false); // upright lettering on the owner close-up
    ctx.restore();
  }

  /**
   * Человечек — тонкий рисунок-сегмент, как на ЖК-панели оригинала (мальчик с хохолком, руки в стороны): в каждый момент горит одно из трёх положений
   * (стоит, радуется, огорчён), остальные при включённом слое сегментов еле видны. Положения отличаются руками, ногами и лицом.
   */
  private man(cx: number, mood: Mood, all: boolean): void {
    const ctx = this.ctx;
    const hy = 264; // центр головы
    const lit = (...moods: Mood[]): number => (all || moods.includes(mood) ? 1 : this.ghost ? GHOST_ALPHA : 0);
    const segment = (alpha: number, paint: () => void): void => {
      if (alpha <= 0) return;
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      paint();
      ctx.globalAlpha = 1;
    };
    /** Тонкая ломаная от плеча к кисти или от бедра к стопе. */
    const poly = (width: number, ...points: [number, number][]): void => {
      ctx.lineWidth = width;
      ctx.beginPath();
      points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
    };
    const curve = (width: number, x1: number, y1: number, qx: number, qy: number, x2: number, y2: number): void => {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(qx, qy, x2, y2);
      ctx.stroke();
    };
    const dot = (x: number, y: number, rx: number, ry = rx): void => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    const sides = [-1, 1] as const;

    // Голова, чёлка и хохолок.
    segment(1, () => {
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, hy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 10.6, hy - 2.2);
      ctx.quadraticCurveTo(cx - 9, hy - 10, cx - 1, hy - 10.9);
      ctx.quadraticCurveTo(cx + 8, hy - 10, cx + 10.6, hy - 2.6);
      ctx.quadraticCurveTo(cx + 6, hy - 6.4, cx + 2.4, hy - 3.4);
      ctx.quadraticCurveTo(cx - 1.6, hy - 6.6, cx - 5, hy - 3.6);
      ctx.quadraticCurveTo(cx - 8.4, hy - 5.6, cx - 10.6, hy - 2.2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 1.5, hy - 10.6);
      ctx.bezierCurveTo(cx - 6.5, hy - 16.5, cx + 2, hy - 18.4, cx + 5.4, hy - 14.6);
      ctx.bezierCurveTo(cx + 3.2, hy - 15.4, cx + 0.6, hy - 14, cx + 1.6, hy - 10.8);
      ctx.fill();
    });
    // Лицо.
    segment(lit('idle', 'sad'), () => {
      for (const side of sides) dot(cx + side * 4.2, hy + (mood === 'sad' ? 2.4 : 1.2), 1.25);
    });
    segment(lit('cheer'), () => {
      for (const side of sides) curve(1.3, cx + side * 6, hy + 2.2, cx + side * 4.2, hy - 1.6, cx + side * 2.4, hy + 2.2);
    });
    segment(lit('sad'), () => {
      for (const side of sides) poly(1.2, [cx + side * 6.2, hy - 0.1], [cx + side * 2.3, hy - 2.2]);
      ctx.beginPath();
      ctx.ellipse(cx + 6.6, hy + 6.2, 0.9, 1.7, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    segment(lit('idle'), () => curve(1.3, cx - 3.4, hy + 5.4, cx, hy + 8.2, cx + 3.4, hy + 5.4));
    segment(lit('cheer'), () => {
      ctx.beginPath();
      ctx.moveTo(cx - 5, hy + 4.4);
      ctx.quadraticCurveTo(cx, hy + 5.4, cx + 5, hy + 4.4);
      ctx.quadraticCurveTo(cx, hy + 13.4, cx - 5, hy + 4.4);
      ctx.fill();
    });
    segment(lit('sad'), () => curve(1.3, cx - 3.6, hy + 9, cx, hy + 5.4, cx + 3.6, hy + 9));
    // Рубашка и шорты.
    segment(1, () => {
      ctx.lineWidth = 1.4;
      poly(1.4, [cx - 1.9, hy + 10.6], [cx - 1.9, hy + 13.6]);
      poly(1.4, [cx + 1.9, hy + 10.6], [cx + 1.9, hy + 13.6]);
      ctx.beginPath();
      ctx.moveTo(cx - 6, hy + 14);
      ctx.lineTo(cx + 6, hy + 14);
      ctx.lineTo(cx + 7, hy + 27);
      ctx.lineTo(cx - 7, hy + 27);
      ctx.closePath();
      ctx.stroke();
      poly(1.2, [cx - 2.6, hy + 14.2], [cx, hy + 17.4], [cx + 2.6, hy + 14.2]);
      ctx.beginPath();
      ctx.moveTo(cx - 7, hy + 27);
      ctx.lineTo(cx + 7, hy + 27);
      ctx.lineTo(cx + 7.8, hy + 33.4);
      ctx.lineTo(cx + 0.9, hy + 33.4);
      ctx.lineTo(cx, hy + 30.4);
      ctx.lineTo(cx - 0.9, hy + 33.4);
      ctx.lineTo(cx - 7.8, hy + 33.4);
      ctx.closePath();
      ctx.fill();
    });
    // Руки: короткий рукав и тонкая рука с кистью.
    const arm = (side: -1 | 1, elbow: [number, number], hand: [number, number]): void => {
      const shoulder: [number, number] = [cx + side * 6, hy + 15.6];
      const sleeve: [number, number] = [shoulder[0] + (elbow[0] - shoulder[0]) * 0.42, shoulder[1] + (elbow[1] - shoulder[1]) * 0.42];
      poly(3.6, shoulder, sleeve);
      poly(1.4, sleeve, elbow, hand);
      dot(hand[0], hand[1], 1.7);
    };
    segment(lit('idle'), () => {
      for (const side of sides) arm(side, [cx + side * 14, hy + 15.4], [cx + side * 22.4, hy + 19.4]);
    });
    segment(lit('cheer'), () => {
      for (const side of sides) arm(side, [cx + side * 13, hy + 10.6], [cx + side * 16.4, hy - 0.4]);
    });
    segment(lit('sad'), () => {
      for (const side of sides) arm(side, [cx + side * 9.4, hy + 22.6], [cx + side * 10, hy + 31]);
    });
    // Ноги в носках и ботинках.
    const leg = (side: -1 | 1, knee: [number, number], foot: [number, number], toe: number): void => {
      poly(1.5, [cx + side * 3.6, hy + 33.4], knee, foot);
      dot(foot[0] + side * toe, foot[1] + 1.2, 3.2, 1.9);
    };
    segment(lit('idle'), () => {
      leg(-1, [cx - 6.6, hy + 39.6], [cx - 9, hy + 45.6], 1);
      leg(1, [cx + 7.4, hy + 39], [cx + 13.4, hy + 42.6], 1.6);
    });
    segment(lit('cheer'), () => {
      for (const side of sides) leg(side, [cx + side * 8.2, hy + 38.6], [cx + side * 12.6, hy + 43.6], 1.4);
    });
    segment(lit('sad'), () => {
      for (const side of sides) leg(side, [cx + side * 3.9, hy + 40], [cx + side * 4, hy + 46.2], 1.2);
    });
  }

  private text(text: string, x: number, baseline: number, size: number, alpha: number, align: CanvasTextAlign, italic = false): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.font = this.options.panel === 'seabattle'
      ? `400 ${size}px Arial, sans-serif`
      : `${italic ? 'italic ' : ''}${italic ? 600 : 700} ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, baseline);
    ctx.globalAlpha = 1;
  }

  /** Число из `count` цифр; у `blankZero` ведущий ноль не горит (двузначные SPEED и LEVEL). */
  private number(text: string, count: number, x: number, y: number, w: number, h: number, all: boolean, blankZero = false, onesFirst = false): void {
    const step = w + (w >= 14 ? 3 : 2.2);
    for (let i = 0; i < count; i++) {
      const ch = text[i] ?? '0';
      // Старшая цифра, которая умеет показывать только «1» (два сегмента), гаснет вместо нуля.
      const onesOnly = onesFirst && i === 0;
      const blank = (blankZero || onesOnly) && i === 0 && ch === '0';
      this.digit(x + i * step, y, w, h, blank ? null : Number(ch), all, onesOnly);
    }
  }

  /** Семь сегментов; слегка наклонены, как на LCD. `value === null` — цифра погашена (бледный «8» остаётся в слое сегментов). */
  private digit(x: number, y: number, w: number, h: number, value: number | null, all: boolean, onesOnly = false): void {
    const ctx = this.ctx;
    const existing = onesOnly ? 'bc' : 'abcdefg'; // сегменты, которые у цифры есть физически
    const lit = all ? existing : value === null ? '' : (DIGITS[value] ?? '');
    const t = this.options.panel === 'seabattle' ? w * 0.17 : Math.max(1.6, w * 0.19);
    const half = h / 2;
    const seg: Record<string, [number, number, number, number]> = {
      a: [x + t * 0.6, y, w - t * 1.2, t],
      g: [x + t * 0.6, y + half - t / 2, w - t * 1.2, t],
      d: [x + t * 0.6, y + h - t, w - t * 1.2, t],
      f: [x, y + t * 0.6, t, half - t * 0.9],
      b: [x + w - t, y + t * 0.6, t, half - t * 0.9],
      e: [x, y + half + t * 0.3, t, half - t * 0.9],
      c: [x + w - t, y + half + t * 0.3, t, half - t * 0.9],
    };
    ctx.save();
    ctx.transform(1, 0, -0.1, 1, y * 0.1, 0); // наклон: нижний край остаётся на месте
    for (const name of existing) {
      const on = lit.includes(name);
      if (!on && !this.ghost) continue;
      const box = seg[name];
      if (!box) continue;
      ctx.globalAlpha = on ? 1 : GHOST_ALPHA;
      ctx.fillRect(box[0], box[1], box[2], box[3]);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private note(cx: number, cy: number, on: boolean, scale = 1): void {
    if (!on && !this.ghost) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    ctx.globalAlpha = on ? 1 : GHOST_ALPHA;
    ctx.lineWidth = this.options.panel === 'seabattle' ? 1.05 : 1.7;
    ctx.beginPath();
    ctx.ellipse(cx - 3.5, cy + 5, 3.8, 2.7, -0.4, 0, Math.PI * 2);
    if (this.options.panel === 'seabattle') ctx.stroke(); else ctx.fill();
    ctx.beginPath();
    if (this.options.panel === 'seabattle') {
      // Paired, hollow note heads and two rising stems, like the original LCD.
      ctx.moveTo(cx - 0.3, cy + 4.4); ctx.lineTo(cx - 0.3, cy - 8);
      ctx.lineTo(cx + 10, cy - 12); ctx.lineTo(cx + 10, cy + 0.4);
      ctx.moveTo(cx - 0.3, cy - 4); ctx.lineTo(cx + 10, cy - 8);
      ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx + 6.5, cy + 1, 3.8, 2.7, -0.4, 0, Math.PI * 2);
    } else {
      ctx.moveTo(cx - 0.3, cy + 4.4);
      ctx.lineTo(cx - 0.3, cy - 8);
      ctx.bezierCurveTo(cx + 2, cy - 6, cx + 6, cy - 5, cx + 5, cy - 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  private cup(cx: number, cy: number, alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath(); // блюдце
    ctx.ellipse(cx, cy + 10, 17, 3.4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath(); // чашка
    ctx.moveTo(cx - 11, cy - 3);
    ctx.lineTo(cx + 9, cy - 3);
    ctx.bezierCurveTo(cx + 9, cy + 10, cx - 11, cy + 10, cx - 11, cy - 3);
    ctx.fill();
    ctx.beginPath(); // ручка
    ctx.arc(cx + 11, cy + 1.5, 4, -1.2, 1.5);
    ctx.stroke();
    for (const dx of [-6, -1, 4]) {
      ctx.beginPath(); // пар
      ctx.moveTo(cx + dx, cy - 6);
      ctx.bezierCurveTo(cx + dx - 3, cy - 9, cx + dx + 3, cy - 11, cx + dx, cy - 15);
      ctx.stroke();
    }
    ctx.restore();
  }

  private clockIcon(cx: number, cy: number, alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - 5);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 4, cy + 2);
    ctx.stroke();
    ctx.restore();
  }

  /** Значок «игра» — фигурка-тетромино из точек, как на фото. */
  private pieceIcon(cx: number, cy: number, alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy + 7);
    ctx.lineTo(cx - 9, cy - 5);
    ctx.lineTo(cx + 3, cy - 5);
    ctx.lineTo(cx + 3, cy + 1);
    ctx.lineTo(cx + 9, cy + 1);
    ctx.lineTo(cx + 9, cy + 7);
    ctx.closePath();
    ctx.stroke();
    ctx.fillRect(cx - 1, cy - 1, 3.4, 3.4);
    ctx.restore();
  }
}
