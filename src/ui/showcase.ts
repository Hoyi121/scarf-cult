import { PAL } from '../data/palette';
import type { CharmId } from '../sim/pipeline/types';

export interface ShowcaseActions {
  applyPreset(slots: readonly CharmId[]): void;
  resetTargets(): void;
  toggleTargets(): void;
  clearScarf(): void;
  randomizeScarf(): void;
  teleportBoss(): void;
  teleportBoss2(): void;
  fullPreset(): void;
  addCoins(): void;
  openDraftNow(): void;
  awakenFirst(): void;
  teleportCasino(): void;
  fullAwakenedPreset(): void;
}

export interface ShowcaseBar {
  readonly element: HTMLDivElement;
  readonly toggleButton: HTMLButtonElement;
  toggle(): void;
  setStats(fps: number, playerBullets: number, enemyBullets: number): void;
  visible(): boolean;
}

const PRESETS: readonly { readonly name: string; readonly slots: readonly CharmId[] }[] = [
  { name: '卫星绞肉', slots: ['cracked_bell', 'orbit_whisker', 'catnip_ember'] },
  { name: '四联秘社祭坛', slots: ['hairball_sac', 'pentagram_stamp', 'twin_button'] },
  { name: '极速裂变巨炮', slots: ['cracked_bell', 'heavy_yarn', 'return_spool'] },
  { name: '隔墙弹球爆破', slots: ['ricochet_claw', 'hairball_sac', 'blood_fang'] },
  { name: '替身黑洞绞杀', slots: ['mimic_stitch', 'gravity_knot', 'static_fur'] },
  { name: '全屏镜像骨骰', slots: ['mirror_yarn', 'bone_dice', 'cracked_bell', 'pentagram_stamp'] },
];

function styleButton(button: HTMLButtonElement): void {
  button.type = 'button';
  button.style.border = `1px solid ${PAL.GOLD}`;
  button.style.background = PAL.DUSK;
  button.style.color = PAL.BONE;
  button.style.font = '700 12px system-ui, sans-serif';
  button.style.padding = '5px 7px';
  button.style.margin = '2px';
  button.style.touchAction = 'manipulation';
}

export function createShowcaseBar(root: HTMLElement, actions: ShowcaseActions): ShowcaseBar {
  const toggleButton = document.createElement('button');
  toggleButton.dataset.testid = 'showcase-toggle';
  toggleButton.type = 'button';
  toggleButton.textContent = '眼';
  toggleButton.style.position = 'fixed';
  toggleButton.style.right = 'max(8px, env(safe-area-inset-right))';
  toggleButton.style.top = '112px';
  toggleButton.style.zIndex = '32';
  toggleButton.style.width = '32px';
  toggleButton.style.height = '32px';
  toggleButton.style.padding = '0';
  toggleButton.style.border = `2px solid ${PAL.CRIMSON}`;
  toggleButton.style.borderRadius = '50%';
  toggleButton.style.background = PAL.INK;
  toggleButton.style.color = PAL.GOLD;
  toggleButton.style.font = '900 14px system-ui, sans-serif';

  const element = document.createElement('div');
  element.dataset.testid = 'showcase-drawer';
  element.style.position = 'fixed';
  element.style.right = '46px';
  element.style.top = '52px';
  element.style.zIndex = '31';
  element.style.width = '188px';
  element.style.padding = '5px';
  element.style.maxHeight = 'calc(100vh - 60px)';
  element.style.overflowY = 'auto';
  element.style.background = 'rgba(20,16,19,0.94)';
  element.style.border = `2px solid ${PAL.GOLD}`;
  element.style.boxShadow = `0 0 14px rgba(217,43,58,0.35)`;
  element.style.display = 'none';
  element.style.color = PAL.BONE;
  element.style.font = '700 12px system-ui, sans-serif';
  element.style.touchAction = 'manipulation';

  const title = document.createElement('div');
  title.textContent = '秘社展演抽屉 F9';
  title.style.color = PAL.GOLD;
  title.style.marginBottom = '2px';
  element.append(title);

  for (const preset of PRESETS) {
    const button = document.createElement('button');
    styleButton(button);
    button.textContent = preset.name;
    button.style.width = '100%';
    button.addEventListener('click', () => actions.applyPreset(preset.slots));
    element.append(button);
  }

  const row = document.createElement('div');
  row.style.display = 'flex';
  row.style.flexWrap = 'wrap';
  const reset = document.createElement('button');
  styleButton(reset);
  reset.textContent = '重置靶子怪';
  reset.addEventListener('click', actions.resetTargets);
  const toggleTargets = document.createElement('button');
  styleButton(toggleTargets);
  toggleTargets.textContent = '靶子开关';
  toggleTargets.addEventListener('click', actions.toggleTargets);
  const clear = document.createElement('button');
  styleButton(clear);
  clear.textContent = '清空围巾';
  clear.addEventListener('click', actions.clearScarf);
  const random = document.createElement('button');
  styleButton(random);
  random.textContent = '随机4格';
  random.addEventListener('click', actions.randomizeScarf);
  const boss = document.createElement('button');
  styleButton(boss);
  boss.textContent = '传送1层Boss';
  boss.addEventListener('click', actions.teleportBoss);
  const boss2 = document.createElement('button');
  styleButton(boss2);
  boss2.textContent = '传送2层Boss';
  boss2.addEventListener('click', actions.teleportBoss2);
  const full = document.createElement('button');
  styleButton(full);
  full.textContent = '满配神装预设';
  full.addEventListener('click', actions.fullPreset);
  const coins = document.createElement('button');
  styleButton(coins);
  coins.textContent = '+50猫币';
  coins.dataset.testid = 'showcase-add-coins';
  coins.addEventListener('click', actions.addCoins);
  const draftNow = document.createElement('button');
  styleButton(draftNow);
  draftNow.textContent = '弹出三选一';
  draftNow.dataset.testid = 'showcase-open-draft';
  draftNow.addEventListener('click', actions.openDraftNow);
  const awaken = document.createElement('button');
  styleButton(awaken);
  awaken.textContent = '首位直升★★★';
  awaken.dataset.testid = 'showcase-awaken-first';
  awaken.addEventListener('click', actions.awakenFirst);
  const casinoTp = document.createElement('button');
  styleButton(casinoTp);
  casinoTp.textContent = '传送秘社赌坊';
  casinoTp.dataset.testid = 'showcase-teleport-casino';
  casinoTp.addEventListener('click', actions.teleportCasino);
  const fullStar = document.createElement('button');
  styleButton(fullStar);
  fullStar.textContent = '全★★★神装';
  fullStar.dataset.testid = 'showcase-full-awakened';
  fullStar.addEventListener('click', actions.fullAwakenedPreset);
  row.append(reset, toggleTargets, clear, random, boss, boss2, full, coins, draftNow, awaken, casinoTp, fullStar);
  element.append(row);

  const statsToggle = document.createElement('button');
  styleButton(statsToggle);
  statsToggle.dataset.testid = 'showcase-stats-toggle';
  statsToggle.textContent = '隐藏FPS/弹幕';
  statsToggle.style.width = '100%';
  element.append(statsToggle);

  const stats = document.createElement('div');
  stats.dataset.testid = 'showcase-stats';
  stats.style.marginTop = '3px';
  stats.style.color = PAL.BONE;
  stats.textContent = 'FPS -- 弹 --/--';
  element.append(stats);
  let statsVisible = true;
  statsToggle.addEventListener('click', () => {
    statsVisible = !statsVisible;
    stats.style.display = statsVisible ? 'block' : 'none';
    statsToggle.textContent = statsVisible ? '隐藏FPS/弹幕' : '显示FPS/弹幕';
  });

  root.append(element);

  let open = false;
  function toggle(): void {
    open = !open;
    element.style.display = open ? 'block' : 'none';
    toggleButton.style.background = open ? PAL.CRIMSON : PAL.INK;
    toggleButton.style.color = open ? PAL.BONE : PAL.GOLD;
  }

  toggleButton.addEventListener('click', toggle);
  return {
    element,
    toggleButton,
    toggle,
    setStats(fps: number, playerBullets: number, enemyBullets: number): void {
      stats.textContent = `FPS ${fps.toFixed(0)} 弹 ${playerBullets}/${enemyBullets}`;
    },
    visible(): boolean {
      return open;
    },
  };
}
