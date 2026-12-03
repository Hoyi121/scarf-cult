export type Dir = 'N' | 'E' | 'S' | 'W';
export type RoomType = 'start' | 'combat' | 'treasure' | 'altar' | 'boss';

export interface SafeZone {
  readonly tx: number;
  readonly ty: number;
  readonly r: number;
}

export interface RoomNode {
  readonly id: number;
  readonly gx: number;
  readonly gy: number;
  readonly type: RoomType;
  readonly doors: Readonly<Record<Dir, number | null>>;
  readonly depth: number;
  readonly isDeadEnd: boolean;
  readonly templateId: string;
  readonly entrySpawn: Readonly<Record<Dir, SafeZone>>;
  readonly enemyMinDistFromEntry: number;
  cleared: boolean;
  rewardTaken: boolean;
}

export interface DungeonGraph {
  readonly seed: number;
  readonly gridW: 9;
  readonly gridH: 8;
  readonly rooms: readonly RoomNode[];
  readonly cell: Int16Array;
  readonly startId: number;
  readonly bossId: number;
  readonly attempts: number;
}
