import { describe, expect, it } from 'vitest';
import { ZONES } from '../src/platform/canvas-controls';
import { drawFrameUi, type FrameUiState } from '../src/render/frame';
import { createSim } from '../src/sim/index';

function captureTextContext(): { ctx: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = [];
  const ctx = new Proxy({}, {
    get(_target, prop) {
      if (prop === 'fillText') return (text: unknown) => { texts.push(String(text)); };
      return () => undefined;
    },
    set() { return true; },
  }) as CanvasRenderingContext2D;
  return { ctx, texts };
}

function titleView(overrides: Partial<FrameUiState> = {}): FrameUiState {
  return {
    mode: 'title',
    moveActive: false,
    moveKnobX: 0,
    moveKnobY: 0,
    fireDir: -1,
    selectedSlot: -1,
    muted: false,
    showcaseOpen: false,
    portraitMood: 'normal',
    statsText: '',
    resultText: '',
    ...overrides,
  };
}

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

  it('keeps web title copy by default and supports wx compliance overrides', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1234);
    const web = captureTextContext();
    drawFrameUi(web.ctx, sim, titleView(), 0);
    expect(web.texts).toContain('SCARF.CULT');
    expect(web.texts).toContain('WASD 移动 · 方向键射击 · 触屏两侧祭坛操作');
    expect(web.texts).toContain('抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。');

    const wx = captureTextContext();
    drawFrameUi(wx.ctx, sim, titleView({
      titleSubtitle: 'SCARF.CAT',
      controlsHint: '左侧轮盘移动 · 右侧四向按键攻击',
    }), 0);
    expect(wx.texts).toContain('SCARF.CAT');
    expect(wx.texts).toContain('左侧轮盘移动 · 右侧四向按键攻击');
    expect(wx.texts).not.toContain('WASD 移动 · 方向键射击 · 触屏两侧祭坛操作');
  });

  it('can hide the wx debug eye while keeping mute visible', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1234);
    const hidden = captureTextContext();
    drawFrameUi(hidden.ctx, sim, titleView({ mode: 'game', hideDebug: true }), 0);
    expect(hidden.texts).toContain('静音');
    expect(hidden.texts).not.toContain('眼');
  });
});
