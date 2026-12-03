import { MANUAL_AIM_DRAG_PX } from '../data/tuning';
import { inputFrame, type InputFrame } from '../sim/index';
import { quantizeAngle, quantizeAxis } from '../sim/math/quantize';
import { createStickVisualState, type StickVisualState } from '../ui/sticks';

type MutableInputFrame = { -readonly [K in keyof InputFrame]: InputFrame[K] };

interface TouchTrack {
  pointerId: number;
  originX: number;
  originY: number;
  x: number;
  y: number;
}

export interface InputController {
  readonly sticks: StickVisualState;
  poll(): InputFrame;
  endTick(): void;
  snapshot(): InputFrame;
  setPlayerScreenPosition(x: number, y: number): void;
  destroy(): void;
}

function isUiChromeEvent(event: Event): boolean {
  const target = event.target;
  return target instanceof HTMLElement && target.closest('button') !== null;
}

export function createInputController(): InputController {
  const frame = inputFrame() as MutableInputFrame;
  const sticks = createStickVisualState();
  const keys = new Set<string>();
  const pressed = new Set<string>();
  let left: TouchTrack | null = null;
  let right: TouchTrack | null = null;
  let mouseX = 0;
  let mouseY = 0;
  let mouseSeen = false;
  let mouseFire = false;
  let playerScreenX = 0;
  let playerScreenY = 0;

  function setStickVisual(which: 'left' | 'right', track: TouchTrack | null): void {
    const visual = sticks[which];
    if (track === null) {
      visual.active = false;
      return;
    }
    visual.active = true;
    visual.originX = track.originX;
    visual.originY = track.originY;
    visual.x = track.x;
    visual.y = track.y;
  }

  function clearPointer(pointerId: number): void {
    if (left?.pointerId === pointerId) {
      left = null;
      setStickVisual('left', null);
    }
    if (right?.pointerId === pointerId) {
      right = null;
      setStickVisual('right', null);
    }
  }

  function onPointerDown(event: PointerEvent): void {
    if (isUiChromeEvent(event)) return;
    if (event.pointerType === 'mouse') {
      mouseX = event.clientX;
      mouseY = event.clientY;
      mouseSeen = true;
      if (event.button === 0) mouseFire = true;
      return;
    }
    event.preventDefault();
    const track: TouchTrack = { pointerId: event.pointerId, originX: event.clientX, originY: event.clientY, x: event.clientX, y: event.clientY };
    if (event.clientX < window.innerWidth / 2) {
      if (left === null) {
        left = track;
        setStickVisual('left', track);
      }
    } else if (right === null) {
      right = track;
      setStickVisual('right', track);
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'mouse') {
      mouseX = event.clientX;
      mouseY = event.clientY;
      mouseSeen = true;
      return;
    }
    if (left?.pointerId === event.pointerId) {
      event.preventDefault();
      left.x = event.clientX;
      left.y = event.clientY;
      setStickVisual('left', left);
    }
    if (right?.pointerId === event.pointerId) {
      event.preventDefault();
      right.x = event.clientX;
      right.y = event.clientY;
      setStickVisual('right', right);
    }
  }

  function onPointerUp(event: PointerEvent): void {
    if (event.pointerType === 'mouse') {
      if (event.button === 0) mouseFire = false;
      return;
    }
    event.preventDefault();
    clearPointer(event.pointerId);
  }

  function onPointerCancel(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') event.preventDefault();
    clearPointer(event.pointerId);
    if (event.pointerType === 'mouse') mouseFire = false;
  }

  function keyName(event: KeyboardEvent): string {
    return event.key.length === 1 ? event.key.toLowerCase() : event.key;
  }

  function onKeyDown(event: KeyboardEvent): void {
    const key = keyName(event);
    if (!event.repeat) pressed.add(key);
    keys.add(key);
    if (['w', 'a', 's', 'd', 'q', 'g', 'f', 'e', ' '].includes(key)) event.preventDefault();
  }

  function onKeyUp(event: KeyboardEvent): void {
    keys.delete(keyName(event));
  }

  function onBlur(): void {
    keys.clear();
    pressed.clear();
    mouseFire = false;
    left = null;
    right = null;
    setStickVisual('left', null);
    setStickVisual('right', null);
  }

  window.addEventListener('pointerdown', onPointerDown, { passive: false });
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp, { passive: false });
  window.addEventListener('pointercancel', onPointerCancel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return {
    sticks,
    poll(): InputFrame {
      let moveX = 0;
      let moveY = 0;
      if (left !== null) {
        const maxDist = 42;
        const dx = left.x - left.originX;
        const dy = left.y - left.originY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const scale = dist > maxDist ? maxDist / dist : 1;
        moveX = quantizeAxis(((dx / maxDist) * 127) * scale);
        moveY = quantizeAxis(((dy / maxDist) * 127) * scale);
      } else {
        moveX = (keys.has('d') ? 127 : 0) + (keys.has('a') ? -127 : 0);
        moveY = (keys.has('s') ? 127 : 0) + (keys.has('w') ? -127 : 0);
      }
      frame.moveX = quantizeAxis(moveX);
      frame.moveY = quantizeAxis(moveY);

      frame.fire = false;
      if (right !== null) {
        frame.fire = true;
        const dx = right.x - right.originX;
        const dy = right.y - right.originY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > MANUAL_AIM_DRAG_PX) {
          frame.autoAim = false;
          frame.aim = quantizeAngle(Math.atan2(dy, dx));
        } else {
          frame.autoAim = true;
        }
      } else if (mouseSeen) {
        frame.autoAim = false;
        const dx = mouseX - playerScreenX;
        const dy = mouseY - playerScreenY;
        if (dx !== 0 || dy !== 0) frame.aim = quantizeAngle(Math.atan2(dy, dx));
        frame.fire = mouseFire;
      } else {
        frame.autoAim = true;
      }

      frame.item = 0;
      if (pressed.has('q')) frame.item = 1;
      else if (pressed.has('g')) frame.item = 2;
      else if (pressed.has('f')) frame.item = 3;
      frame.interact = pressed.has('e');
      frame.swapA = -1;
      frame.swapB = -1;
      return frame;
    },
    endTick(): void {
      frame.item = 0;
      frame.interact = false;
      frame.swapA = -1;
      frame.swapB = -1;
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
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
