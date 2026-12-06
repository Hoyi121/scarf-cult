const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

const floatBuffer = new ArrayBuffer(8);
const floatView = new DataView(floatBuffer);

export function fnv1a32String(text: string, seed = FNV_OFFSET): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i) & 0xff;
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

export function hashUint32(h: number, value: number): number {
  let x = value >>> 0;
  for (let i = 0; i < 4; i += 1) {
    h ^= x & 0xff;
    h = Math.imul(h, FNV_PRIME);
    x >>>= 8;
  }
  return h >>> 0;
}

export function hashInt32(h: number, value: number): number {
  return hashUint32(h, value >>> 0);
}

export function hashFloat64(h: number, value: number): number {
  floatView.setFloat64(0, value, false);
  for (let i = 0; i < 8; i += 1) {
    h ^= floatView.getUint8(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

export function hashBoolean(h: number, value: boolean): number {
  return hashUint32(h, value ? 1 : 0);
}

export function hashString(h: number, value: string): number {
  h = hashUint32(h, value.length);
  return fnv1a32String(value, h);
}

export function fnvOffset(): number {
  return FNV_OFFSET >>> 0;
}
