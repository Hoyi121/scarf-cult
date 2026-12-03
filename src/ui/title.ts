import { PAL } from '../data/palette';

export type SeedChoice = 'daily' | 'random';

export interface TitleOverlay {
  readonly element: HTMLDivElement;
  show(): void;
  hide(): void;
  visible(): boolean;
  destroy(): void;
}

function alpha(hex: string, a: number): string {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}

export function createTitleOverlay(onStart: (choice: SeedChoice) => void): TitleOverlay {
  const element = document.createElement('div');
  element.dataset.testid = 'title-overlay';
  element.style.position = 'fixed';
  element.style.inset = '0';
  element.style.zIndex = '20';
  element.style.display = 'flex';
  element.style.flexDirection = 'column';
  element.style.alignItems = 'center';
  element.style.justifyContent = 'center';
  element.style.background = alpha(PAL.INK, 0.58);
  element.style.color = PAL.BONE;
  element.style.fontFamily = 'system-ui, sans-serif';
  element.style.textAlign = 'center';
  element.style.touchAction = 'none';

  const title = document.createElement('div');
  title.textContent = 'SCARF.CULT';
  title.style.fontSize = '42px';
  title.style.fontWeight = '900';
  title.style.letterSpacing = '0.08em';
  title.style.color = PAL.CRIMSON;
  title.style.textShadow = `2px 2px 0 ${PAL.INK}`;

  const subtitle = document.createElement('div');
  subtitle.textContent = '咒巾猫';
  subtitle.style.marginTop = '4px';
  subtitle.style.fontSize = '18px';
  subtitle.style.color = PAL.GOLD;

  const hint = document.createElement('div');
  hint.textContent = '任意输入开始 · 横屏双摇杆';
  hint.style.margin = '18px 0 10px';
  hint.style.fontSize = '13px';
  hint.style.color = PAL.BONE;

  const row = document.createElement('div');
  row.style.display = 'flex';
  row.style.gap = '12px';

  function makeButton(choice: SeedChoice, label: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.dataset.seedChoice = choice;
    button.dataset.testid = choice === 'daily' ? 'start-daily' : 'start-random';
    button.textContent = label;
    button.style.border = `2px solid ${PAL.BONE}`;
    button.style.background = PAL.DUSK;
    button.style.color = PAL.BONE;
    button.style.padding = '10px 18px';
    button.style.fontSize = '16px';
    button.style.fontWeight = '700';
    button.style.borderRadius = '0';
    button.style.touchAction = 'none';
    return button;
  }

  const daily = makeButton('daily', '每日种子');
  const random = makeButton('random', '随机');
  row.append(daily, random);
  element.append(title, subtitle, hint, row);

  let visible = true;
  let started = false;
  const start = (choice: SeedChoice): void => {
    if (started) return;
    started = true;
    onStart(choice);
  };

  element.addEventListener('pointerdown', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>('[data-seed-choice]');
    start(button?.dataset.seedChoice === 'random' ? 'random' : 'daily');
  });
  element.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>('[data-seed-choice]');
    if (button) start(button.dataset.seedChoice === 'random' ? 'random' : 'daily');
  });

  const keyHandler = (event: KeyboardEvent): void => {
    if (!visible || event.key === 'Tab') return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('[data-seed-choice]') !== null) return;
    start('daily');
  };
  window.addEventListener('keydown', keyHandler);
  queueMicrotask(() => {
    if (visible) daily.focus({ preventScroll: true });
  });

  return {
    element,
    show(): void {
      visible = true;
      started = false;
      element.style.display = 'flex';
      daily.focus({ preventScroll: true });
    },
    hide(): void {
      visible = false;
      element.style.display = 'none';
    },
    visible(): boolean {
      return visible;
    },
    destroy(): void {
      window.removeEventListener('keydown', keyHandler);
      element.remove();
    },
  };
}
