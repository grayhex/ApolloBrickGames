/** Presentation-only relaxation. Time is accumulated in milliseconds from render frames. */
export const LCD_RELAXATION_MS = 60;
const MIN_OPACITY = 0.04;

export class LcdDecay<K, V> {
  private time = 0;
  private readonly segments = new Map<K, { value: V; lastLit: number }>();

  advance(dt: number): void {
    if (Number.isFinite(dt) && dt > 0) this.time += dt;
  }

  light(key: K, value: V): void {
    const segment = this.segments.get(key);
    if (segment) {
      segment.value = value;
      segment.lastLit = this.time;
    } else {
      this.segments.set(key, { value, lastLit: this.time });
    }
  }

  fading(draw: (value: V, opacity: number, key: K) => void): void {
    for (const [key, segment] of this.segments) {
      if (segment.lastLit === this.time) continue;
      const opacity = Math.exp((segment.lastLit - this.time) / LCD_RELAXATION_MS);
      if (opacity < MIN_OPACITY) this.segments.delete(key);
      else draw(segment.value, opacity, key);
    }
  }

  clear(): void {
    this.segments.clear();
    this.time = 0;
  }
}
