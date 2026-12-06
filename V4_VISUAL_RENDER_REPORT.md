# SCARF.CULT V4.0 视觉渲染升级验收报告

日期：2026-12-06
分支：`feat/v4-sprite-render-final`（基于 `origin/feat/v3-gacha-overdrive` / `418bf98`）
结论：**PASS**。V4 像素图集渲染、光影氛围、跨平台加载、微信/抖音包体与 release 门禁均已通过；`src/sim/` 无侵入改动，`main` 未修改、未合并。

## 1. 基线与素材门禁

| 检查项 | 结果 |
|---|---|
| V3 基线分支 | PASS，`origin/feat/v3-gacha-overdrive` HEAD `418bf98` |
| 原始 PNG 归档 | PASS，6/6 张位于 `assets/raw/` |
| 开工前 Vitest 基线 | PASS，124/124 |
| 摇摇机 V3 逻辑 | PASS，未改写 `src/sim/core` 赌坊规则 |
| `src/sim/` 纯度/零入侵 | PASS，`src/sim/` 无 diff；`check-sim-purity` PASS |

## 2. Phase 1：切图、抠底、锚点与图集

交付：`scripts/build-sprites.mjs`、`public/assets/sprites/atlas.png`、`public/assets/sprites/sprites.json`、`src/generated/sprites-manifest.ts`、`reports/v4/atlas-preview.png`。

- 输出：**79 帧**（62 个源精灵 + 17 个受击白剪影），图集尺寸 **320×452**，索引色 PNG（color type 3）**23,333 bytes**。
- 分割：按 3×3 / 4×4 网格候选 + 连通区域归属，避免跨格碎片污染。
- 清理：透明残留/边缘低 alpha 噪声阈值化；源素材颜色量化到既有五色 `PAL`，以通过仓库 palette E2E 并保持统一像素美术风格。
- 缩放：Nearest-Neighbor；主角/敌人/Boss 使用脚底中心锚点，饰物/瓦片/掉落物使用中心锚点。
- 校验图：`reports/v4/atlas-preview.png` 含网格与逐帧命名标签。

## 3. Phase 2：跨平台渲染接入与 UI 修复

交付：`src/render/spriteLoader.ts` 及 Web/微信/抖音渲染接入。

- 图集加载：Web `Image`、抖音 `tt.createImage()`、微信 `wx.createImage()`；失败时回退一次相对路径，最终无缝回退程序化绘制，不白屏。
- 渲染：全局 `imageSmoothingEnabled=false`；Web 房间缓存会随图集加载版本自动失效重绘，避免永久停留在 fallback。
- 已接入：主角待机/跑动/举高高/受击白剪影、HUD 三态头像、5 类敌人、发财金鼠、2 个 Boss、精英皇冠/光环、18 个饰物图标、猫币/红心/护心/罐头/猫薄荷、墙体/地砖/门/烛台/陶罐/祭坛/地毯、1★/2★/3★ 卡框、摇摇机本体/拉杆态/3 种滚轮图标。
- V3 UI 修复：抽卡中文说明使用左右内边距与严格换行；赌坊说明收窄换行，三个下注/收手按钮保持独立可点区域。
- 轻量视觉精修：抽卡 3 张卡扩大至 106×132，并按卡框内部纯黑安全区重新排布图标、标题、升级提示与描述；秘社赌坊弹窗扩大至 300×190，摇摇机/滚轮放大至 1.375×，底部说明精简为两行 8px 高对比文字。
- Review 回归修复：小游戏无 DOM 环境下子弹使用 wx/tt canvas 或程序化回退；赌坊结果文字与按钮分行；sprite 敌人恢复攻击预警圈与 Cone Knight 盾牌方向标记。

## 4. Phase 3：光影与战斗表现力

- 角色、敌人、道具、空中子弹均有地面软椭圆阴影。
- 房间边缘有 AO 渐变与 vignette；四角烛台有离散 alpha 的暖金/绯红呼吸光环。
- 弹幕与猫币使用受控 `lighter` 发光；★★★ 觉醒光环保留。子弹阴影/发光按 Canvas 状态分批绘制，避免每颗子弹重复 save/restore。
- 主角移动时有轻度挤压拉伸，受击使用白剪影闪帧；红围巾升级为分段变细飘带。
- 死亡事件在房间地面保留焦痕/碎屑 decal，房间缓存内持续可见。

## 5. Phase 4：微信/抖音包体与性能

| 包体 | 总大小 | 红线 | 结果 |
|---|---:|---:|---|
| `dist-wx/` | **166,985 bytes（0.159 MB）** | 2.0 MB | PASS |
| `dist-tt/` | **167,026 bytes（0.159 MB）** | 2.0 MB | PASS |

- `dist-wx/game.js`：124,301 bytes；`dist-tt/game.js`：124,342 bytes。
- `build:tt` 输出 `dist-tt/game.js`、`game.json`、`project.config.json` 与压缩图集，结构对齐 `dist-wx/`。
- 抖音入口直接以 `tt` API 启动同一套小游戏 boot/render 管线，不依赖 DOM。

## 6. 实测验收结果

| 项目 | 实测结果 |
|---|---|
| `npm test` | **27 files / 127 tests passed** |
| `npm run test:release` | **exit 0** |
| Playwright E2E | **29 passed / 3 platform-specific skipped / 0 failed** |
| palette E2E | Chromium PASS，WebKit PASS |
| UI acceptance capture | `consoleErrors: []`、`pageErrors: []`、`requestFailures: []` |
| Chromium mobile 6 格全 ★★★ | **60.05 FPS**，270/270 player bullets，`consoleErrors: []` |
| WebKit mobile 6 格全 ★★★ | **62.44 FPS**，270/270 player bullets，`consoleErrors: []` |

压测证据：

- `reports/v3-awakened-stress-chromium-mobile.json`
- `reports/v3-awakened-stress-webkit-mobile.json`
- `reports/showcase-stress-chromium-mobile.json`
- `reports/showcase-stress-webkit-mobile.json`
- `reports/v4/ui-acceptance-log.json`

## 7. 验收截图与录像

- `reports/v4/atlas-preview.png`：切图对齐总览表。
- `reports/v4/dungeon-combat-v4.png`：地牢战斗、像素猫、敌人、墙体/地砖/烛台、光影。
- `reports/v4/gacha-draft-v4.png`：放大后的星级卡框、纯黑安全区内的图标/标题/说明/升级提示。
- `reports/v4/cult-casino-v4.png`：1.375× 摇摇机贴图、窗口内滚轮图标、三个按钮与两行高可读说明。
- 视觉精修复查证据：`reports/v4/draft-border-check-zoom.png`、`reports/v4/casino-copy-clearance-zoom.png`、`reports/v4/casino-machine-reels-zoom.png`。
- 最终 UI 录像：`/home/ubuntu/screencasts/v4-reviewfix-ui-final/v4-reviewfix-ui-final-edited.mp4`（本机证据文件，不进入 git 包体）。

## 8. 残余观察

- 844×390 移动视口下，本轮抽卡/赌坊弹窗视觉复查为 clean；微信/抖音仍为构建与包体静态验收，未宣称真机效果。
