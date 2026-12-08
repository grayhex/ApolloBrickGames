function insert(anchor: Element, position: InsertPosition, markup: string): () => void {
  const template = document.createElement('template');
  template.innerHTML = markup;
  const nodes = [...template.content.children];
  anchor.insertAdjacentElement(position, nodes[0]!);
  for (let i = 1; i < nodes.length; i++) nodes[i - 1]!.after(nodes[i]!);
  return () => nodes.forEach((node) => node.remove());
}

export function mountTechHeader(arena: HTMLElement): () => void {
  return insert(arena, 'beforebegin', `<header class="shell__header" id="tech-header">
        <span class="badge" id="badge" role="note"></span>
        <p class="shell__sub" id="subtitle"></p>
      </header>`);
}

export function mountTechChrome(arena: HTMLElement, gameArea: HTMLElement): () => void {
  const header = mountTechHeader(arena);
  const panels = insert(arena, 'afterend', `<div class="toolbar" role="toolbar" aria-label="Управление игрой">
        <button type="button" class="btn" id="btn-pause">Пауза</button>
        <button type="button" class="btn" id="btn-restart">Рестарт</button>
        <button type="button" class="btn" id="btn-settings">Настройки…</button>
        <label class="toolbar__check" id="ghost-toggle" hidden>
          <input type="checkbox" id="chk-ghost" /> Неактивные сегменты
        </label>
        <label class="toolbar__check" id="sound-toggle">
          <input type="checkbox" id="chk-sound" /> Звук
        </label>
        <label class="toolbar__check" id="debug-toggle"><input type="checkbox" id="chk-debug" /> Отладка</label>
      </div>

      <section class="status" aria-live="polite" aria-label="Состояние ввода">
        <p><strong>Клавиатура:</strong> <span id="status-keyboard"></span></p>
        <p><strong>Геймпад:</strong> <span id="status-gamepad"></span></p>
        <p id="row-timer"><strong>Таймер участка (demo):</strong> <span id="status-timer"></span></p>
        <p class="status__hint" id="controls-hint"></p>
        <p class="status__warn" id="status-warning" hidden></p>
        <p class="status__content" id="status-content"></p>
      </section>

      <aside class="debug" id="debug" hidden aria-label="Отладочная панель">
        <h2>Отладка</h2>
        <pre id="debug-text"></pre>
        <div class="debug__row">
          <label><input type="checkbox" id="chk-grid" /> Сетка</label>
          <label><input type="checkbox" id="chk-collisions" /> Коллизии</label>
          <button type="button" class="btn" id="btn-step">Шаг (1 такт, на паузе)</button>
          <button type="button" class="btn" id="btn-debug-restart">Перезапуск демо</button>
        </div>
      </aside>

      <p class="shell__footer"><a id="route-link" href="#/">Однокомнатное демо</a></p>`);
  const overlay = insert(gameArea, 'beforeend', `<div class="overlay" id="overlay" hidden>
                      <p class="overlay__title" id="overlay-title"></p>
                      <p class="overlay__hint" id="overlay-hint"></p>
                      <button type="button" class="btn btn--primary" id="overlay-action"></button>
                    </div>`);
  return () => {
    overlay();
    panels();
    header();
  };
}
