import { describe, expect, it } from 'vitest';
import { ZONES } from '../src/platform/canvas-controls';

describe('canvas ui hit zones', () => {
  it('keeps scarf rows, consumables, fire buttons, and interact control non-overlapping', () => {
    for (let row = 0; row < 2; row += 1) {
      expect(ZONES.slotY[row] + ZONES.slotH).toBeLessThan(ZONES.slotY[row + 1]);
    }
    const itemBottom = ZONES.itemY + ZONES.itemH;
    const fireUpTop = ZONES.fireY - 32 - 14;
    expect(itemBottom).toBeLessThan(fireUpTop);
    const interactBottom = ZONES.interact.y + ZONES.interact.h;
    const moveTop = ZONES.moveY - ZONES.moveR;
    expect(interactBottom).toBeLessThan(moveTop);
  });
});
