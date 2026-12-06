export interface SigilState {
  x: number;
  y: number;
  radius: number;
  ticksLeft: number;
  tickTimer: number;
  tickDamage: number;
  tier: 1 | 2 | 3;
  zapTimer: number;
  zapDamage: number;
  zapInterval: number;
  slowInside: number;
}

export function addSigil(sigils: SigilState[], x: number, y: number, radius: number, ticksLeft: number, tickInterval: number, tickDamage: number, maxActive: number, tier: 1 | 2 | 3 = 1, zapDamage = 0, zapInterval = 60, slowInside = 0): void {
  sigils.push({ x, y, radius, ticksLeft, tickTimer: tickInterval, tickDamage, tier, zapTimer: zapInterval, zapDamage, zapInterval, slowInside });
  while (sigils.length > maxActive) sigils.shift();
}
