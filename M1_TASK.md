# M1_TASK.md — M1 工程骨架与手感原型

## 目标
做出能在手机横屏上运行的起点房间：猫能移动，能发射基础弹（空管线，不含饰物），围巾跟着动；确定性无头模拟和 CI 都要跑通。规格以 docs/TDD.md 为准，有冲突时听 TDD 的。

## 交付文件
- 工程配置：package.json（运行时零依赖）、tsconfig.json、tsconfig.sim.json、vite.config.ts、vitest.config.ts、playwright.config.ts、.github/workflows/ci.yml、index.html
- src/data/：palette.ts、tuning.ts（TDD 第 2 节全部常量）、sfx.data.ts、rooms/start_01.json
- src/sim/
  - core/：types.ts、loop.ts、events.ts
  - math/：vec.ts、trig.ts、quantize.ts
  - rng/：mulberry32.ts、splitmix32.ts、streams.ts、fnv1a.ts
  - bullets/：types.ts、pool.ts、motion.ts
  - collision/tiles.ts
  - player/：types.ts、move.ts、stats.ts
  - state/：snapshot.ts、hash.ts
  - index.ts
- src/render/：canvas.ts、room.ts、cat.ts、scarf.ts、bullets.ts、fx.ts、hud.ts
- src/audio/：synth.ts、voices.ts、sfx.ts
- src/ui/：title.ts、sticks.ts
- src/platform/：loop.ts、input.ts、seed.ts、visibility.ts
- src/main.ts
- tools/：sim-cli.ts、replay.ts、bench.ts、check-sim-purity.ts、lint-palette.ts、bundle-size.ts
- tests/
  - unit/：rng.spec.ts、trig.spec.ts、pool.spec.ts、collision.spec.ts、move.spec.ts
  - property/determinism.spec.ts
  - e2e/：startup.spec.ts、mobile-input.spec.ts
  - fixtures/：seeds.json、golden/m1_walk.json
- docs/DECISIONS.md

## 要做的
1. TDD 第 4 节的全部接口都写成类型，包括后续里程碑才用到的。只实现 M1 用到的部分，其余函数抛 `Error('NOT IMPLEMENTED M2')`，不能留空函数体静默返回。
2. `step()` 搭好 10 步框架：第 1、2、4、5、9、10 步要实现；第 3、6、7、8 步先空着，用注释标明属于哪个里程碑。`hitstop` 冻结逻辑也要实现，由仅在测试构建里导出的 `debugHitstop()` 触发。
3. 玩家
   - 移动按 TDD 常量的加速、减速和最大速度；圆与瓦片按轴分离，每个子步 ≤ 2px。
   - `deriveStats` 要实现，M1 里 statuses 为空。
   - 开火间隔 12 tick，子弹参数用 `BASE_SHOT`。子弹撞墙以 `wall` 终止，寿命到了以 `expire` 终止，都走对象池；池满时丢弃并计数。
4. 管线只编译空管线：第 0 段 charms 为空、spawner 为 null，子弹的 `pipelineId` 指向它。
5. 自动瞄准：没有敌人时沿用最后一次的瞄准方向。
6. RNG 的 5 条流、hash、snapshot 都要实现；snapshot 键顺序固定，能和 JSON 互相转换且不丢信息。
7. 加载 start_01.json，按 TDD 第 9 节校验尺寸和字符。
8. 表现层
   - 整数倍缩放，按插值渲染。
   - 猫有两帧表情（开火后保持 12 tick 恶魔脸），带弹性缩放和倾角摇摆。
   - 围巾用 8 节点 Verlet。
   - 子弹按代数配色，加 1px INK 描边；开火时出少量粒子。
   - HUD 显示心，以及 4 个开放槽和 2 个锁定槽，只显示、不能编辑。
9. 平台层
   - 固定步长主循环：单帧增量上限 250ms，每帧最多 5 步；切到后台就暂停，回来不补帧。
   - 双摇杆：拖动超过 10px 从自动瞄准切到手动瞄准；pointercancel 时清空输入。
   - 竖屏时暂停；页面设 `touch-action: none`；支持桌面键鼠。
10. 标题叠加在起点房间上，任意输入就开始，提供「每日种子」和「随机」两个入口。每日种子 = 对 UTC 日期 `YYYYMMDD` 取 FNV-1a。
11. 音频：第一次用户手势时解锁；做开火、撞墙两种合成音效；最多同时 16 个发声通道；可以静音。
12. 命令行工具
    - `npm run sim -- --seed N --ticks T --bot <idle|circle|spray> --out r.json`：输出最终 hash、每 60 tick 的检查点 hash 数组和各项计数。
    - `npm run replay -- --in input.json`：回放输入。
13. 预览：选一个不绑卡、零费用、支持私有仓库的 PR 预览托管，结论写进 docs/DECISIONS.md。找不到合适的，就只提供 `npm run preview:lan`，输出局域网地址和二维码。

## 不做
饰物、敌人、伤害、地牢生成、消耗品、祭坛、Boss、围巾编辑、结算卡、震屏。

## 硬性约束
- 遵守 TDD 第 12 节的 5 条铁律。
- `npm run typecheck` 要同时检查 tsconfig.json 和 tsconfig.sim.json。
- `npm run lint` 包含 check-sim-purity 和 lint-palette，发现违规就以非零退出码结束。
- `step()` 内零分配：bench 开 `--expose-gc` 跑 10,000 tick，堆内存增量要 < 64KB。
- test:safety、test:synergy、test:dungeon、test:perf、test:release 这几条命令先只输出 `NOT IMPLEMENTED (Mx)`，以退出码 2 结束，不放进 CI。

## 验收条件（全部满足才可以提 PR）
1. CI 依次通过：typecheck、lint、test、build、bundle-size、test:e2e。
2. 确定性
   - 10 个种子 × 3 种 bot，每组跑 3,600 tick、重复 10 次，所有检查点 hash 和最终 hash 都要完全一致。
   - 回放 golden/m1_walk.json，结果和金样一致。
   - Playwright 在页面里跑同一份回放，检查点数组要和 Node 一致；不一致时报出第一个不同的 tick 和字段路径。
3. 纯度：在 sim/ 里临时写入 `window`、`Math.random` 或 `Math.sin`，typecheck 或 lint 必须报错。把这一条写成测试用例固定下来。
4. 碰撞
   - 以 4px/tick 斜着撞墙角 1,000 次，一次都不穿墙；贴墙滑行时不卡住。
   - 池满后继续开火，liveCount 始终 ≤ 300，droppedSpawns 持续增加。
5. 启动：Chromium 在 4 倍 CPU 降速、本地静态服务器下，从开始导航到可以操作 ≤ 2,000ms；首包 gzip < 150KB，要报出具体字节数。
6. 输入：Chromium 用 CDP 多点触控，WebKit 注入合成 Pointer 事件，覆盖以下情形：
   - 双指同时操作
   - 自动和手动瞄准互相切换
   - 松手后停止
   - pointercancel 后清空
   - 竖屏暂停、回到横屏恢复
   - 切到后台再回来，tick 不跳变

   WebKit 上浏览器自身的滚动和缩放拦截标为 NOT TESTED。
7. 调色板：关掉粒子后读取世界层像素，每个像素都必须是调色板颜色，或两种调色板颜色的线性混合（容差 3/255）。
8. 手感：项目所有者用真机验收，不计入 CI。要求移动跟手、围巾拖尾自然、变脸看得见、横屏双摇杆好用。

## 提交报告（写在 PR 描述里）
- Commit SHA、CI 链接、预览链接或局域网启动说明
- 实际执行的命令，以及每条命令的测试数、通过数、失败数
- 启动耗时（ms）、gzip 体积（字节）、零分配 bench 的数值
- 确定性测试用到的种子和检查点 hash 摘要
- 手机截图 2 张、操作录像 1 段
- NOT TESTED 项和已知问题清单
- 预览托管的结论：是否需要绑卡、是否产生费用
