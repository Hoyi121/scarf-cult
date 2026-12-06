const PI = 3.141592653589793;
const TWO_PI = 6.283185307179586;
const HALF_PI = 1.5707963267948966;

export function normalizeAngle(angle: number): number {
  let a = angle % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a;
}

export function sinApprox(angle: number): number {
  let x = normalizeAngle(angle);
  let sign = 1;
  if (x > PI) {
    x -= PI;
    sign = -1;
  }
  if (x > HALF_PI) x = PI - x;

  const x2 = x * x;
  return sign * x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 * (1 / 6227020800)))))));
}

export function cosApprox(angle: number): number {
  return sinApprox(angle + HALF_PI);
}

export function angleFromQuantum(quantum: number): number {
  return normalizeAngle((quantum / 1024) * TWO_PI);
}

export { PI, TWO_PI, HALF_PI };
