import { LcdDecay } from './lcdDecay';
import { screenSize, type HudFixed, type LevelDef, type ScreenProfile } from '../content/schema';
import type { GameState } from '../core/state';
import type { AssetStore } from './assets';
import type { CameraPos } from './camera';
import { NO_EFFECTS, type EffectsFrame } from './effects';
import { lifeIconCount, shownLives } from './hudLives';
import { drawText as drawBuiltinText, FONT_HEIGHT, textWidth } from './font';
import { dropoutRects } from './glitch';
import { computeLayout, type Layout } from './layout';

type Segment = { asset: string; tick: number; x: number; y: number; flip: boolean };

export interface Sprites {
  hero: string;
  /** null — снарядов в этих правилах нет. */
  projectile: string | null;
  life: string;
}

export interface DebugOverlay {
  grid: boolean;
  collisions: boolean;
}

export interface RenderInput {
  state: GameState;
  level: LevelDef;
  camera: CameraPos;
  sprites: Sprites;
  debug: DebugOverlay;
  /** Подменить значения HUD (контрольный лист показывает значения с фотографий). */
  hudOverride?: HudFixed;
  /** Не рисовать героя (сцена с фотографии без фигурки). */
  hideHero?: boolean;
  /** Презентационные эффекты кадра (интро, отскок перекладины); без них — обычная сцена. */
  effects?: EffectsFrame;
  /** Число на таймере (`TIME 397`) вместо подписи уровня; `null` или отсутствие — подпись (игра ещё не началась или таймера нет). */
  time?: number | null;
}

/**
 * Canvas-рендерер. Рисует в логических пикселях профиля экрана (поле из клеток width × height
 * и поля вокруг него); масштаб до физических пикселей задаёт computeLayout, поэтому размер окна
 * и devicePixelRatio правил игры не меняют.
 */
export class Renderer {
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  private readonly canvas: HTMLCanvasElement;
  private readonly screen: ScreenProfile;
  private readonly assets: AssetStore;
  private layout: Layout;
  private ghostEnabled: boolean;
  private blank = false;
  private decayEnabled = false;
  private readonly decay = new LcdDecay<string, Segment>();

  constructor(canvas: HTMLCanvasElement, screen: ScreenProfile, assets: AssetStore) {
    this.canvas = canvas;
    this.screen = screen;
    this.assets = assets;
    this.ghostEnabled = screen.ghost?.enabled ?? false;
    const size = screenSize(screen);
    this.logicalWidth = size.width;
    this.logicalHeight = size.height;
    this.layout = computeLayout(size.width, size.height, 1, size.width, size.height);
    this.applyLayout();
  }

  /** Слой неактивных сегментов (если он есть в профиле): включить или выключить. */
  setGhost(enabled: boolean): void {
    this.ghostEnabled = enabled && this.screen.ghost !== null;
  }

  setDecay(on: boolean): void {
    if (on === this.decayEnabled) return;
    this.decayEnabled = on;
    this.decay.clear();
  }

  get hasGhostLayer(): boolean {
    return this.screen.ghost !== null;
  }

  /** Подогнать Canvas под контейнер. Вызывать при resize, смене DPR/масштаба страницы. */
  resize(containerCssWidth: number, containerCssHeight: number, devicePixelRatio: number): Layout {
    this.layout = computeLayout(
      containerCssWidth,
      containerCssHeight,
      devicePixelRatio,
      this.logicalWidth,
      this.logicalHeight,
    );
    this.applyLayout();
    return this.layout;
  }

  private applyLayout(): void {
    this.blank = false;
    const { canvas, layout } = this;
    if (canvas.width !== layout.backingWidth) canvas.width = layout.backingWidth;
    if (canvas.height !== layout.backingHeight) canvas.height = layout.backingHeight;
    canvas.style.width = `${layout.cssWidth}px`;
    canvas.style.height = `${layout.cssHeight}px`;
  }

  /** Выключенный экран: только подложка, без сегментов (питание игрушки выключено). */
  clear(): void {
    this.decay.clear();
    if (this.blank) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    // Fill backing pixels directly: fractional layout scales can leave a thin edge unpainted.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.screen.colors.background;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.blank = true;
  }

  /**
   * «Сбой шлейфа»: закрасить подложкой часть готовой картинки (0 — ничего, 1 — экран погас совсем). Вызывается после `render`;
   * зерно `seed` меняют раз в несколько кадров, поэтому потерянные куски мерцают.
   */
  dropout(level: number, seed: number): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx || level <= 0) return;
    const rects = dropoutRects({
      level,
      seed,
      width: this.logicalWidth,
      height: this.logicalHeight,
      tileWidth: this.screen.cell.width / 2,
      tileHeight: this.screen.cell.height / 2,
    });
    ctx.setTransform(this.layout.scale, 0, 0, this.layout.scale, 0, 0);
    ctx.fillStyle = this.screen.colors.background;
    for (const r of rects) ctx.fillRect(r.x, r.y, r.w, r.h);
  }

  render(input: RenderInput, dt = 0): void {
    this.blank = false;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const { screen, layout } = this;
    const { cell, margin, viewport, colors } = screen;

    ctx.setTransform(layout.scale, 0, 0, layout.scale, 0, 0);
    ctx.imageSmoothingEnabled = screen.smoothing;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, this.logicalWidth, this.logicalHeight);

    ctx.save();
    ctx.beginPath();
    ctx.rect(margin.left, margin.top, viewport.columns * cell.width, viewport.rows * cell.height);
    ctx.clip();
    this.decay.advance(dt);
    this.drawWorld(ctx, input);
    if (this.decayEnabled) {
      this.decay.fading(({ asset, tick, x, y, flip }, opacity) => {
        ctx.globalAlpha = opacity;
        this.assets.draw(ctx, asset, tick, x, y, cell.width, cell.height, colors.ink, flip);
      });
      ctx.globalAlpha = 1;
    }
    if (input.debug.grid || input.debug.collisions) this.drawDebug(ctx, input);
    ctx.restore();

    this.drawHud(ctx, input);
  }

  /** Левый верхний угол клетки карты в логических пикселях экрана. */
  private cellOrigin(cam: CameraPos, wx: number, wy: number): { x: number; y: number } {
    const { cell, margin } = this.screen;
    return { x: margin.left + (wx - cam.x) * cell.width, y: margin.top + (wy - cam.y) * cell.height };
  }

  private drawWorld(ctx: CanvasRenderingContext2D, input: RenderInput): void {
    const { state, level, camera, sprites } = input;
    const { cell, viewport, colors, ghost } = this.screen;
    const ink = colors.ink;
    const tick = state.worldTick;

    // Слой неактивных сегментов под всем остальным (необязательный).
    if (this.ghostEnabled && ghost) {
      for (let cy = 0; cy < viewport.rows; cy++) {
        for (let cx = 0; cx < viewport.columns; cx++) {
          const p = this.cellOrigin({ x: 0, y: 0 }, cx, cy);
          this.assets.draw(ctx, ghost.asset, tick, p.x, p.y, cell.width, cell.height, ink);
        }
      }
    }

    const segment = (asset: string, x: number, y: number, flip = false): void => {
      this.assets.draw(ctx, asset, tick, x, y, cell.width, cell.height, ink, flip);
      if (!this.decayEnabled) return;
      this.decay.light(`${asset}:${this.assets.frameIndex(asset, tick)}:${x}:${y}:${flip}`, { asset, tick, x, y, flip });
    };
    const fx = input.effects ?? NO_EFFECTS;
    const hidden = fx.hiddenTiles;
    const tileHidden = (wx: number, wy: number): boolean =>
      hidden === 'all' || (hidden !== null && hidden.has(wy * level.width + wx));

    // Заливка поля блоками (интро участка).
    if (fx.fill) {
      for (const c of fx.fill.cells) {
        const p = this.cellOrigin({ x: 0, y: 0 }, c.x, c.y);
        segment(fx.fill.asset, p.x, p.y);
      }
    }

    // Статический слой: что рисовать, решает легенда уровня; проходимость отсюда не берётся.
    if (hidden !== 'all') {
      for (let cy = 0; cy < viewport.rows; cy++) {
        for (let cx = 0; cx < viewport.columns; cx++) {
          const wx = camera.x + cx;
          const wy = camera.y + cy;
          const char = level.rows[wy]?.[wx];
          const asset = char === undefined ? null : level.legend[char]?.asset;
          if (!asset) continue;
          if (tileHidden(wx, wy)) continue;
          const p = this.cellOrigin({ x: 0, y: 0 }, cx, cy);
          segment(asset, p.x, p.y);
        }
      }
    }

    // Дополнительные тайлы: копия перекладины над местом удара головой.
    for (const tile of fx.extra) {
      const p = this.cellOrigin(camera, tile.x, tile.y);
      segment(tile.asset, p.x, p.y);
    }

    level.objects.forEach((def, index) => {
      const object = state.objects[index];
      if (!fx.objects || !object || !object.active || !def.asset) return;
      if (tileHidden(object.x, object.y)) return;
      for (let dy = 0; dy < def.h; dy++) {
        for (let dx = 0; dx < def.w; dx++) {
          const p = this.cellOrigin(camera, object.x + dx, object.y + dy);
          segment(def.asset, p.x, p.y);
        }
      }
    });

    const projectileSprite = sprites.projectile;
    if (projectileSprite) {
      for (const projectile of state.projectiles) {
        const p = this.cellOrigin(camera, projectile.x, projectile.y);
        const flip = projectile.dir === -1 && this.assets.mirrorsWhenLeft(projectileSprite);
        segment(projectileSprite, p.x, p.y, flip);
      }
    }

    // В фазе смерти герой мигает.
    const blink = state.phase === 'dead' && Math.floor(state.tick / 2) % 2 === 1;
    if (!blink && !input.hideHero && fx.hero !== 'hidden') {
      const at = fx.hero === 'state' ? state.hero : fx.hero;
      const p = this.cellOrigin(camera, at.x, at.y);
      // Зеркало для взгляда влево — только если ресурс это допускает (в каталоге по умолчанию — нет).
      const flip = state.hero.facing === -1 && this.assets.mirrorsWhenLeft(sprites.hero);
      segment(sprites.hero, p.x, p.y, flip);
    }
  }

  /** Отладка: сетка и коллизии (занятые тайлы, области объектов, клетка героя). */
  private drawDebug(ctx: CanvasRenderingContext2D, input: RenderInput): void {
    const { state, level, camera, debug } = input;
    const { cell, viewport } = this.screen;
    const line = Math.max(1, Math.round(Math.min(cell.width, cell.height) / 16));
    ctx.lineWidth = line;
    const box = (x: number, y: number, w: number, h: number): void =>
      ctx.strokeRect(x + line / 2, y + line / 2, w - line, h - line);

    if (debug.grid) {
      ctx.strokeStyle = 'rgba(32, 42, 30, 0.35)';
      for (let cy = 0; cy < viewport.rows; cy++) {
        for (let cx = 0; cx < viewport.columns; cx++) {
          const p = this.cellOrigin({ x: 0, y: 0 }, cx, cy);
          box(p.x, p.y, cell.width, cell.height);
        }
      }
    }

    if (debug.collisions) {
      ctx.strokeStyle = 'rgba(190, 30, 30, 0.9)';
      for (let cy = 0; cy < viewport.rows; cy++) {
        for (let cx = 0; cx < viewport.columns; cx++) {
          const char = level.rows[camera.y + cy]?.[camera.x + cx];
          if (char !== undefined && level.legend[char]?.collision === 'solid') {
            const p = this.cellOrigin({ x: 0, y: 0 }, cx, cy);
            box(p.x, p.y, cell.width, cell.height);
          }
        }
      }
      ctx.strokeStyle = 'rgba(30, 60, 200, 0.9)';
      level.objects.forEach((def, index) => {
        const object = state.objects[index];
        if (!object || !object.active) return;
        const p = this.cellOrigin(camera, object.x, object.y);
        box(p.x, p.y, def.w * cell.width, def.h * cell.height);
      });
      ctx.strokeStyle = 'rgba(20, 150, 40, 0.95)';
      const hero = this.cellOrigin(camera, state.hero.x, state.hero.y);
      box(hero.x, hero.y, cell.width, cell.height);
    }
  }

  /** Значения HUD: подмена → фиксированные тестовые → состояние игры. */
  private hudValues(input: RenderInput): { lives: number; label: string; score: number } {
    const fixed = input.hudOverride ?? this.screen.hud.fixed;
    if (fixed) return fixed;
    const { hud } = this.screen;
    // LCD-HUD может показывать запасные жизни: игра с 4 жизнями рисует три значка, последняя жизнь — ни одного.
    const lives = hud.kind === 'lcd' ? shownLives(hud.lives, input.state.lives) : input.state.lives;
    return { lives, label: input.level.hudLabel, score: input.state.score };
  }

  private drawHud(ctx: CanvasRenderingContext2D, input: RenderInput): void {
    const values = this.hudValues(input);
    if (this.screen.hud.kind === 'lcd') this.drawLcdHud(ctx, input, values);
    else this.drawBuiltinHud(ctx, input, values);
  }

  /** HUD из спрайтов в явных координатах: значки жизни, подпись, число. */
  private drawLcdHud(ctx: CanvasRenderingContext2D, input: RenderInput, values: { lives: number; label: string; score: number }): void {
    const hud = this.screen.hud;
    if (hud.kind !== 'lcd') return;
    const ink = this.screen.colors.ink;
    const tick = input.state.worldTick;

    const shown = input.effects?.livesHidden ? 0 : lifeIconCount(hud.lives, values.lives);
    for (let i = 0; i < shown; i++) {
      this.assets.draw(ctx, hud.lives.asset, tick, hud.lives.x + i * hud.lives.pitch, hud.lives.y, hud.lives.width, hud.lives.height, ink);
    }

    const row = (text: string, digits: { x: number; y: number; pitch: number; slots: number }): void => {
      const padded = text.slice(-digits.slots).padStart(digits.slots, ' ');
      [...padded].forEach((char, index) => {
        const x = digits.x + index * digits.pitch;
        if (this.ghostEnabled && hud.font.ghost) {
          this.assets.draw(ctx, hud.font.ghost, tick, x, digits.y, hud.font.width, hud.font.height, ink);
        }
        const asset = hud.font.glyphs[char];
        if (asset) this.assets.draw(ctx, asset, tick, x, digits.y, hud.font.width, hud.font.height, ink);
      });
    };
    const fixed = input.hudOverride ?? this.screen.hud.fixed;
    if (input.time != null && hud.time && !fixed) {
      // Игра с таймером: слово TIME и три цифры вместо подписи (на видео геймплея — `TIME 397`).
      const { time } = hud;
      this.assets.draw(ctx, time.asset, tick, time.x, time.y, time.width, time.height, ink);
      row(String(Math.min(input.time, 10 ** time.digits.slots - 1)), time.digits);
    } else {
      row(values.label, hud.label);
    }
    row(String(Math.min(values.score, 10 ** hud.score.slots - 1)).padStart(hud.score.slots, '0'), hud.score);
  }

  /**
   * Встроенный HUD (пиксельные заглушки): значки жизни слева, подпись по центру, пятизначное число справа
   * в полосе поля. Значения — из состояния игры либо фиксированные тестовые.
   */
  private drawBuiltinHud(ctx: CanvasRenderingContext2D, input: RenderInput, values: { lives: number; label: string; score: number }): void {
    const { hud, margin, cell, colors, viewport } = this.screen;
    if (hud.kind !== 'builtin') return;
    const height = hud.position === 'top' ? margin.top : margin.bottom;
    const top = hud.position === 'top' ? 0 : margin.top + viewport.rows * cell.height;
    const ink = colors.ink;
    const score = String(Math.min(values.score, 99999)).padStart(5, '0');

    const icon = Math.min(hud.iconPx, height);
    const iconY = top + Math.floor((height - icon) / 2);
    for (let i = 0; i < Math.min(values.lives, 5); i++) {
      this.assets.draw(ctx, input.sprites.life, input.state.worldTick, i * icon + (i > 0 ? i : 0), iconY, icon, icon, ink);
    }

    const marginX = Math.max(1, Math.floor(cell.width / 8));
    const textY = top + Math.floor((height - FONT_HEIGHT) / 2);
    drawBuiltinText(ctx, values.label, Math.floor((this.logicalWidth - textWidth(values.label)) / 2), textY, ink);
    drawBuiltinText(ctx, score, this.logicalWidth - textWidth(score) - marginX, textY, ink);

    ctx.fillStyle = ink;
    ctx.fillRect(0, hud.position === 'top' ? top + height - 1 : top, this.logicalWidth, 1);
  }
}
