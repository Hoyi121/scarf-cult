import { FRAME_H, FRAME_W } from '../data/tuning';
import type { TouchControlState } from '../ui/sidebars';

export interface CanvasControlHooks {
  titleVisible(): boolean;
  draftVisible(): boolean;
  casinoVisible(): boolean;
  start(choice: 'daily' | 'random'): void;
  selectClass(index: number): void;
  toggleCodex(): void;
  startLoopPlus(): void;
  loopVisible(): boolean;
  toggleMute(): void;
  toggleShowcase(): void;
}

export interface CanvasControls extends TouchControlState {
  readonly moveActive: boolean;
  readonly moveKnobX: number;
  readonly moveKnobY: number;
  readonly fireDir: number;
  readonly selectedSlot: number;
  consumeItem(): number;
  consumeInteract(): boolean;
  consumeDraft(): number;
  framePoint(clientX: number, clientY: number): { x: number; y: number };
  destroy(): void;
}

export const ZONES = {
  moveX: 56,
  moveY: 230,
  moveR: 46,
  fireX: 552,
  fireY: 238,
  fireR: 48,
  slotX: [508, 546] as const,
  slotY: [72, 102, 132] as const,
  slotW: 32,
  slotH: 26,
  canX: 506,
  catnipX: 546,
  itemY: 164,
  itemW: 34,
  itemH: 22,
  mute: { x: 500, y: 4, w: 42, h: 16 },
  eye: { x: 548, y: 4, w: 42, h: 16 },
  interact: { x: 8, y: 110, w: 96, h: 32 },
  random: { x: 204, y: 178, w: 96, h: 28 },
  daily: { x: 308, y: 178, w: 96, h: 28 },
  loopPlus: { x: 412, y: 178, w: 96, h: 28 },
  codex: { x: 532, y: 6, w: 64, h: 20 },
  classCards: [
    { x: 79, y: 128, w: 140, h: 42 },
    { x: 234, y: 128, w: 140, h: 42 },
    { x: 389, y: 128, w: 140, h: 42 },
  ] as const,
  draftCards: [
    { x: 153, y: 58, w: 90, h: 110 },
    { x: 259, y: 58, w: 90, h: 110 },
    { x: 365, y: 58, w: 90, h: 110 },
  ] as const,
  draftLockSize: 16,
  draftReroll: { x: 164, y: 184, w: 84, h: 22 },
  draftBuy: { x: 264, y: 184, w: 84, h: 22 },
  draftSkip: { x: 364, y: 184, w: 84, h: 22 },
  casinoButtons: [
    { x: 168, y: 158, w: 84, h: 18, cmd: 1 },
    { x: 262, y: 158, w: 84, h: 18, cmd: 2 },
    { x: 356, y: 158, w: 84, h: 18, cmd: 5 },
  ] as const,
  casinoModal: { x: 154, y: 66, w: 300, h: 150 },
};

function inRect(x: number, y: number, r: { x: number; y: number; w: number; h: number }): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function createCanvasControls(canvas: HTMLCanvasElement, hooks: CanvasControlHooks): CanvasControls {
  let movePointer = -1;
  let firePointer = -1;
  let itemPointer = -1;
  let itemKind = 0;
  let itemDownAt = 0;
  let queuedItem = 0;
  let queuedInteract = false;
  let moveX = 0;
  let moveY = 0;
  let knobX = 0;
  let knobY = 0;
  let fireDx = 1;
  let fireDy = 0;
  let fireActive = false;
  let selectedSlot = -1;
  let pendingSwap: { a: number; b: number } | null = null;
  let queuedDraft = 0;

  function framePoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * FRAME_W / Math.max(1, rect.width),
      y: (clientY - rect.top) * FRAME_H / Math.max(1, rect.height),
    };
  }

  function updateMove(x: number, y: number): void {
    let dx = x - ZONES.moveX;
    let dy = y - ZONES.moveY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const maxDist = 34;
    if (dist > maxDist) {
      dx *= maxDist / dist;
      dy *= maxDist / dist;
    }
    knobX = dx;
    knobY = dy;
    const magnitude = Math.sqrt(dx * dx + dy * dy);
    const deadzone = maxDist * 0.1;
    if (magnitude <= deadzone) {
      dx = 0;
      dy = 0;
    } else {
      const strength = Math.min(1, (magnitude - deadzone) / (maxDist - deadzone));
      moveX = Math.round(dx / magnitude * strength * 127);
      moveY = Math.round(dy / magnitude * strength * 127);
    }
    if (magnitude <= deadzone) {
      moveX = 0;
      moveY = 0;
    }
    knobX = dx;
    knobY = dy;
    controls.moveX = moveX;
    controls.moveY = moveY;
  }

  function updateFire(x: number, y: number): void {
    const dx = x - ZONES.fireX;
    const dy = y - ZONES.fireY;
    if (Math.abs(dx) >= Math.abs(dy)) {
      fireDx = dx >= 0 ? 1 : -1;
      fireDy = 0;
    } else {
      fireDx = 0;
      fireDy = dy >= 0 ? 1 : -1;
    }
    controls.fireDx = fireDx;
    controls.fireDy = fireDy;
    controls.fireActive = true;
    fireActive = true;
  }

  function slotAt(x: number, y: number): number {
    let best = -1;
    let bestDist = Infinity;
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        const rx = ZONES.slotX[col];
        const ry = ZONES.slotY[row];
        if (x >= rx - 8 && x <= rx + ZONES.slotW + 8 && y >= ry - 8 && y <= ry + ZONES.slotH + 8) {
          const cx = rx + ZONES.slotW / 2;
          const cy = ry + ZONES.slotH / 2;
          const dist = (x - cx) * (x - cx) + (y - cy) * (y - cy);
          if (dist < bestDist) {
            bestDist = dist;
            best = row * 2 + col;
          }
        }
      }
    }
    return best;
  }

  function clearMove(): void {
    movePointer = -1;
    moveX = 0;
    moveY = 0;
    knobX = 0;
    knobY = 0;
    controls.moveX = 0;
    controls.moveY = 0;
  }
  function clearFire(): void {
    firePointer = -1;
    fireActive = false;
    controls.fireActive = false;
  }

  function down(event: PointerEvent): void {
    const p = framePoint(event.clientX, event.clientY);
    if (hooks.titleVisible()) {
      if (inRect(p.x, p.y, ZONES.codex)) hooks.toggleCodex();
      else if (hooks.loopVisible() && inRect(p.x, p.y, ZONES.loopPlus)) hooks.startLoopPlus();
      else if (inRect(p.x, p.y, ZONES.random)) hooks.start('random');
      else if (inRect(p.x, p.y, ZONES.daily)) hooks.start('daily');
      else {
        for (let i = 0; i < ZONES.classCards.length; i += 1) {
          if (inRect(p.x, p.y, ZONES.classCards[i])) {
            hooks.selectClass(i);
            break;
          }
        }
      }
      event.preventDefault();
      return;
    }
    if (hooks.casinoVisible() && !hooks.draftVisible()) {
      for (const btn of ZONES.casinoButtons) {
        if (inRect(p.x, p.y, btn)) {
          queuedDraft = btn.cmd;
          event.preventDefault();
          return;
        }
      }
      if (inRect(p.x, p.y, ZONES.casinoModal)) {
        if (p.x < 254) queuedDraft = 1;
        else if (p.x < 354) queuedDraft = 2;
        else queuedDraft = 5;
        event.preventDefault();
        return;
      }
    }
    if (hooks.draftVisible()) {
      for (let i = 0; i < ZONES.draftCards.length; i += 1) {
        const zone = ZONES.draftCards[i];
        const lockX = zone.x + zone.w - ZONES.draftLockSize - 2;
        const lockY = zone.y + 2;
        if (p.x >= lockX - 4 && p.x <= lockX + ZONES.draftLockSize + 4 && p.y >= lockY - 4 && p.y <= lockY + ZONES.draftLockSize + 4) {
          queuedDraft = 6 + i;
          event.preventDefault();
          return;
        }
        if (inRect(p.x, p.y, zone)) {
          queuedDraft = 1 + i;
          event.preventDefault();
          return;
        }
      }
      if (inRect(p.x, p.y, ZONES.draftReroll)) {
        queuedDraft = 4;
        event.preventDefault();
        return;
      }
      if (inRect(p.x, p.y, ZONES.draftBuy)) {
        event.preventDefault();
        return;
      }
      if (inRect(p.x, p.y, ZONES.draftSkip)) {
        queuedDraft = 5;
        event.preventDefault();
        return;
      }
    }
    if (inRect(p.x, p.y, ZONES.mute)) {
      hooks.toggleMute();
      event.preventDefault();
      return;
    }
    if (inRect(p.x, p.y, ZONES.eye)) {
      hooks.toggleShowcase();
      event.preventDefault();
      return;
    }
    if (inRect(p.x, p.y, ZONES.interact)) {
      queuedInteract = true;
      event.preventDefault();
      return;
    }
    const slot = slotAt(p.x, p.y);
    if (slot >= 0) {
      if (selectedSlot >= 0 && selectedSlot !== slot) {
        pendingSwap = { a: selectedSlot, b: slot };
        selectedSlot = -1;
      } else {
        selectedSlot = selectedSlot === slot ? -1 : slot;
      }
      event.preventDefault();
      return;
    }
    if (p.y >= ZONES.itemY && p.y <= ZONES.itemY + ZONES.itemH && p.x >= ZONES.canX && p.x <= ZONES.catnipX + ZONES.itemW) {
      itemPointer = event.pointerId;
      itemKind = p.x < ZONES.catnipX ? 1 : 2;
      itemDownAt = performance.now();
      event.preventDefault();
      return;
    }
    const mdx = p.x - ZONES.moveX;
    const mdy = p.y - ZONES.moveY;
    if (p.x < 112 && mdx * mdx + mdy * mdy <= ZONES.moveR * ZONES.moveR) {
      movePointer = event.pointerId;
      updateMove(p.x, p.y);
      event.preventDefault();
      return;
    }
    const fdx = p.x - ZONES.fireX;
    const fdy = p.y - ZONES.fireY;
    if (p.x > 488 && fdx * fdx + fdy * fdy <= (ZONES.fireR + 8) * (ZONES.fireR + 8)) {
      firePointer = event.pointerId;
      updateFire(p.x, p.y);
      event.preventDefault();
    }
  }

  function move(event: PointerEvent): void {
    const p = framePoint(event.clientX, event.clientY);
    if (event.pointerId === movePointer) updateMove(p.x, p.y);
    else if (event.pointerId === firePointer) updateFire(p.x, p.y);
  }

  function up(event: PointerEvent): void {
    if (event.pointerId === movePointer) clearMove();
    if (event.pointerId === firePointer) clearFire();
    if (event.pointerId === itemPointer) {
      queuedItem = itemKind === 1 && performance.now() - itemDownAt >= 350 ? 3 : itemKind;
      itemPointer = -1;
      itemKind = 0;
    }
  }

  canvas.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);

  const controls: CanvasControls = {
    moveX: 0,
    moveY: 0,
    fireActive: false,
    fireDx: 1,
    fireDy: 0,
    get moveActive() { return movePointer >= 0; },
    get moveKnobX() { return knobX; },
    get moveKnobY() { return knobY; },
    get fireDir() {
      if (!fireActive) return -1;
      if (fireDx > 0) return 0;
      if (fireDy > 0) return 1;
      if (fireDx < 0) return 2;
      return 3;
    },
    get selectedSlot() { return selectedSlot; },
    consumeSwap() {
      const result = pendingSwap;
      pendingSwap = null;
      return result;
    },
    consumeItem() {
      const result = queuedItem;
      queuedItem = 0;
      return result;
    },
    consumeInteract() {
      const result = queuedInteract;
      queuedInteract = false;
      return result;
    },
    consumeDraft() {
      const result = queuedDraft;
      queuedDraft = 0;
      return result;
    },
    framePoint,
    destroy() {
      canvas.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    },
  };
  return controls;
}
