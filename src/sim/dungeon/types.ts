export type Dir = 'N' | 'E' | 'S' | 'W';
export type RoomType = 'start' | 'combat' | 'treasure' | 'altar' | 'boss' | 'casino';

export interface SafeZone {
  readonly tx: number;
  readonly ty: number;
  readonly r: number;
}

export interface RoomNode {
  readonly id: number;
  readonly floor: number;
  readonly gx: number;
  readonly gy: number;
  type: RoomType;
  doors: Record<Dir, number | null>;
  depth: number;
  isDeadEnd: boolean;
  templateId: string;
  readonly entrySpawn: Readonly<Record<Dir, SafeZone>>;
  readonly enemyMinDistFromEntry: number;
  cleared: boolean;
  rewardTaken: boolean;
}

export interface DungeonGraph {
  readonly seed: number;
  readonly floor: number;
  readonly gridW: 9;
  readonly gridH: 8;
  readonly rooms: readonly RoomNode[];
  readonly cell: Int16Array;
  readonly startId: number;
  readonly bossId: number;
  readonly attempts: number;
}
