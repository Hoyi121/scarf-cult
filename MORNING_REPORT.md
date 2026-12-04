# MORNING_REPORT — SCARF.CULT overnight M1.5/M2/M2.5

日期：2026-12-05  
分支：`feat/overnight-m15-m25`  
基线说明：`main` 尚未合并 M1 PR，因此本分支从已验收的 M1 HEAD `34269e719f8c1eec3106c1d427b394a15c3b2d46`（`feature/m1-foundation`）切出，而不是从缺少 M1 代码的字面 `main` 切出。

## 1. 已完成 Phase 与 Commit

| Phase | 内容 | Commit |
|---|---|---|
| Phase 1 / M1.5 | 四向独立射击、惯性甩弹、Z 轴落地、祭坛边栏、主角/房间视觉升级 | `802cc7d27f4fba58e40928cee101d89d3cede04f` |
| Phase 2 / M2 | 围巾 trigger-partition 管线、12 饰物、防爆上限、非交换律测试 | `b0ee120e1495bb9df7c564bb5ba59bd2df4bac31` |
| Phase 3 / M2.5 | 围巾擦弹、邪眼炮台/灰鼠靶场、F9/邪眼展演抽屉、满载压测 | `09a04fa9954c882626f36948c36bd124a879214e` |
| Phase 3 修正 | 敌人命中不再错误触发 `onExpire` 载荷；压测改用合法高负载六槽管线 | `09f4f2f6ab9f59dc0afeeee7805ee8e7d7e8a523` |
| Phase 3 修正 | 展演抽屉在 844×390 横屏视口内完整显示 FPS/弹幕统计；CI 软件渲染基准显式 `deviceScaleFactor: 1` | `edc1d1073760725b75a0bc16498939ab22b5e41e` |
| Phase 3 修正 | WebKit 合成 PointerEvent 输入探针改为显式目标派发，规避 CI hit-test 差异 | `6f902e65d49945a4f44c9e768357243777136ac3` |
| Phase 3 修正 | 世界/FX/HUD 合并为单 Canvas 合成并缓存房间污渍层；补充 Linux WebKit 合成坐标兜底 | `c4c6510d88a866622fc4b2bf68a44b378112ccbf` |
| Phase 3 修正 | WebKit 输入探针等待边栏布局稳定，消除 CI 首帧竞态 | `d29084fe82278f3474ea7c382bb0d4868b1344ec` |
| 最终证据 | 晨间操作录像、抽屉统计截图与验证 JSON | `375e6735e9fb944c0493161b5badbbf5a2883e56` |
| Review 修正 | 修复管线饱和覆盖、下游双子弹流、死亡后继续战斗/无法重开、分裂重击、快速弹 tunneling、入轨 phantom hit、燃烧节奏/残层；新增 7 项回归测试 | `094f4dd72f5c876fcfa3bebe15e12adcd8f2b06d` … `3b268b938afad498af40fab96e3c81d859e1e864` |

## 2. 自动化验收汇总

最终本地门禁（Phase 3 修正后）：

| 项目 | 结果 |
|---|---|
| `npm run typecheck` | PASS |
| `npm run lint`（sim purity + palette） | PASS |
| `npm run test` / Vitest | **43/43 PASS**，11 个测试文件 |
| `npm run build` | PASS；JS gzip **25.05 kB** |
| `npm run test:e2e` / Playwright | **13 passed / 3 skipped / 0 failed**；3 个 skip 是 Chromium/WebKit 互斥输入路径 |
| 满载 Console Error | **0** |

### Pipeline 防爆与非交换律

`tests/pipeline.spec.ts`：**7/7 PASS**。

- Fuzz：200 组 2–4 槽随机/边界排列，连续无头模拟 10 秒；零异常、零 `NaN`/`Infinity`、玩家弹幕未超池上限、代数 `<= 2`、法阵 `<= 12`。
- 六组确定性顺序断言全部 PASS：
  1. `[blood_fang, twin_button]` 总伤 `28.6` vs 反序 `37.0`。
  2. `[cracked_bell, orbit_whisker]` 母弹 0.3s 距离与子代公转圆心符合分区顺序。
  3. `[cracked_bell, heavy_yarn]` `Gen0/Gen1` 半径分别为 `5 -> 10` vs `10 -> 5`。
  4. `[cracked_bell, return_spool]` 0.5s 后子代回家方向点积正负相反。
  5. `[hairball_sac, pentagram_stamp]` 2.0s 法阵数 `4` vs `1`。
  6. `[ricochet_claw, hairball_sac]` `Gen1` 派生数 `1` vs `4`，且代数 `<= 2`。

### 围巾擦弹与靶场

`tests/unit/graze.spec.ts`：**2/2 PASS**。

- 敌弹扫过围巾线段：玩家不受伤、敌弹只触发一次、获得 1.5 秒充能；下一发母弹伤害 `10 -> 12.5`，射击冷却减半。
- 邪眼炮台按约 1.8 秒节奏发射慢速大号猩红咒弹。

### 满载 FPS 压测

压测管线使用合法六槽高负载组合：`[twin_button, twin_button, twin_button, orbit_whisker, pentagram_stamp, hairball_sac]`。该组合不是四个王牌预设之一，只用于压力验证。

| 浏览器项目 | FPS | 最大玩家弹幕 | 法阵 | Console Error |
|---|---:|---:|---:|---:|
| Chromium mobile emulation | **60.15** | **40** | **12/12** | 0 |
| WebKit mobile emulation | **62.44** | **40** | **12/12** | 0 |

原始 JSON：`reports/showcase-stress-chromium-mobile.json`、`reports/showcase-stress-webkit-mobile.json`。  
截图证据：`reports/evidence/m25-showcase-drawer.png`、`reports/evidence/m25-heavy-barrage.png`。
最终操作录像与统计可见性证据：`reports/evidence/final-morning/operation.webm`、`reports/evidence/final-morning/showcase-stats-visible.png`、`reports/evidence/final-morning/combat-after.png`、`reports/evidence/final-morning/verification.json`。

FPS 是本地/CI 软件渲染移动仿真基准，不是实体手机帧率；为减少 CI 栅格化噪声，移动项目在 Playwright 中显式使用 `deviceScaleFactor: 1`。

## 3. 晨间试玩入口

```bash
npm ci
npm run build
npm run preview -- --host 0.0.0.0
```

手机横屏与电脑访问同一 LAN 地址。桌面按 `F9`，移动端点右侧边栏的小“眼”按钮打开展演抽屉；可切换 4 个王牌预设、重置/开关靶子怪、清空/随机 4 格围巾、显示或隐藏 FPS/弹幕计数。

## 4. 遗留边界项（需要制作人 / Opus 5.5 拍板）

1. **`onExpire` 解释**：当前敌人命中终止不会触发 expire 载荷；但墙体终止、落地终止、寿命结束会视为弹幕生命周期结束并触发 hairball/pentagram。若 `onExpire` 必须仅限“自然寿命结束”，Phase 2 指定的 `4 vs 1` 法阵断言在当前 384×288 紧凑房间内几何上无法稳定成立。
2. **20ms 擦弹顿帧**：固定 60Hz 逻辑帧无法精确表达 20ms；当前取最近似的一逻辑帧，约 16.7ms。
3. **重复饰物合法性**：满载压测使用 3 个 `twin_button` 复制槽位；Fuzz 已覆盖重复排列，但是否允许玩家正式装备重复饰物需要产品确认。
4. **真机仍未验收**：FPS、触控、音频和手感证据均来自 Chromium/WebKit 移动仿真与无头模拟，不能替代制作人真机体验。
5. **4:3 平板布局未适配**：当前验收目标是手机横屏；4:3 视口没有可放置侧边栏的黑边，若支持平板需要单独产品布局决策。
6. **靶场数值非正式平衡**：邪眼炮台、灰鼠、蜡烛 HP/速度/伤害只用于 M2.5 打击感与擦弹验证，不代表 M3 正式敌人设计。
