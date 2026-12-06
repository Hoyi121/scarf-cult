export type EntityId = number;
export type Tick = number & { readonly __brand: 'Tick' };
export type FixedDt = number & { readonly __brand: 'FixedDt' };
export const SIM_DT = (1 / 60) as FixedDt;
export type Generation = 0 | 1 | 2;
export const WALL: EntityId = -1;

export interface InputFrame {
  readonly moveX: number;
  readonly moveY: number;
  readonly aim: number;
  readonly autoAim: boolean;
  readonly fire: boolean;
  readonly firePressed: boolean;
  readonly item: 0 | 1 | 2 | 3;
  readonly interact: boolean;
  readonly swapA: number;
  readonly swapB: number;
  readonly draft: number;
}

export function inputFrame(): InputFrame {
  return {
    moveX: 0,
    moveY: 0,
    aim: 0,
    autoAim: true,
    fire: false,
    firePressed: false,
    item: 0,
    interact: false,
    swapA: -1,
    swapB: -1,
    draft: 0,
  };
}
