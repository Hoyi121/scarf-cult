import { SPRITE_MANIFEST, type SpriteName } from '../generated/sprites-manifest';

interface ImageLike {
  src: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
}

interface MiniGameImageApi {
  createImage?: () => ImageLike;
}

type LoaderStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

let status: LoaderStatus = 'idle';
let image: unknown = null;
let version = 0;
let retriedDotPath = false;
const preparedContexts = new WeakSet<object>();

function createPlatformImage(): ImageLike | null {
  if (typeof Image !== 'undefined') {
    const img = new Image() as HTMLImageElement & ImageLike;
    return img;
  }
  const ttApi = (globalThis as { tt?: MiniGameImageApi }).tt;
  if (ttApi?.createImage !== undefined) return ttApi.createImage();
  const wxApi = (globalThis as { wx?: MiniGameImageApi }).wx;
  if (wxApi?.createImage !== undefined) return wxApi.createImage();
  return null;
}

function startLoad(path: string): void {
  const img = createPlatformImage();
  if (img === null) {
    status = 'unavailable';
    return;
  }
  status = 'loading';
  img.onload = () => {
    image = img;
    status = 'ready';
    version += 1;
  };
  img.onerror = () => {
    if (!retriedDotPath && !path.startsWith('./')) {
      retriedDotPath = true;
      startLoad(`./${path}`);
    } else {
      status = 'unavailable';
    }
  };
  img.src = path;
}

export function primeSpriteAtlas(): void {
  if (status !== 'idle') return;
  startLoad(SPRITE_MANIFEST.image);
}

export function spriteAtlasVersion(): number {
  primeSpriteAtlas();
  return version;
}

export function spriteAtlasReady(): boolean {
  primeSpriteAtlas();
  return status === 'ready';
}

export function hasSprite(name: string): name is SpriteName {
  return Object.prototype.hasOwnProperty.call(SPRITE_MANIFEST.frames, name);
}

export interface SpriteDrawOptions {
  width?: number;
  height?: number;
  rotation?: number;
  flipX?: boolean;
  alpha?: number;
}

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  name: SpriteName,
  x: number,
  y: number,
  options: SpriteDrawOptions = {},
): boolean {
  primeSpriteAtlas();
  if (status !== 'ready' || image === null) return false;
  const frame = SPRITE_MANIFEST.frames[name];
  const frameW = frame[2];
  const frameH = frame[3];
  const dw = options.width ?? frameW;
  const dh = options.height ?? frameH;
  const scaleX = dw / frameW;
  const scaleY = dh / frameH;
  if (!preparedContexts.has(ctx)) {
    ctx.imageSmoothingEnabled = false;
    preparedContexts.add(ctx);
  }
  ctx.save();
  if (options.alpha !== undefined) ctx.globalAlpha *= options.alpha;
  ctx.translate(Math.round(x), Math.round(y));
  if (options.rotation !== undefined) ctx.rotate(options.rotation);
  if (options.flipX === true) ctx.scale(-1, 1);
  ctx.drawImage(
    image as CanvasImageSource,
    frame[0],
    frame[1],
    frameW,
    frameH,
    Math.round(-frame[4] * scaleX),
    Math.round(-frame[5] * scaleY),
    Math.round(dw),
    Math.round(dh),
  );
  ctx.restore();
  return true;
}
