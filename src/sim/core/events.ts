export const EV_NONE = 0;
export const EV_FIRE = 1;
export const EV_WALL = 2;
export const EV_EXPIRE = 3;
export const EV_HITSTOP = 4;
export const EV_HIT = 5;
export const EV_DEATH = 6;
export const EV_GRAZE = 7;
export const EV_DOOR = 8;
export const EV_PLAYER_HIT = 9;
export const EV_AWAKEN = 10;
export const EV_CASINO = 11;

export type SimEventType = typeof EV_NONE | typeof EV_FIRE | typeof EV_WALL | typeof EV_EXPIRE | typeof EV_HITSTOP | typeof EV_HIT | typeof EV_DEATH | typeof EV_GRAZE | typeof EV_DOOR | typeof EV_PLAYER_HIT | typeof EV_AWAKEN | typeof EV_CASINO;

export interface SimEvent {
  type: SimEventType;
  a: number;
  b: number;
  c: number;
  d: number;
}

export interface SimEventBuffer {
  readonly capacity: number;
  readonly items: readonly SimEvent[];
  count: number;
  dropped: number;
}

export function createEventBuffer(capacity = 128): SimEventBuffer {
  const items: SimEvent[] = [];
  for (let i = 0; i < capacity; i += 1) {
    items.push({ type: EV_NONE, a: 0, b: 0, c: 0, d: 0 });
  }
  return { capacity, items, count: 0, dropped: 0 };
}

export function clearEvents(events: SimEventBuffer): void {
  events.count = 0;
  events.dropped = 0;
}

export function pushEvent(events: SimEventBuffer, type: SimEventType, a: number, b: number, c: number, d: number): void {
  if (events.count >= events.capacity) {
    events.dropped += 1;
    return;
  }
  const ev = events.items[events.count];
  ev.type = type;
  ev.a = a;
  ev.b = b;
  ev.c = c;
  ev.d = d;
  events.count += 1;
}
