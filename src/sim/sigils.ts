export interface SigilState {
  x: number;
  y: number;
  radius: number;
  ticksLeft: number;
  tickTimer: number;
  tickDamage: number;
}

export function addSigil(sigils: SigilState[], x: number, y: number, radius: number, ticksLeft: number, tickInterval: number, tickDamage: number, maxActive: number): void {
  sigils.push({ x, y, radius, ticksLeft, tickTimer: tickInterval, tickDamage });
  while (sigils.length > maxActive) sigils.shift();
}
