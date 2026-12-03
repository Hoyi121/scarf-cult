export interface Splitmix32 {
  state: number;
  next(): number;
}

export function splitmix32(seed: number): Splitmix32 {
  const sm: Splitmix32 = {
    state: seed | 0,
    next(): number {
      sm.state = (sm.state + 0x9e3779b9) | 0;
      let z = sm.state;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
      return (z ^ (z >>> 16)) >>> 0;
    },
  };
  return sm;
}
