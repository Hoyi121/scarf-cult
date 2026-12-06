import { PAL } from '../data/palette';
import { MAX_SLOTS } from '../data/tuning';
import type { CharmId } from '../sim/pipeline/types';

export interface TouchControlState {
  moveX: number;
  moveY: number;
  fireActive: boolean;
  fireDx: number;
  fireDy: number;
  consumeSwap(): { a: number; b: number } | null;
}

export interface Sidebars {
  readonly left: HTMLDivElement;
  readonly right: HTMLDivElement;
  readonly controls: TouchControlState;
  resize(leftWidth: number, rightWidth: number): void;
  setSlots(slots: readonly (CharmId | null)[], openSlots: number): void;
  setPortraitMood(mood: 'normal' | 'demon' | 'scared'): void;
  setGrazeCharge(active: boolean): void;
}

function stylePanel(el: HTMLDivElement, side: 'left' | 'right'): void {
  el.style.position = 'fixed';
  el.style.top = '0';
  el.style.bottom = '0';
  el.style[side] = '0';
  el.style.zIndex = '8';
  el.style.background = `linear-gradient(${side === 'left' ? '90deg' : '270deg'}, rgba(20,16,19,0.96), rgba(59,49,66,0.9))`;
  el.style.borderInlineEnd = side === 'left' ? `2px solid ${PAL.CRIMSON}` : '0';
  el.style.borderInlineStart = side === 'right' ? `2px solid ${PAL.CRIMSON}` : '0';
  el.style.touchAction = 'none';
  el.style.overflow = 'hidden';
}

function iconForCharm(id: CharmId): string {
  const icons: Record<string, string> = {
    cracked_bell: '铃', ricochet_claw: '爪', hairball_sac: '球', soul_collar: '魂',
    twin_button: '双', blood_fang: '牙', heavy_yarn: '重', needle_pin: '针',
    return_spool: '回', orbit_whisker: '星', catnip_ember: '火', pentagram_stamp: '阵',
  };
  return icons[id] ?? '?';
}

function drawPortrait(canvas: HTMLCanvasElement, mood: 'normal' | 'demon' | 'scared', blink: boolean): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 48, 48);
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(0, 0, 48, 48);
  ctx.fillStyle = PAL.DUSK;
  ctx.fillRect(2, 2, 44, 44);
  ctx.fillStyle = PAL.BONE;
  ctx.fillRect(12, 16, 24, 22);
  ctx.fillRect(10, 20, 28, 16);
  ctx.fillRect(12, 8, 6, 10);
  ctx.fillRect(30, 8, 6, 10);
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(14, 10, 3, 7);
  ctx.fillRect(31, 10, 3, 7);
  if (mood === 'scared') ctx.fillStyle = PAL.BONE;
  else if (mood === 'demon') ctx.fillStyle = PAL.CRIMSON;
  else ctx.fillStyle = PAL.INK;
  if (blink && mood === 'normal') {
    ctx.fillRect(17, 24, 5, 1);
    ctx.fillRect(27, 24, 5, 1);
  } else {
    ctx.fillRect(17, 23, 5, 5);
    ctx.fillRect(27, 23, 5, 5);
    ctx.fillStyle = PAL.BONE;
    ctx.fillRect(19, 24, 1, 1);
    ctx.fillRect(29, 24, 1, 1);
  }
  ctx.fillStyle = PAL.INK;
  if (mood === 'scared') {
    ctx.fillRect(22, 31, 5, 5);
    ctx.fillRect(8, 14, 4, 4);
    ctx.fillRect(37, 15, 4, 4);
  } else {
    ctx.fillRect(23, 30, 2, 2);
    ctx.fillRect(21, 32, 2, 1);
    ctx.fillRect(25, 32, 2, 1);
  }
  if (mood === 'demon') {
    ctx.strokeStyle = PAL.CRIMSON;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 5; i += 1) {
      const point = (i * 2) % 5;
      const a = Math.PI / 2 + point * Math.PI * 2 / 5;
      const x = 24 + Math.cos(a) * 7;
      const y = 15 + Math.sin(a) * 7;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

export function createSidebars(root: HTMLElement): Sidebars {
  const left = document.createElement('div');
  const right = document.createElement('div');
  left.dataset.testid = 'left-sidebar';
  right.dataset.testid = 'right-sidebar';
  stylePanel(left, 'left');
  stylePanel(right, 'right');

  const portrait = document.createElement('canvas');
  portrait.width = 48;
  portrait.height = 48;
  portrait.dataset.testid = 'cat-portrait';
  portrait.style.width = '72px';
  portrait.style.height = '72px';
  portrait.style.imageRendering = 'pixelated';
  portrait.style.position = 'absolute';
  portrait.style.left = '50%';
  portrait.style.top = '10px';
  portrait.style.transform = 'translateX(-50%)';
  portrait.style.border = `2px solid ${PAL.GOLD}`;
  portrait.style.background = PAL.INK;
  left.append(portrait);

  const pad = document.createElement('div');
  pad.dataset.testid = 'move-pad';
  pad.style.position = 'absolute';
  pad.style.left = '50%';
  pad.style.bottom = '24px';
  pad.style.width = '112px';
  pad.style.height = '112px';
  pad.style.transform = 'translateX(-50%)';
  pad.style.border = `2px solid ${PAL.BONE}`;
  pad.style.borderRadius = '50%';
  pad.style.background = 'rgba(59,49,66,0.65)';
  pad.style.touchAction = 'none';
  const knob = document.createElement('div');
  knob.style.position = 'absolute';
  knob.style.left = '50%';
  knob.style.top = '50%';
  knob.style.width = '32px';
  knob.style.height = '32px';
  knob.style.margin = '-16px 0 0 -16px';
  knob.style.borderRadius = '50%';
  knob.style.background = PAL.CRIMSON;
  knob.style.border = `2px solid ${PAL.BONE}`;
  pad.append(knob);
  left.append(pad);

  const slotsBox = document.createElement('div');
  slotsBox.dataset.testid = 'charm-slots';
  slotsBox.style.position = 'absolute';
  slotsBox.style.left = '50%';
  slotsBox.style.top = '38px';
  slotsBox.style.transform = 'translateX(-50%)';
  slotsBox.style.display = 'grid';
  slotsBox.style.gridTemplateColumns = 'repeat(3, 34px)';
  slotsBox.style.gap = '5px';
  const slotButtons: HTMLButtonElement[] = [];
  for (let i = 0; i < MAX_SLOTS; i += 1) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.slot = String(i);
    b.style.width = '34px';
    b.style.height = '34px';
    b.style.padding = '0';
    b.style.border = `1px solid ${PAL.GOLD}`;
    b.style.background = PAL.DUSK;
    b.style.color = PAL.BONE;
    b.style.font = '700 15px system-ui, sans-serif';
    slotButtons.push(b);
    slotsBox.append(b);
  }
  right.append(slotsBox);

  const consumables = document.createElement('div');
  consumables.dataset.testid = 'consumable-slots';
  consumables.style.position = 'absolute';
  consumables.style.left = '50%';
  consumables.style.top = '154px';
  consumables.style.transform = 'translateX(-50%)';
  consumables.style.display = 'flex';
  consumables.style.gap = '7px';
  for (let i = 0; i < 2; i += 1) {
    const slot = document.createElement('div');
    slot.style.width = '28px';
    slot.style.height = '28px';
    slot.style.border = `1px solid ${PAL.GOLD}`;
    slot.style.background = 'rgba(59,49,66,0.55)';
    slot.style.boxShadow = `inset 0 0 0 2px ${PAL.INK}`;
    consumables.append(slot);
  }
  right.append(consumables);

  const diamond = document.createElement('div');
  diamond.dataset.testid = 'fire-diamond';
  diamond.style.position = 'absolute';
  diamond.style.left = '50%';
  diamond.style.bottom = '22px';
  diamond.style.width = '122px';
  diamond.style.height = '122px';
  diamond.style.transform = 'translateX(-50%)';
  diamond.style.touchAction = 'none';
  const dirs = [
    ['up', 0, -1, '41px', '0px', '▲'],
    ['down', 0, 1, '41px', '82px', '▼'],
    ['left', -1, 0, '0px', '41px', '◀'],
    ['right', 1, 0, '82px', '41px', '▶'],
  ] as const;
  const fireButtons: HTMLButtonElement[] = [];
  for (const [name, dx, dy, x, y, label] of dirs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.fireDir = name;
    b.dataset.dx = String(dx);
    b.dataset.dy = String(dy);
    b.textContent = label;
    b.style.position = 'absolute';
    b.style.left = x;
    b.style.top = y;
    b.style.width = '40px';
    b.style.height = '40px';
    b.style.padding = '0';
    b.style.border = `2px solid ${PAL.GOLD}`;
    b.style.background = PAL.CRIMSON;
    b.style.color = PAL.BONE;
    b.style.font = '900 17px system-ui, sans-serif';
    fireButtons.push(b);
    diamond.append(b);
  }
  right.append(diamond);

  root.append(left, right);

  let movePointer = -1;
  let moveX = 0;
  let moveY = 0;
  let firePointer = -1;
  let selectedSlot = -1;
  let pendingSwap: { a: number; b: number } | null = null;
  let mood: 'normal' | 'demon' | 'scared' = 'normal';
  let slots: readonly (CharmId | null)[] = [];
  let openSlots = MAX_SLOTS;

  function setKnob(dx: number, dy: number): void {
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function updateMove(clientX: number, clientY: number): void {
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxDist = 42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > maxDist) {
      dx *= maxDist / dist;
      dy *= maxDist / dist;
    }
    const deadzone = maxDist * 0.1;
    if (dist <= deadzone) {
      dx = 0;
      dy = 0;
    } else {
      const scale = Math.max(0, (dist - deadzone) / Math.max(1, dist));
      dx *= scale;
      dy *= scale;
    }
    moveX = Math.round((dx / maxDist) * 127);
    moveY = Math.round((dy / maxDist) * 127);
    controls.moveX = moveX;
    controls.moveY = moveY;
    setKnob(dx, dy);
  }

  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    movePointer = event.pointerId;
    updateMove(event.clientX, event.clientY);
  });
  pad.addEventListener('pointermove', (event) => {
    if (event.pointerId === movePointer) updateMove(event.clientX, event.clientY);
  });
  function endMove(event: PointerEvent): void {
    if (event.pointerId !== movePointer) return;
    movePointer = -1;
    moveX = 0;
    moveY = 0;
    controls.moveX = 0;
    controls.moveY = 0;
    setKnob(0, 0);
  }
  pad.addEventListener('pointerup', endMove);
  pad.addEventListener('pointercancel', endMove);

  function setFireButton(button: HTMLButtonElement, active: boolean): void {
    button.style.transform = active ? 'translateY(2px) scale(0.94)' : '';
    button.style.background = active ? PAL.GOLD : PAL.CRIMSON;
    button.style.color = active ? PAL.INK : PAL.BONE;
  }
  function setFireFromButton(button: HTMLButtonElement): void {
    controls.fireDx = Number(button.dataset.dx);
    controls.fireDy = Number(button.dataset.dy);
    controls.fireActive = true;
    for (const b of fireButtons) setFireButton(b, b === button);
  }
  for (const b of fireButtons) {
    b.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      firePointer = event.pointerId;
      setFireFromButton(b);
    });
  }
  window.addEventListener('pointermove', (event) => {
    if (event.pointerId !== firePointer) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const button = hit instanceof HTMLElement ? hit.closest('button[data-fire-dir]') : null;
    if (button instanceof HTMLButtonElement) setFireFromButton(button);
  });
  function endFire(event: PointerEvent): void {
    if (event.pointerId !== firePointer) return;
    firePointer = -1;
    controls.fireActive = false;
    for (const b of fireButtons) setFireButton(b, false);
  }
  window.addEventListener('pointerup', endFire);
  window.addEventListener('pointercancel', endFire);

  for (const b of slotButtons) {
    b.addEventListener('click', () => {
      const index = Number(b.dataset.slot);
      if (index >= openSlots) return;
      if (selectedSlot < 0) {
        selectedSlot = index;
      } else if (selectedSlot !== index) {
        pendingSwap = { a: selectedSlot, b: index };
        selectedSlot = -1;
      } else {
        selectedSlot = -1;
      }
      refreshSlots();
    });
  }

  function refreshSlots(): void {
    for (let i = 0; i < slotButtons.length; i += 1) {
      const b = slotButtons[i];
      const charm = slots[i] ?? null;
      b.textContent = charm === null ? '' : iconForCharm(charm);
      b.disabled = i >= openSlots;
      b.style.opacity = i >= openSlots ? '0.35' : '1';
      b.style.outline = i === selectedSlot ? `2px solid ${PAL.CRIMSON}` : '';
      b.style.background = i === selectedSlot ? PAL.GOLD : PAL.DUSK;
      b.style.color = i === selectedSlot ? PAL.INK : PAL.BONE;
    }
  }

  const controls: TouchControlState = {
    moveX: 0,
    moveY: 0,
    fireActive: false,
    fireDx: 1,
    fireDy: 0,
    consumeSwap(): { a: number; b: number } | null {
      const result = pendingSwap;
      pendingSwap = null;
      return result;
    },
  };

  function redrawPortrait(): void {
    drawPortrait(portrait, mood, Math.floor(performance.now() / 1800) % 4 === 3 && Math.floor(performance.now() / 120) % 2 === 0);
    requestAnimationFrame(redrawPortrait);
  }
  redrawPortrait();

  return {
    left,
    right,
    controls,
    resize(leftWidth: number, rightWidth: number): void {
      left.style.width = `${Math.max(0, leftWidth)}px`;
      right.style.width = `${Math.max(0, rightWidth)}px`;
      const compact = leftWidth < 118 || rightWidth < 118;
      pad.style.width = compact ? '88px' : '112px';
      pad.style.height = compact ? '88px' : '112px';
      diamond.style.width = compact ? '96px' : '122px';
      diamond.style.height = compact ? '96px' : '122px';
      portrait.style.width = compact ? '56px' : '72px';
      portrait.style.height = compact ? '56px' : '72px';
    },
    setSlots(nextSlots: readonly (CharmId | null)[], nextOpenSlots: number): void {
      slots = nextSlots;
      openSlots = nextOpenSlots;
      refreshSlots();
    },
    setPortraitMood(nextMood: 'normal' | 'demon' | 'scared'): void {
      mood = nextMood;
    },
    setGrazeCharge(active: boolean): void {
      slotsBox.style.boxShadow = active ? `0 0 12px ${PAL.GOLD}` : '';
    },
  };
}
