# SCARF.CULT Release Candidate 最终交付报告

交付分支：`feat/release-m3-m4-wx`
最终代码验收 HEAD：`736b2164742d87504468295f3d53eac7d823a0f4`
验收日期：2026-12-05

## 1. Phase Commit Hash 与核心变更

### Phase A — 视觉硬伤精修与 HUD 统一

Commit: `eb2666b55732e3a0aa49574acbbe69ff2fab4b03`
`feat(polish): sharp-eared cat, unified sidebar hud, dungeon architecture, compliance skin`

核心变更：

- 主角与 DOOM 大头像重绘为尖耳大头猫，加入胡须、猫眼高光与战斗尺寸放大。
- 大头像支持常态眨眼、开火红瞳喵星印、受击惊恐、猫薄荷癫狂瞳孔震动。
- 删除压在战场上的重复槽位；6 格围巾槽、锁定位、换序、静音与调试开关统一收纳进 Canvas 侧边栏。
- 心形血量移至左侧头像下方；右上方加入像素地牢小地图。
- 房间加入砖墙、石柱、拱门、战斗红毛线门栅、清怪暗金开门光效、墙面裂纹与猫爪星阵地毯。
- 文案与视觉统一为「秘社 / 毛线祭 / 番茄红渍 / 倒喵星阵」合规表达。

### Phase B — 9 房间地牢、敌人、消耗品与特殊房间

Commit: `e04c3396001e1c090df33fe7b3ad8882c24a1d6a`
`feat(m3): 9-room seeded dungeon, 5 enemies, mystery can & catnip, altar rooms`

核心变更：

- 新增 seeded 9 房间地牢：起点房、5 战斗房、宝箱房、祭坛房、最远死角 Boss 房；支持随机种子与 YYYYMMDD 每日种子。
- 房间切换、门锁/清怪开门、180ms 推屏视觉过渡、45% 清怪掉落。
- 新增 5 种敌人：`cult_rat`、`eye_acolyte`、`yarn_bomber`、`cone_knight`、`bell_preacher`。
- 新增神秘罐头与秘社猫草：治疗/恶心洗牌、长按或 Shift+Q/右键投掷诱敌、8 秒猫薄荷癫狂并精确恢复。
- 宝箱房免费随机饰物；祭坛以 1 心为代价在稀有饰物与解锁 5/6 槽之间左右站位选择，不会致死。
- 新增 1,000 种子地牢连通性/坐标唯一/类型数量/Boss 死角/门口 48px 障碍安全区测试，以及消耗品与敌人行为测试。

### Phase C — 两阶段 Boss、完整循环与微信导出

Primary feature commit: `6b53a94421d74ea7adee41147b0eea4c02ccba7a`
Final integrated release commit: `16f9b61e72f9253e7274fe17278a326afcdaf4b5`
Final hardening HEAD: `736b2164742d87504468295f3d53eac7d823a0f4`

核心变更：

- 新增两阶段关底 Boss「戴森之眼 / GRAND VACUUM」：HP420、眼部蓄力、吸尘、尘球、扇形弹、冲锋撞墙硬直；50% 血量后破袍变身、召唤秘社鼠并释放双螺旋弹环。
- Canvas 标题页包含动画小猫与围巾，按钮为「开始解救铲屎官」与「每日种子挑战」。
- 胜利/失败结算卡包含种子、用时、擦弹数、最终 6 格围巾、「再来一局 / 挑战今日种子」；胜利卡包含笼中铲屎官、像素猫饭/猫和两句荒诞黑色幽默文案。
- F9 展演抽屉加入「一键传送 Boss 房」与「满配神装预设」。
- `src/platform/adapter.ts` 抽象 Web/wx canvas、触控、存储与音频降级；`src/main-wx.ts` 使用同一套 Canvas 游戏渲染和触控语义。
- `npm run build:wx` 产出 `dist-wx/` 微信小游戏包。
- 后续硬化提交修复了槽位触控边界、FPS 文本遮挡、标题透底、结算卡页脚重叠、wx 标题/重开种子流、微信长按投掷、微信多点触控/缩放坐标、键盘启动/长按 repeat、Boss 退房重复、房间管线引用泄漏、锁定槽换序与猫草射速语义。

## 2. 自动化测试结果

最终本地门禁结果：

| 项目 | 结果 |
|---|---:|
| `npm run typecheck` | PASS |
| `npm run lint` | PASS；`src/sim/` 无 DOM/Canvas/Window/Audio/wx 依赖，调色板检查通过 |
| `npm test` | PASS：17 个测试文件，57/57 tests |
| 1,000 种子地牢 BFS 连通率 | 1000/1000 = 100% |
| 9 房间坐标唯一 / 类型数量 / Boss 死角 | 1000/1000 PASS |
| 战斗房障碍门口 48px 安全区 | 1000/1000 PASS |
| 微信 Mock 适配测试 | PASS：入口加载、600 tick 逻辑推进、触控分发、音频降级、零异常 |
| `npm run build` | PASS |
| Web gzip bundle | 31,537 / 153,600 bytes，PASS |
| `npm run build:wx` | PASS |
| `npm run test:e2e` | 19 passed / 3 skipped / 0 failed |
| Chromium mobile 满载 FPS | 60.44 FPS，Console Error 0 |
| WebKit mobile 满载 FPS | 62.41 FPS，Console Error 0 |
| 4× CPU 冷启动最大样本 | 409.0ms，低于 2000ms 门槛 |
| 最终 UI 证据断言 | 8/8 PASS，Console/PageError/Network failure 均为 0 |

视觉/Boss 录像采集于 `f41bdda`；随后的 `736b216` 仅修复键盘 key-repeat 启动边界，不改变渲染/玩法语义，并由新增 E2E 回归覆盖。

说明：Playwright 的 3 个 skipped 是跨浏览器重复用例按项目显式跳过，不是失败或降标。最终 Boss/UI 证据验证记录了真实移动/射击、阶段转换与胜利；胜利由战斗达成，不是直接改写 victory 状态。

## 3. `dist-wx/` 包体与微信开发者工具导入

产物：

```text
dist-wx/game.js              64,011 bytes
dist-wx/game.json               111 bytes
dist-wx/project.config.json     169 bytes
```

`game.js` 为 64,011 bytes，远低于 500 kB 限制；`game.json` 已设置 `deviceOrientation: "landscape"`；`project.config.json` 使用测试号占位 `touristappid`。

三步导入：

1. 打开微信开发者工具，选择「导入项目」，项目目录选择本仓库的 `dist-wx/`。
2. AppID 可先使用测试号/游客模式；如需正式 AppID，替换 `dist-wx/project.config.json` 中的 `appid`。
3. 选择小游戏编译模式并点击「编译」；入口为 `game.js`，横屏运行。

## 4. Boss 实机演示与证据路径

主录像：

- `reports/evidence/release/release-boss-demo.webm`
- WebM/VP9，844×390，18.04s，约 1.82MB
- 内容：F9 传送 Boss 房、满配预设、真实移动/射击、一阶段弹幕、二阶段变身、诚实 victory 结算卡

关键截图：

- `reports/evidence/release/release-title.png` — 最终不透明 Canvas 标题页
- `reports/evidence/release/release-fixed-layout.png` — 最终侧边栏布局
- `reports/evidence/release/release-normal-combat.png` — 普通战斗房
- `reports/evidence/release/release-treasure-prompt.png` — 宝箱房 Canvas 提示
- `reports/evidence/release/release-treasure-interact.png` — Canvas「互动 F」领取宝箱后
- `reports/evidence/release/release-boss-start.png` — Boss 开局
- `reports/evidence/release/release-boss-phase1-fan.png` — Boss 一阶段
- `reports/evidence/release/release-boss-phase2.png` — Boss 二阶段
- `reports/evidence/release/release-victory.png` — 胜利结算卡
- `reports/evidence/release/release-victory-zoom.png` — 胜利卡局部放大
- `reports/evidence/release/release-verification.json` — 最终机器可读验证明细

## 5. 诚实验收边界 / NOT TESTED

- 微信小游戏目前通过 Node mock `wx` 测试与构建产物验证；尚未在真实微信开发者工具中导入运行。
- 尚未在真实手机/微信真机上验证触控手感、音频可听性、实体设备 FPS 或后台生命周期。
- Boss 录像为了可重复验收使用 F9「一键传送 Boss 房」和「满配神装预设」快速进入战斗；传送之后的移动、射击、弹幕、阶段转换与胜利均为真实模拟，没有直接改写 victory。
- 宝箱互动证据为缩短路径使用了展演预设清怪，领取动作本身通过正式 Canvas「互动 F」完成。
- 未录制一局从标题页不使用调试功能自然打通全部 9 房间的完整长录像；地牢连通性、房间逻辑、敌人、消耗品、Boss 和结算分别由自动化与上述证据覆盖。
