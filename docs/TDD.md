# docs/TDD.md — 咒巾猫 / SCARF.CULT 技术架构规格书 TDD-01（最终版）

## 1. 架构决策
### ADR-1 技术栈
- TypeScript 5（strict）+ HTML5 Canvas 2D + Web Audio API。运行时零依赖，不用 Phaser。
- 构建 Vite，单测 Vitest，端到端 Playwright，CLI 用 tsx。Node 22。
- 首包 gzip < 150KB。

### ADR-2 围巾管线：有序中间件链 + 固定钩子
- 围巾是长度 `MAX_SLOTS = 6` 的有序槽位数组，开局开放 `START_SLOTS = 4` 格，未开放槽位必须为 null，空槽跳过。
- 同一段内按槽位从左到右执行，后一个饰物看到的是前一个的输出，所以 `[A,B] ≠ [B,A]`。
- 饰物不可重复装备。
- **分段**：生成器（kind = 'spawner'）把管线切段，生成器本身是所在段的最后一个饰物。
  - 母弹执行第 0 段。
  - 第 k 段生成器生成的子弹执行第 k+1 段（可能为空段）。
- **代数**：子弹 generation = 父代 + 1。父代 === `MAX_GENERATION`(2) 时拦截这次生成，`generationBlocked` +1。
- **子弹初始化**：
  - 继承父弹位置。方向：hit/wall/expire 取父弹当前速度方向（反射后的方向），return 取玩家当前瞄准方向。
  - 伤害乘以生成器给的倍率。
  - 父弹最后命中的敌人 `CHILD_IGNORE_TICKS = 8` 内不会被子弹命中。
  - charmState 清零。
  - 初始参数先执行所在段全部 onFire，再入池。
- **钩子**：
  - onFire 改写发射单（ShotBuffer）。
  - onTravel 依次修改速度向量。
  - onHit 依次修改 HitOutcome。
  - onExpire 只有生成器实现，只能通过 CommandSink 发出指令。
- 钩子禁止直接修改世界，只能写入预分配的指令缓冲，结算顺序见第 5 节。
- 已发射的子弹固定使用发射时的管线。换序后编译新管线，旧管线按引用计数释放；管线表容量 `PIPELINE_TABLE_CAP = 8`。
- 扩展方式：1 个饰物 = `sim/charms/` 下 1 个文件 + `sim/charms/registry.ts` 1 行。

### ADR-3 逻辑与表现解耦
- `sim/` 使用独立的 `tsconfig.sim.json`：`lib: ["ES2022"]`、`types: []`，无 DOM 类型。
- sim 对外只开放 `createSim`、`step`、`snapshot`、`hash`、`applyPipeline` 五个函数。
- sim 输出两样东西：状态（只读快照）和本 tick 事件缓冲（命中、死亡、音效编号、震屏、粒子种子、变脸）。
- render/、audio/、ui/ 只读这两样，从不写回 sim。
- 围巾 Verlet 绳链放在 `render/scarf.ts`，8 节点，不参与判定，不计入哈希。sim 只提供锚点位置和速度。
- sim 内禁止 `Math.sin`、`Math.cos`、`Math.tan`、`Math.atan2`、`Math.random`、`Date`、`performance`。
  - 三角函数用 `sim/math/trig.ts` 的多项式近似，只用加减乘除。
  - `Math.sqrt` 允许使用。
- 无头运行入口：`npm run sim -- --seed N --ticks T --bot <name> --build <CHARM,...> --out r.json`。

### ADR-4 地牢生成与确定性
- **PRNG**：mulberry32。
  - 主种子经 splitmix32 派生 5 条独立流：dungeon、loot、ai、combat、fx。
  - 所有流的内部状态计入哈希。
- **每日种子**：对 UTC 日期字符串 `YYYYMMDD` 取 FNV-1a 32 位哈希，只在 `platform/seed.ts` 读取日期，再注入 sim。
- **网格与起点**：MVP 只有 1 层，网格 9×8，起点 (4,4)。
- **房间数**：目标房间数 = `8 + rng.int(0,2)`，即 8–10 个。
- **BFS 扩展**：每个出队的格子按 N、E、S、W 顺序尝试邻居，以下条件全部满足才加入：
  - 不越界、未被占用
  - 这个邻居已有的相邻房间 ≤ 1
  - 房间数还没达到目标
  - `rng.chance(0.5)` 抽中
- **死胡同**：只有 1 个相邻房间、且不是起点的格子。
- **房间分配**：
  - Boss 房放在 depth 最大的死胡同（同 depth 时取 id 最小的）。
  - treasure、altar 依次从其余死胡同按权重 depth² 抽取。
  - 其余房间为 combat。
  - 只做 1×1 房间。
- **判废重试**：出现以下任一情况，就让 dungeon 流种子 +1 重新生成，最多 100 次，用尽就抛错：
  - 房间数不等于目标
  - 死胡同少于 3 个
  - Boss 的 depth < 3
  - 模板校验失败
- **模板选择**：用 dungeon 流从符合类型的模板里抽取。

## 2. 核心常量（src/data/tuning.ts）
```ts
export const SIM_HZ = 60;
export const MAX_GENERATION = 2;
export const PLAYER_BULLET_CAP = 300;
export const ENEMY_BULLET_CAP = 150;
export const ENEMY_CAP = 32;
export const MAX_SLOTS = 6;
export const START_SLOTS = 4;
export const START_MAX_HP_HEARTS = 4;
export const MIN_MAX_HP_HEARTS = 2;
export const HP_PER_HEART = 2;
export const ARENA_W = 480;
export const ARENA_H = 272;
export const TILE = 16;                 // 30×17 瓦片
export const PLAYER_RADIUS = 6;
export const MAX_SUBSTEP_PX = 2;
export const CHILD_IGNORE_TICKS = 8;
export const HITSTOP_TICKS = 2;
export const HITSTOP_COOLDOWN_TICKS = 6;
export const SCARF_NODES = 8;
export const FRENZY_TICKS = 480;
export const FRENZY_FIRE_INTERVAL_MUL = 0.5;
export const FRENZY_ACCEL_MUL = 0.4;
export const FRENZY_DECEL_MUL = 0.25;
export const NAUSEA_P = 0.25;
export const BOOMERANG_RETURN_RADIUS = 12;
export const DEMON_FACE_FIRE_TICKS = 12;
export const DEMON_FACE_HIT_TICKS = 30;
export const PLAYER_IFRAMES = 60;
export const PLAYER_MAX_SPEED = 2.0;     // px/tick
export const PLAYER_ACCEL = 0.4;
export const PLAYER_DECEL = 0.5;
export const FIRE_INTERVAL = 12;         // tick
export const BASE_SHOT = { speed: 4, radius: 3, damage: 1, life: 60 } as const;
export const MANUAL_AIM_DRAG_PX = 10;
export const MAX_STEPS_PER_FRAME = 5;
export const MAX_FRAME_DELTA_MS = 250;
export const AUDIO_MAX_VOICES = 16;
export const LURE_THROW_DIST = 96;
export const LURE_RADIUS = 120;
export const LURE_TICKS = 240;
export const ITEM_CAP_PER_TYPE = 3;
export const DROP_CONSUMABLE_P = 0.4;    // 战斗房清房掉落（loot 流）
export const DROP_CHARM_P = 0.2;
export const ROOM_WAVE_DELAY_TICKS = 30;
```

## 3. 调色板（src/data/palette.ts）
```ts
export const PAL = {
  BONE:    '#F2E8D5', // 小猫、高光、第 0 代子弹（实心圆）
  INK:     '#141013', // 描边、背景暗部
  CRIMSON: '#D92B3A', // 围巾、邪眼、敌人子弹、危险预警、癫狂暗角
  GOLD:    '#D9A74A', // 铃铛、宝箱、祭坛、第 1 代子弹（实心圆）、第 2 代子弹（空心菱形）
  DUSK:    '#3B3142', // 地板、墙壁、装饰
} as const;
export type PalKey = keyof typeof PAL;
```
- 玩家子弹禁止使用 CRIMSON。所有子弹加 1px INK 描边。
- `fillStyle` / `strokeStyle` 只能引用 `PAL.*`。
- 世界层像素必须是调色板颜色，或两种调色板颜色的线性混合（容差 3/255）。粒子允许半透明。

## 4. 核心 TypeScript 接口契约
```ts
// ===== sim/core/types.ts =====
export type EntityId = number;
export type Tick = number & { readonly __brand: 'Tick' };
export type FixedDt = number & { readonly __brand: 'FixedDt' };
export const SIM_DT = (1 / 60) as FixedDt;
export type Generation = 0 | 1 | 2;
export const WALL: EntityId = -1;

export interface InputFrame {          // 由 platform/input 量化；回放文件 = InputFrame[]
  readonly moveX: number;              // int -127..127
  readonly moveY: number;              // int -127..127
  readonly aim: number;                // int 0..1023（1024 档角度，0 = 东，顺时针）
  readonly autoAim: boolean;           // true 时 sim 选最近敌人（同距离取 id 小的），无敌人时沿用 aim
  readonly fire: boolean;
  readonly item: 0 | 1 | 2 | 3;        // 0 无；1 吃罐头；2 投罐头；3 猫薄荷条
  readonly interact: boolean;          // 祭坛、宝箱、拾取、出口
  readonly swapA: number;              // 换序：槽位下标 0..5；不换为 -1
  readonly swapB: number;
}

// ===== sim/rng/types.ts =====
export interface Rng { state: number; next(): number; int(lo: number, hi: number): number; chance(p: number): boolean; }
export interface RngStreams { dungeon: Rng; loot: Rng; ai: Rng; combat: Rng; fx: Rng; }
export type RngView = Pick<Rng, 'next' | 'int' | 'chance'>;  // 钩子只能拿到 combat 流

// ===== sim/bullets/types.ts =====
export type EndReason = 'hit' | 'wall' | 'expire' | 'return' | 'absorbed' | 'cleanup';

export interface BulletEntity {
  readonly poolIndex: number;
  alive: boolean;
  serial: number;                      // 每次复用 +1；外部句柄 = (poolIndex, serial)
  nextFree: number;                    // 存活时为 -1
  id: EntityId;                        // 全局单调递增
  owner: 'player' | 'enemy';
  generation: Generation;
  pipelineId: number;                  // 敌人子弹为 -1
  segment: number;
  x: number; y: number; vx: number; vy: number;
  originX: number; originY: number; originAngle: number;   // ECHO 使用
  radius: number; damage: number;
  life: number; maxLife: number;       // tick
  ending: EndReason | null;            // 已判定终止、等待结算
  lastHitId: EntityId;
  ignoreId: EntityId; ignoreUntil: Tick;
  hitIds: Int32Array;                  // 长度 MAX_SLOTS(6)，环形，防止重复命中
  hitCursor: number;
  charmState: Float64Array;            // 长度 MAX_SLOTS(6)，按槽位下标存饰物私有状态
  spawnedAt: Tick;
}

export interface BulletPool {
  readonly capacity: number;
  readonly items: readonly BulletEntity[];   // 启动时一次性分配
  freeHead: number;
  liveCount: number;
  droppedSpawns: number;
}

// ===== sim/pipeline/types.ts =====
export type CharmId =
  | 'TWIN' | 'HEAVY' | 'SWIFT' | 'YARN'
  | 'HOMING' | 'WAVE' | 'BOOMERANG'
  | 'PIERCE' | 'BOUNCE' | 'HEX'
  | 'SPLIT' | 'ECHO';

export interface ShotSpec { angle: number; speed: number; radius: number; damage: number; life: number; }
export interface ShotBuffer { count: number; readonly specs: ShotSpec[]; readonly capacity: 16; dropped: number; }

export interface HitOutcome {
  damage: number;        // 默认 = b.damage；撞墙为 0
  reflect: boolean;      // 只对 WALL 有效
  terminate: boolean;    // 默认 true
}

export interface CommandSink {
  spawnChildren(parent: Readonly<BulletEntity>, angleOffsets: readonly number[], damageMul: number, at: 'current' | 'origin'): void;
  applyStatus(target: EntityId, status: 'hex', ticks: number): void;
  sfx(id: SfxId): void;
}

export interface WorldView {
  readonly playerX: number; readonly playerY: number; readonly playerAim: number;
  nearestEnemy(x: number, y: number, maxDist: number): EntityId;   // 无则返回 -1；同距离取 id 小的
  enemyPos(id: EntityId): { readonly x: number; readonly y: number } | null;
}

export interface CharmCtx { readonly tick: Tick; readonly slot: number; readonly world: WorldView; readonly rng: RngView; }

export interface CharmModifier {
  readonly id: CharmId;
  readonly kind: 'fire' | 'travel' | 'hit' | 'spawner';
  onFire?(ctx: CharmCtx, shots: ShotBuffer): void;
  onTravel?(ctx: CharmCtx, b: Readonly<BulletEntity>, vel: { x: number; y: number }, state: Float64Array): void;
  onHit?(ctx: CharmCtx, b: Readonly<BulletEntity>, target: EntityId, out: HitOutcome, state: Float64Array): void;
  onExpire?(ctx: CharmCtx, b: Readonly<BulletEntity>, reason: EndReason, cmd: CommandSink): void;
}

export interface CompiledSegment {
  readonly index: number;
  readonly charms: readonly CharmModifier[];   // 保持槽位顺序
  readonly slots: readonly number[];
  readonly spawner: CharmModifier | null;
}

export interface ScarfPipeline {
  readonly id: number;
  readonly slots: readonly (CharmId | null)[]; // 长度 6
  readonly segments: readonly CompiledSegment[];
  refCount: number;
}
export type CharmRegistry = Readonly<Record<CharmId, CharmModifier>>;
export type CompilePipeline = (slots: readonly (CharmId | null)[], openSlots: number, registry: CharmRegistry) => ScarfPipeline;

// ===== sim/dungeon/types.ts =====
export type Dir = 'N' | 'E' | 'S' | 'W';
export type RoomType = 'start' | 'combat' | 'treasure' | 'altar' | 'boss';
export interface SafeZone { readonly tx: number; readonly ty: number; readonly r: number; }

export interface RoomNode {
  readonly id: number;
  readonly gx: number; readonly gy: number;
  readonly type: RoomType;
  readonly doors: Readonly<Record<Dir, number | null>>;
  readonly depth: number;
  readonly isDeadEnd: boolean;
  readonly templateId: string;
  readonly entrySpawn: Readonly<Record<Dir, SafeZone>>;  // 门内 2 格，r ≥ 2
  readonly enemyMinDistFromEntry: number;                // ≥ 5 格
  cleared: boolean;
  rewardTaken: boolean;
}

export interface DungeonGraph {
  readonly seed: number;
  readonly gridW: 9; readonly gridH: 8;
  readonly rooms: readonly RoomNode[];
  readonly cell: Int16Array;          // 存房间 id，空格为 -1
  readonly startId: number; readonly bossId: number;
  readonly attempts: number;
}

// ===== sim/player/types.ts =====
export type StatusId = 'frenzy' | 'hex';
export interface StatusInstance { id: StatusId; ticksLeft: number; }
export interface BaseStats { maxSpeed: number; accel: number; decel: number; fireInterval: number; }
export interface PlayerState {
  x: number; y: number; vx: number; vy: number;
  hp: number; maxHp: number;           // 单位：半颗心
  iframes: number;
  aim: number;                         // 弧度
  fireCooldown: number;
  openSlots: number;
  charms: (CharmId | null)[];          // 长度 6
  base: Readonly<BaseStats>;           // 只读，禁止改写
  statuses: StatusInstance[];
  demonFaceTicks: number;
}
export type DeriveStats = (base: Readonly<BaseStats>, statuses: readonly StatusInstance[]) => BaseStats;

// ===== sim/index.ts =====
export interface SimConfig { readonly mode: 'run' | 'lab'; readonly startCharms: readonly CharmId[]; readonly labRoom?: string; }
export const DEFAULT_START_CHARMS: readonly CharmId[] = ['SPLIT', 'BOOMERANG'];

export interface SimulationState {
  tick: Tick;
  readonly seed: number;
  readonly rng: RngStreams;
  phase: 'playing' | 'dead' | 'victory';
  hitstop: number; hitstopCooldown: number;
  player: PlayerState;
  pipeline: ScarfPipeline;
  pipelines: (ScarfPipeline | null)[];   // 容量 PIPELINE_TABLE_CAP
  bullets: BulletPool;
  enemyBullets: BulletPool;
  enemies: EnemyPool;
  dungeon: DungeonGraph;
  roomId: number; waveIndex: number; waveDelay: number; doorsOpen: boolean;
  lures: LureState[];
  pickups: PickupState[];
  items: { can: number; catnip: number };
  boss: BossState | null;
  events: SimEventBuffer;
  counters: { droppedSpawns: number; generationBlocked: number; maxLiveBullets: number; kills: number };
}

export interface SimSnapshot { readonly v: 1; readonly tick: number; readonly hash: number; readonly data: unknown; } // 键顺序固定，可 JSON 往返

export declare function createSim(config: SimConfig, seed: number): SimulationState;
export declare function step(sim: SimulationState, input: InputFrame, dt: FixedDt): void; // dt !== SIM_DT 时抛错
export declare function snapshot(sim: SimulationState): SimSnapshot;
export declare function hash(sim: SimulationState): number;
export declare function applyPipeline(sim: SimulationState, slots: readonly (CharmId | null)[]): void;
```
- **hash**：FNV-1a 32 位。整数直接取值，浮点数取 Float64 原始 8 字节。覆盖范围：
  - 玩家、敌人、两个子弹池（含 serial）
  - charmState、管线表
  - 5 条 RNG 的状态
  - 本 tick 的事件缓冲
  - 地牢状态（cleared、rewardTaken）
  - 顿帧、拾取物、诱饵、Boss 状态
- 表现层的粒子、音频、围巾物理不计入 hash。

## 5. tick 结算顺序（sim/core/loop.ts）
1. 清空事件缓冲。若 `hitstop > 0`：`hitstop -= 1`、`tick += 1` 后返回，世界冻结，输入照常录制。否则 `hitstopCooldown` 减 1（最低 0）。
2. 处理换序（swapA/swapB，调用 `applyPipeline`），再处理 item 和 interact。`deriveStats` 重算属性，玩家移动，并与瓦片碰撞。
3. 敌人 AI 与移动（使用 ai 流），诱饵吸引，Boss 吸力。
4. 发射：玩家按 fireInterval 开火，先执行第 0 段 onFire 再入池；然后敌人发射。
5. 玩家子弹按 id 升序做子步移动，每个子步 ≤ `MAX_SUBSTEP_PX`。
   - 每个子步依次执行本段的 onTravel。
   - 同一子步内先结算墙和护盾（Boss 吸嘴），再按 id 升序结算敌人。
   - 每次碰撞先构造默认 HitOutcome，再依次执行本段 onHit：`reflect` 为真时按轴反射；`terminate` 为真时标记 `ending`。
   - 没有穿透的子弹只命中最早子步里 id 最小的敌人；有穿透的按 id 升序依次命中。
   - 敌人在命中当下扣血；hp ≤ 0 时标记 `dying`，同一 tick 后续子步不再参与碰撞。
   - 子弹命中敌人时，若 `hitstopCooldown = 0`，置 `hitstop = HITSTOP_TICKS`、`hitstopCooldown = HITSTOP_TICKS + HITSTOP_COOLDOWN_TICKS`，从下一 tick 起生效。
6. 结算 `dying` 的敌人：发出死亡事件，毛团信徒分裂；Boss 死亡时 `phase = 'victory'`。
7. 结算终止：`ending` 为 hit、wall 或 absorbed 的子弹按 id 升序处理。原因为 hit 或 wall、且本段有 spawner 时调用 onExpire，执行 CommandSink 指令，然后释放子弹，refCount 减 1。
8. 敌人子弹移动并与墙碰撞；敌人子弹和接触伤害对玩家结算（`phase === 'victory'` 时跳过）。玩家 hp ≤ 0 时 `phase = 'dead'`。
9. 寿命 -1：life ≤ 0 时标记 `expire`；BOOMERANG 子弹离玩家 ≤ 12px 时标记 `return`。这批终止走第 7 步的流程，expire 和 return 同样触发 onExpire。状态的 ticksLeft 和变脸计时都 -1。
10. 房间逻辑：刷波、清房、开门、切房、出口。更新计数器，`tick += 1`。

**补充规则**
- 第 7、9 步生成的子弹从下一 tick 开始移动。
- 每颗子弹的 onExpire 最多触发 1 次。
- 池满时按生成顺序入池，装不下的丢弃并计数，父弹照常终止。
- `absorbed` 和 `cleanup` 不触发 onExpire。
- 切房、死亡、重开时，全部子弹以 `cleanup` 释放。

## 6. 12 个饰物（src/data/charms.data.ts + sim/charms/*.ts）
| id | 名称 | 钩子 | 规格 |
|---|---|---|---|
| TWIN | 双头蛇结 | onFire | 每颗弹替换成两颗，角度 −8° 和 +8°；超过 16 颗的丢弃并计数 |
| HEAVY | 铅坠十字 | onFire | 伤害 ×1.5，速度 ×0.7 |
| SWIFT | 疾风猫须 | onFire | 速度 ×1.5，寿命 ×0.7（向下取整，最小 1） |
| YARN | 胖毛线团 | onFire | 半径 +2 |
| HOMING | 邪眼吊坠 | onTravel | 转向 140px 内最近的敌人，每 tick 最多转 0.06 rad，速率不变 |
| WAVE | 蛇形符文 | onTravel | `state += 0.25`；速度方向旋转 `0.08·sin(state)`（用 trig.ts） |
| BOOMERANG | 回旋线轴 | onTravel | life ≤ maxLife/2 后，速度方向直接指向玩家当前位置，速率不变；此后 life 不再递减，由第 9 步判定 return |
| PIERCE | 祭刀残片 | onHit | 打中敌人且 `state < 1` 时：`terminate = false`，state +1 |
| BOUNCE | 弹力项圈 | onHit | 撞墙（WALL）且 `state < 2` 时：`terminate = false`，`reflect = true`，state +1 |
| HEX | 绝育诅咒签 | onHit | 打中敌人时 `applyStatus(target,'hex',90)`；带 hex 的敌人受到的伤害 ×1.5 |
| SPLIT | 裂骨铃铛 | spawner | 终止原因为 hit、wall、expire、return 时都触发：`spawnChildren([-25°,0,+25°], 0.5, 'current')`；return 时基准方向取玩家瞄准方向 |
| ECHO | 回声丧钟 | spawner | 终止原因为 hit、wall、expire、return 时都触发：`spawnChildren([0], 0.6, 'origin')`，从发射点沿 originAngle 发出 |

- 开局装备：槽 0 = SPLIT，槽 1 = BOOMERANG。
- 非交换律验收用例见 `tests/fixtures/synergy-cases.json`。HEAVY、SWIFT 这类纯乘法饰物允许和顺序无关。

## 7. 消耗品与祭坛（src/data/items.data.ts）
**神秘罐头**
- 吃（item=1）：hp += 2，不超过 maxHp。
- 反胃：用 combat 流按 `NAUSEA_P` 判定。
  - 触发后，用 Fisher–Yates 打乱已装备饰物在它们原来所占槽位之间的排列。
  - 打乱结果和原排列相同时，整体循环右移 1 位。只装 1 个时不变。
  - 不删除、不复制饰物。
- 投（item=2）：落点在瞄准方向 96px 处，遇墙截断。240 tick 内，120px 范围内的 `lureable` 敌人改为追诱饵。
- 吃和投是同一次使用，数量 -1 是原子操作；数量为 0 时操作无效。

**邪教猫薄荷条**（item=3）
- 获得 frenzy 状态 480 个有效 tick，顿帧期间不计时。
- 效果：fireInterval ×0.5，accel ×0.4，decel ×0.25，maxSpeed 不变。
- 再次使用时持续时间重置为 480，效果不叠加。
- 死亡时清除；切换房间时继续计时。
- 持续期间一直保持恶魔脸，表现层叠加 CRIMSON 暗角。

**属性规则**：每个 tick 都由 `deriveStats(base, statuses)` 重新计算属性，禁止改写 base。

**持有上限**：每种消耗品最多持有 `ITEM_CAP_PER_TYPE` 个。

**祭坛献祭**（站在 A 瓦片上 + interact）
- 效果：maxHp -2，hp 不超过新的 maxHp，openSlots +1。
- `openSlots === 6` 或 `maxHp === MIN_MAX_HP_HEARTS × 2` 时不能献祭。
- 每间祭坛房最多献祭 1 次。

**饰物获取**
- 宝箱房：在 C 瓦片上 interact，用 loot 流从还没拥有的饰物中抽 1 个。
- 战斗房清房后，用 loot 流掷 1 次：
  - < 0.2：掉 1 个饰物
  - 0.2–0.6：掉 1 个消耗品，罐头和猫薄荷各半
  - 其余：不掉
- 拾取饰物：放进第一个开放的空槽。没有空槽时替换最右侧的开放槽位，被替换的饰物作为拾取物留在原地。

**变脸**
- 开火后 `demonFaceTicks = max(当前值, 12)`。
- 受击后 `demonFaceTicks = max(当前值, 30)`。

## 8. 敌人与 Boss（src/data/enemies.data.ts）
接触伤害和敌人子弹伤害都是 1（半颗心）。玩家受击后无敌 60 tick。

| id | 名称 | HP | 行为 | lureable |
|---|---|---|---|---|
| vacuum_grunt | 吸尘小卒 | 6 | 直线追击，速度 1.0 | 是 |
| censer | 香炉射手 | 8 | 和玩家保持距离；每 90 tick 朝玩家发 3 发（±15°），弹速 2 | 否 |
| razor_monk | 剃刀修士 | 10 | 预警 30 tick（CRIMSON 线），然后以速度 5 冲锋 20 tick，冷却 90 | 是 |
| furball | 毛团信徒 | 8 | 追击，速度 0.7；死亡时分裂成 2 只 furball_small（HP 3，速度 1.2，不再分裂） | 是 |
| eye_turret | 邪眼炮台 | 14 | 不移动，每 tick 旋转 0.05 rad，每 20 tick 发 1 发，弹速 2 | 否 |

**holy_vacuum 圣洁吸尘器**（HP 300，不受诱饵影响）
- **阶段 1**（HP 100% 到 50%）：每 120 tick 放一圈 12 发（弹速 1.5），然后朝玩家当时的位置以速度 4 冲撞 40 tick。
- **转换**：HP 最低只能扣到 150。到达 150 后进入 60 tick 无敌转换，转换结束后才能继续受伤。
- **阶段 2**（HP 50% 到 0）：
  - 每 tick 把玩家吸向房间中心，0.15 px/tick²。
  - 吸嘴是半径 48px、±30° 的扇形，朝向每 tick 最多 0.03 rad 转向玩家。进入扇形的玩家子弹以 `absorbed` 终止。
  - 每 150 tick 放一圈 16 发。
  - 每 300 tick 召唤 2 只 vacuum_grunt，受 ENEMY_CAP 限制。
- **死亡**：停止攻击和召唤，清空敌人子弹，生成出口。玩家站上出口并 interact 后进入结算。
- 玩家和 Boss 在同一 tick 死亡时，按第 5 节判为胜利。

## 9. 房间 JSON 规范
**DungeonGraph 序列化**
```json
{ "v":1, "seed":20261203, "grid":{"w":9,"h":8}, "start":0, "boss":7,
  "rooms":[{"id":0,"gx":4,"gy":4,"type":"start","template":"start_01",
            "doors":{"N":1,"E":null,"S":2,"W":null},"depth":0,"deadEnd":false}] }
```

**房间模板 `src/data/rooms/*.json`**
```json
{ "v":1, "id":"combat_pillars_03", "types":["combat"], "size":{"w":30,"h":17},
  "tiles":["##############DD##############","#............................#"],
  "doorSlots":{"N":[14,0],"S":[14,16],"W":[0,8],"E":[29,8]},
  "entrySpawn":{"N":{"tx":14,"ty":2,"r":2},"S":{"tx":14,"ty":14,"r":2},"W":{"tx":2,"ty":8,"r":2},"E":{"tx":27,"ty":8,"r":2}},
  "waves":[{"spawns":[{"enemy":"censer","at":[20,8]},{"enemy":"vacuum_grunt","count":4,"zone":[18,3,26,13]}]}] }
```
- `tiles` 17 行 × 30 字符：`#` 墙、`.` 地面、`P` 柱子、`D` 门位、`A` 祭坛、`C` 宝箱。
- 门：
  - 没有对应邻居的门位按墙处理。
  - 战斗房在战斗中门关闭，按墙处理；最后一波清空后开门。
- 刷波：进房 `ROOM_WAVE_DELAY_TICKS` 后刷第一波；前一波全灭后刷下一波。
- 从门 d 离开后，出现在相邻房间的 `entrySpawn[opposite(d)]`。
- MVP 模板：
  - 正式：start 1、combat 6、treasure 1、altar 1、boss 1。
  - 另加 lab_corridor 1 个（仅 lab 模式）：玩家 (4,8)，木桩 (24,8)、(24,4)。

**校验器 `sim/dungeon/validate.ts`**（手写类型守卫，零依赖）
- 尺寸正确，门位在边框上
- 安全区内没有实体瓦片
- 刷怪点离每个入口 ≥ 5 格
- 障碍按 6px 外扩后，从每个门洪水填充，能到达所有门、所有刷怪点，以及 A 或 C 瓦片

## 10. 目录与依赖方向
```
src/
  data/       palette.ts tuning.ts charms.data.ts enemies.data.ts items.data.ts sfx.data.ts rooms/*.json   （无依赖）
  sim/        （只依赖 data/；tsconfig.sim.json 无 DOM）
    core/      types.ts loop.ts commands.ts events.ts
    math/      vec.ts trig.ts quantize.ts
    rng/       mulberry32.ts splitmix32.ts streams.ts fnv1a.ts
    bullets/   types.ts pool.ts motion.ts
    collision/ tiles.ts circles.ts
    pipeline/  types.ts compile.ts run.ts
    charms/    registry.ts + 12 个饰物文件
    player/    types.ts move.ts stats.ts items.ts
    enemies/   types.ts pool.ts ai/*.ts boss.ts
    dungeon/   types.ts generate.ts validate.ts rooms.ts serialize.ts
    state/     snapshot.ts hash.ts
    index.ts
  render/     canvas.ts camera.ts room.ts cat.ts scarf.ts bullets.ts enemies.ts fx.ts hud.ts card.ts   （依赖 sim 类型、data）
  audio/      synth.ts voices.ts sfx.ts   （依赖 sim 事件类型、data）
  ui/         title.ts scarf-editor.ts sticks.ts result.ts   （依赖 sim 类型、data，可用 DOM）
  platform/   loop.ts input.ts seed.ts visibility.ts storage.ts   （依赖以上全部）
  main.ts     （只依赖 platform/）
tools/        sim-cli.ts bench.ts replay.ts check-sim-purity.ts lint-palette.ts bundle-size.ts
tests/        unit/ property/ integration/ e2e/ performance/ fixtures/（seeds.json synergy-cases.json golden/）
reports/      qa-report.json QA_SUMMARY.md
docs/         TDD.md QA-01.md RFC-01.md DECISIONS.md
```
- 禁止反向引用。render、audio、ui 互不引用。

## 11. 表现层、平台与输入
- **画面**：内部 480×272，整数倍缩放居中，关闭平滑；按上一 tick 与当前 tick 的插值 alpha 渲染。
- **主循环**：rAF 累加，单帧上限 250ms，每帧最多 5 步；切后台暂停并清零累加器，不补帧。
- **触屏输入**：
  - 左半屏：移动。
  - 右半屏：按住即自动瞄准并开火；拖动 > 10px 改为手动瞄准，方向取拖动方向。
  - 按 pointerId 独立追踪；pointerup 和 pointercancel 时清空该指的输入。
  - 设 `touch-action: none` 并阻止默认行为。竖屏时暂停并提示。
- **桌面键位**：WASD 移动，鼠标瞄准，左键开火；E 互动，Q 吃罐头，G 投罐头，F 猫薄荷条。
- **围巾编辑**：拖拽交换，或依次点击两个槽位交换。swapA/swapB 下一 tick 生效，不暂停游戏。未开放的槽位显示锁。
- **标题**：
  - 叠加在可操作的起点房间上，任意输入开始。
  - 入口：「每日种子」（默认）和「随机」。
  - 从导航到可操作 ≤ 2 秒（4 倍 CPU 降速、本地静态服务器）。
- **猫**：圆身加三角耳，BONE 色加 INK 描边。两帧表情：豆豆眼 / 白眼红瞳加倒五芒星。移动时弹性缩放，加 ±6° 倾角摇摆。
- **围巾**：8 节点 Verlet，锚点在颈部，CRIMSON 色。
- **反馈**：震屏和粒子参数取自事件缓冲（fx 流）；顿帧由 sim 的 hitstop 控制。
- **音频**：首次手势时 resume AudioContext，全部合成（方波、三角波、噪声）。最多 16 个发声通道，超出时停掉最早的；静音时断开主音量节点。
- **结算卡**：Canvas 绘制种子、饰物顺序、用时、击杀、胜负，导出 PNG（toBlob）。

## 12. 编码铁律
1. **硬上限与零分配**：玩家子弹 300、敌人子弹 150、敌人 32，启动时一次性分配对象池。`step()` 内禁止 new、数组字面量、闭包和展开语法。
2. **调色板**：颜色只能引用 `PAL.*`，`tools/lint-palette.ts` 拦截颜色字面量。
3. **固定步长**：只按 `SIM_DT` 步进，`dt !== SIM_DT` 时抛错；时长一律用 tick 计。
4. **sim 纯度**：不得出现 DOM、window、document、Canvas、Math.random、Date、performance、Math.sin/cos/tan/atan2。由独立 tsconfig 和 `check-sim-purity.ts` 双重拦截。
5. **钩子只写指令**：饰物只能通过 ShotBuffer、vel、HitOutcome、state、CommandSink 产生影响；结算按第 5 节顺序和 id 升序。

## 13. 命令
```
npm run dev | build | preview:lan | typecheck | lint
npm run sim | bench | replay
npm run test | test:safety | test:synergy | test:dungeon | test:e2e | test:perf | test:release
```
- 当前里程碑还没实现的 test:* 命令输出 `NOT IMPLEMENTED (Mx)`，以退出码 2 结束，不放进当前 CI。

## 14. 里程碑
| 里程碑 | 范围 | GPT 验收触发 |
|---|---|---|
| M1 工程骨架与手感 | 见 M1_TASK.md | CI 全绿、预览可用、提交 M1 报告 |
| M2 管线与 12 饰物 | pipeline/、charms/、子弹与碰撞、hitstop、lab 模式、木桩 | test:safety（2–4 槽全排列 13,332 种；5、6 槽各跑高风险组合加 2,000 种抽样）、test:synergy 6 组、Node 与浏览器检查点哈希一致 |
| M3 地牢、消耗品、5 种小怪 | dungeon/、items、enemies/ai/、10 个房间模板、祭坛、宝箱、掉落 | test:dungeon 1,000 个种子、消耗品与祭坛测试、敌人集成测试 |
| M4 Boss、音效、每日种子、结算卡 | boss.ts、audio/、seed.ts、card.ts、完整一局 | test:perf（300 弹 + 10 怪 + 围巾，60 秒，看 p50/p95/p99）、full-run e2e、test:release、真人测试：5 人中 ≥3 人在 15 秒内完成移动、射击、换序并触发顿帧加变脸 |
