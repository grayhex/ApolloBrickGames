import { isInputLocked } from './inputLock';
import type { ToyId } from './toys';

const copies = new Map<ToyId, string>();
const key = (id: ToyId): string => `crocodile-mario:power:v1:${id}`;

export function readPowerMemory(id: ToyId): unknown {
  try {
    const stored = copies.get(id) ?? localStorage.getItem(key(id));
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export function savePowerMemory(id: ToyId, state: object): void {
  try {
    const text = JSON.stringify(state);
    copies.set(id, text);
    localStorage.setItem(key(id), text);
  } catch {
    // The current page can still carry the last snapshot when storage is unavailable.
  }
}

export function clearPowerMemory(id: ToyId): void {
  copies.delete(id);
  try {
    localStorage.removeItem(key(id));
  } catch {
    // A disabled storage does not prevent a reset.
  }
}

export function gameKeysAvailable(): boolean {
  return !isInputLocked() && !document.querySelector('dialog[open], #editor-root:not([hidden])') &&
    !document.activeElement?.closest('input, textarea, select, [contenteditable]');
}
