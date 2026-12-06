export interface SafeAreaInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ViewportInfo {
  width: number;
  height: number;
  safeArea: SafeAreaInsets;
}

export interface PlatformAdapter {
  createCanvas(): unknown;
  onTouchStart(cb: (x: number, y: number, id: number) => void): void;
  onTouchMove(cb: (x: number, y: number, id: number) => void): void;
  onTouchEnd(cb: (x: number, y: number, id: number) => void): void;
  requestFrame(cb: () => void): void;
  playTone(freq: number, durationMs: number): void;
  storageGet(key: string): string | null;
  storageSet(key: string, value: string): void;
  viewport?(): ViewportInfo;
}

export interface WxWindowInfo {
  windowWidth: number;
  windowHeight: number;
  safeArea?: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width?: number;
    height?: number;
  };
}

export interface WxApi {
  createCanvas(): { width: number; height: number; getContext(type: '2d'): unknown };
  onTouchStart(cb: (e: { touches: { clientX: number; clientY: number; identifier: number }[] }) => void): void;
  onTouchMove(cb: (e: { touches: { clientX: number; clientY: number; identifier: number }[] }) => void): void;
  onTouchEnd(cb: (e: { changedTouches: { clientX: number; clientY: number; identifier: number }[] }) => void): void;
  requestAnimationFrame?(cb: () => void): number;
  createInnerAudioContext?(): { src: string; play(): void; onError?(cb: () => void): void };
  getSystemInfoSync?(): WxWindowInfo;
  getWindowInfo?(): WxWindowInfo;
  showShareMenu?(options: { withShareTicket?: boolean; menus?: string[] }): void;
  onShareAppMessage?(cb: () => { title: string }): void;
  getStorageSync?(key: string): string;
  setStorageSync?(key: string, value: string): void;
}

declare global {
  var wx: WxApi | undefined;
}

function readWxViewport(wxApi: WxApi): ViewportInfo {
  const windowInfo = wxApi.getWindowInfo?.();
  const systemInfo = wxApi.getSystemInfoSync?.();
  const info = windowInfo ?? systemInfo;
  const width = Math.max(0, info?.windowWidth ?? 0);
  const height = Math.max(0, info?.windowHeight ?? 0);
  const safe = windowInfo?.safeArea ?? systemInfo?.safeArea;
  const direct: SafeAreaInsets = {
    left: Math.max(0, safe?.left ?? 0),
    right: Math.max(0, width - (safe?.right ?? width)),
    top: Math.max(0, safe?.top ?? 0),
    bottom: Math.max(0, height - (safe?.bottom ?? height)),
  };
  let safeArea = direct;
  const safeWidth = safe ? safe.width ?? safe.right - safe.left : 0;
  const safeHeight = safe ? safe.height ?? safe.bottom - safe.top : 0;
  if (safe && width > height && safeWidth <= safeHeight) {
    const portraitWidth = Math.max(height, safe.right);
    const portraitHeight = Math.max(width, safe.bottom);
    const portraitLeft = Math.max(0, safe.left);
    const portraitRight = Math.max(0, portraitWidth - safe.right);
    const portraitTop = Math.max(0, safe.top);
    const portraitBottom = Math.max(0, portraitHeight - safe.bottom);
    // wx exposes only portrait-up safeArea and does not distinguish landscapeLeft/Right;
    // symmetric conservative insets keep controls clear in either rotation direction.
    const horizontal = Math.max(portraitTop, portraitBottom);
    const vertical = Math.max(portraitLeft, portraitRight);
    safeArea = { left: horizontal, right: horizontal, top: vertical, bottom: vertical };
  }
  return { width, height, safeArea };
}

export interface FrameTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function computeFrameTransform(viewport: ViewportInfo, frameW: number, frameH: number): FrameTransform {
  const width = viewport.width > 0 ? viewport.width : frameW;
  const height = viewport.height > 0 ? viewport.height : frameH;
  const padLeft = viewport.safeArea.left / width * frameW;
  const padRight = viewport.safeArea.right / width * frameW;
  const padTop = viewport.safeArea.top / height * frameH;
  const padBottom = viewport.safeArea.bottom / height * frameH;
  const availableW = Math.max(1, frameW - padLeft - padRight);
  const availableH = Math.max(1, frameH - padTop - padBottom);
  const scale = Math.min(1, availableW / frameW, availableH / frameH);
  return {
    scale,
    offsetX: padLeft + (availableW - frameW * scale) / 2,
    offsetY: padTop + (availableH - frameH * scale) / 2,
  };
}

export function viewportPointToFrame(x: number, y: number, viewport: ViewportInfo, transform: FrameTransform, frameW: number, frameH: number): { x: number; y: number } {
  const width = viewport.width > 0 ? viewport.width : frameW;
  const height = viewport.height > 0 ? viewport.height : frameH;
  return {
    x: (x / width * frameW - transform.offsetX) / transform.scale,
    y: (y / height * frameH - transform.offsetY) / transform.scale,
  };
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
    viewport() { return readWxViewport(wxApi); },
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
    viewport() {
      return {
        width: win.innerWidth,
        height: win.innerHeight,
        safeArea: { left: 0, right: 0, top: 0, bottom: 0 },
      };
    },
  };
}
