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
