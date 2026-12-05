export interface PlatformAdapter {
  createCanvas(): unknown;
  onTouchStart(cb: (x: number, y: number, id: number) => void): void;
  onTouchMove(cb: (x: number, y: number, id: number) => void): void;
  onTouchEnd(cb: (x: number, y: number, id: number) => void): void;
  requestFrame(cb: () => void): void;
  playTone(freq: number, durationMs: number): void;
  storageGet(key: string): string | null;
  storageSet(key: string, value: string): void;
}

export interface WxApi {
  createCanvas(): { width: number; height: number; getContext(type: '2d'): unknown };
  onTouchStart(cb: (e: { touches: { clientX: number; clientY: number; identifier: number }[] }) => void): void;
  onTouchMove(cb: (e: { touches: { clientX: number; clientY: number; identifier: number }[] }) => void): void;
  onTouchEnd(cb: (e: { changedTouches: { clientX: number; clientY: number; identifier: number }[] }) => void): void;
  requestAnimationFrame?(cb: () => void): number;
  createInnerAudioContext?(): { src: string; play(): void; onError?(cb: () => void): void };
  getSystemInfoSync?(): { windowWidth: number; windowHeight: number };
  getStorageSync?(key: string): string;
  setStorageSync?(key: string, value: string): void;
}

declare global {
  var wx: WxApi | undefined;
}

export function createWxAdapter(wxApi: WxApi): PlatformAdapter {
  return {
    createCanvas: () => wxApi.createCanvas(),
    onTouchStart(cb) { wxApi.onTouchStart((e) => { for (const t of e.touches) cb(t.clientX, t.clientY, t.identifier); }); },
    onTouchMove(cb) { wxApi.onTouchMove((e) => { for (const t of e.touches) cb(t.clientX, t.clientY, t.identifier); }); },
    onTouchEnd(cb) { wxApi.onTouchEnd((e) => { for (const t of e.changedTouches) cb(t.clientX, t.clientY, t.identifier); }); },
    requestFrame(cb) {
      if (wxApi.requestAnimationFrame) wxApi.requestAnimationFrame(cb);
      else setTimeout(cb, 16);
    },
    playTone() {
      // 微信无 Web Audio 保证；音频失败时静默降级，不打断游戏逻辑。
      try {
        const audio = wxApi.createInnerAudioContext?.();
        if (audio) audio.play();
      } catch {
        // WAV/inner-audio 不支持时按设计要求静默降级。
      }
    },
    storageGet(key) { try { return wxApi.getStorageSync?.(key) ?? null; } catch { return null; } },
    storageSet(key, value) { try { wxApi.setStorageSync?.(key, value); } catch { /* storage optional */ } },
  };
}

export function createWebAdapter(doc: Document, win: Window): PlatformAdapter {
  function bind(type: string, cb: (x: number, y: number, id: number) => void): void {
    const listener = (event: PointerEvent): void => cb(event.clientX, event.clientY, event.pointerId);
    win.addEventListener(type, listener as EventListener);
  }
  return {
    createCanvas: () => doc.createElement('canvas'),
    onTouchStart(cb) { bind('pointerdown', cb); },
    onTouchMove(cb) { bind('pointermove', cb); },
    onTouchEnd(cb) { bind('pointerup', cb); },
    requestFrame(cb) { win.requestAnimationFrame(cb); },
    playTone(freq, durationMs) {
      const audioWindow = win as Window & { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctor = audioWindow.AudioContext ?? audioWindow.webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.value = 0.03;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationMs / 1000);
      osc.addEventListener('ended', () => void ctx.close());
    },
    storageGet(key) { try { return win.localStorage.getItem(key); } catch { return null; } },
    storageSet(key, value) { try { win.localStorage.setItem(key, value); } catch { /* storage optional */ } },
  };
}
