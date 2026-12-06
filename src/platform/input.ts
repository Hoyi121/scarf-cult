import { inputFrame, type InputFrame } from '../sim/index';
import { quantizeAngle, quantizeAxis } from '../sim/math/quantize';
import { createStickVisualState, type StickVisualState } from '../ui/sticks';
import type { TouchControlState } from '../ui/sidebars';

type MutableInputFrame = { -readonly [K in keyof InputFrame]: InputFrame[K] };

export interface InputController {
  readonly sticks: StickVisualState;
  poll(): InputFrame;
  endTick(): void;
  snapshot(): InputFrame;
  setPlayerScreenPosition(x: number, y: number): void;
  destroy(): void;
}

function keyName(event: KeyboardEvent): string {
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

export function createInputController(touch?: TouchControlState): InputController {
  const frame = inputFrame() as MutableInputFrame;
  const sticks = createStickVisualState();
  const keys = new Set<string>();
  const pressed = new Set<string>();
  let mouseX = 0;
  let mouseY = 0;
  let mouseSeen = false;
  let mouseFire = false;
  let previousMouseFire = false;
  let previousTouchFire = false;
  let mouseThrow = false;
  let playerScreenX = 0;
  let playerScreenY = 0;

  function onPointerDown(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('button') !== null) return;
    mouseX = event.clientX;
    mouseY = event.clientY;
    mouseSeen = true;
    if (event.button === 0) mouseFire = true;
    if (event.button === 2) mouseThrow = true;
  }
  function onPointerMove(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    mouseX = event.clientX;
    mouseY = event.clientY;
    mouseSeen = true;
  }
  function onPointerUp(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button === 0) mouseFire = false;
  }
  function onKeyDown(event: KeyboardEvent): void {
    const key = keyName(event);
    if (!event.repeat) pressed.add(key);
    keys.add(key);
    if (['w', 'a', 's', 'd', 'q', 'g', 'f', 'e', 'r', '1', '2', '3', ' ', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) event.preventDefault();
  }
  function onKeyUp(event: KeyboardEvent): void {
    keys.delete(keyName(event));
  }
  function onBlur(): void {
    keys.clear();
    pressed.clear();
    mouseFire = false;
  }

  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return {
    sticks,
    poll(): InputFrame {
      const usingTouchMove = touch !== undefined && (touch.moveX !== 0 || touch.moveY !== 0);
      if (usingTouchMove) {
        frame.moveX = quantizeAxis(touch.moveX);
        frame.moveY = quantizeAxis(touch.moveY);
      } else {
        frame.moveX = quantizeAxis((keys.has('d') ? 127 : 0) + (keys.has('a') ? -127 : 0));
        frame.moveY = quantizeAxis((keys.has('s') ? 127 : 0) + (keys.has('w') ? -127 : 0));
      }

      let fireDx = 0;
      let fireDy = 0;
      if (keys.has('ArrowRight')) fireDx += 1;
      if (keys.has('ArrowLeft')) fireDx -= 1;
      if (keys.has('ArrowDown')) fireDy += 1;
      if (keys.has('ArrowUp')) fireDy -= 1;

      if (touch !== undefined && touch.fireActive) {
        frame.fire = true;
        frame.autoAim = false;
        frame.aim = quantizeAngle(Math.atan2(touch.fireDy, touch.fireDx));
      } else if (fireDx !== 0 || fireDy !== 0) {
        frame.fire = true;
        frame.autoAim = false;
        if (Math.abs(fireDx) >= Math.abs(fireDy)) fireDy = 0;
        else fireDx = 0;
        frame.aim = quantizeAngle(Math.atan2(fireDy, fireDx));
      } else if (mouseSeen && mouseFire) {
        frame.fire = true;
        frame.autoAim = false;
        const dx = mouseX - playerScreenX;
        const dy = mouseY - playerScreenY;
        const cardinalX = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0;
        const cardinalY = cardinalX === 0 ? Math.sign(dy) : 0;
        frame.aim = quantizeAngle(Math.atan2(cardinalY, cardinalX));
      } else {
        frame.fire = false;
        frame.autoAim = true;
      }
      frame.firePressed = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].some((key) => pressed.has(key))
        || (touch !== undefined && touch.fireActive && !previousTouchFire)
        || (mouseFire && !previousMouseFire);
      previousTouchFire = touch?.fireActive ?? false;
      previousMouseFire = mouseFire;

      const swap = touch?.consumeSwap() ?? null;
      frame.swapA = swap?.a ?? -1;
      frame.swapB = swap?.b ?? -1;
      const touchWithItems = touch as (TouchControlState & { consumeItem?: () => number; consumeInteract?: () => boolean }) | undefined;
      frame.item = (touchWithItems?.consumeItem?.() ?? 0) as 0 | 1 | 2 | 3;
      if (mouseThrow || (pressed.has('q') && keys.has('Shift'))) frame.item = 3;
      else if (pressed.has('q')) frame.item = 1;
      else if (pressed.has('e')) frame.item = 2;
      else if (pressed.has('g')) frame.item = 3;
      frame.interact = pressed.has('f') || (touchWithItems?.consumeInteract?.() ?? false);
      const touchDraft = (touchWithItems as { consumeDraft?: () => number } | undefined)?.consumeDraft?.() ?? 0;
      if (touchDraft > 0) frame.draft = touchDraft;
      else if (pressed.has('1') || pressed.has('!')) frame.draft = pressed.has('!') || keys.has('Shift') ? 6 : 1;
      else if (pressed.has('2') || pressed.has('@')) frame.draft = pressed.has('@') || keys.has('Shift') ? 7 : 2;
      else if (pressed.has('3') || pressed.has('#')) frame.draft = pressed.has('#') || keys.has('Shift') ? 8 : 3;
      else if (pressed.has('r')) frame.draft = 4;
      else if (pressed.has(' ') || pressed.has('Escape')) frame.draft = 5;
      mouseThrow = false;
      return frame;
    },
    endTick(): void {
      frame.item = 0;
      frame.interact = false;
      frame.swapA = -1;
      frame.swapB = -1;
      frame.draft = 0;
      pressed.clear();
    },
    snapshot(): InputFrame {
      return { ...frame };
    },
    setPlayerScreenPosition(x: number, y: number): void {
      playerScreenX = x;
      playerScreenY = y;
    },
    destroy(): void {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
