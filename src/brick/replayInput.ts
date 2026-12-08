import { actionBit, type InputFrame } from '../core/actions';
import { makeBrickInput, type BrickAction, type BrickInput } from './types';

const KEY: readonly [BrickAction, number][] = [
  ['left', actionBit('left')], ['right', actionBit('right')], ['down', actionBit('down')],
];

/** Mini and FM share UP with ROTATE. Prince has independent UP and ROTATE buttons. */
export function miniBrickInput(frame: InputFrame, prince: boolean, tetris = false): BrickInput {
  const up = actionBit('up');
  const jump = actionBit('jump');
  const actions = (mask: number): BrickAction[] => {
    const out = KEY.filter(([, bit]) => (mask & bit) !== 0).map(([action]) => action);
    if (prince && (mask & up)) out.push('up');
    if ((mask & jump) || ((!prince || tetris) && (mask & up))) out.push('rotate');
    return out;
  };
  return makeBrickInput(actions(frame.pressed), actions(frame.held));
}
