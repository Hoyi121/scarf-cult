export function len(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

export function normalizeInto(x: number, y: number, out: { x: number; y: number }): void {
  const l = len(x, y);
  if (l <= 0) {
    out.x = 0;
    out.y = 0;
    return;
  }
  out.x = x / l;
  out.y = y / l;
}
