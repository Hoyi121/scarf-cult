# SCARF.CULT M1 QA Summary

状态：**自动化 M1 门禁 PASS**。真人手感、真机性能和明确列出的原生浏览器行为仍为 NOT_TESTED，不由本报告冒充通过。

## 命令执行

| 命令 | exit | 期望 | 结果 |
|---|---:|---:|---|
| `npm run typecheck` | 0 | 0 | PASS |
| `npm run lint` | 0 | 0 | PASS |
| `npm run test` | 0 | 0 | PASS |
| `npm run build` | 0 | 0 | PASS |
| `npm run bundle-size` | 0 | 0 | PASS |
| `npm run test:e2e` | 0 | 0 | PASS |
| `npm run bench` | 0 | 0 | PASS |
| `npm run sim -- --seed 1 --ticks 120 --bot spray --out reports/generated/sim-seed1-spray-120.json` | 0 | 0 | PASS |
| `npm run replay -- --in tests/fixtures/golden/m1_walk.json` | 0 | 0 | PASS |
| `npm run test:safety` | 2 | 2 | PASS |
| `npm run test:synergy` | 2 | 2 | PASS |
| `npm run test:dungeon` | 2 | 2 | PASS |
| `npm run test:perf` | 2 | 2 | PASS |
| `npm run test:release` | 2 | 2 | PASS |

## 测试计数

- Vitest unit/property：27/27 tests passed，8/8 files passed，0 failed。
- Playwright e2e：11/14 passed，0 failed；3 个 cross-project skip 是 Chromium/WebKit 专属性测试在另一项目中的预期 N/A。
- `test:safety`、`test:synergy`、`test:dungeon`、`test:perf`、`test:release` 均按 M1 要求输出 `NOT IMPLEMENTED (Mx)` 并以 exit 2 结束，未放入 CI。

## 关键指标

- Chromium 4x CPU cold start：5 次 ready 79.7ms, 73.7ms, 74.9ms, 76.6ms, 72.5ms；max ready **79.7ms**，max first-input **116ms**，阈值 2000ms。
- 首包 gzip：**13837 bytes** / 153600 bytes（JS 13550 + HTML 287）。
- 10,000 tick bench：heap delta **4912 bytes** / 65536 bytes，elapsed 4.870ms。
- Golden replay revision 2：seed 20261203，600 ticks，final hash **1692289493**，checkpointsMatch=true。
- Browser/Node golden replay：两个 browser project 均通过；失配诊断路径已实现（首差异 tick + snapshot 字段路径）。

## 确定性 hash 摘要（每种均为 3600 tick；性质测试重复 10 次一致）

| seed | bot | first checkpoint | last checkpoint | final hash |
|---:|---|---:|---:|---:|
| 20261203 | idle | 3809678755 | 4185972809 | 4185972809 |
| 20261203 | circle | 809267822 | 1474528075 | 1474528075 |
| 20261203 | spray | 1957657569 | 3633833546 | 3633833546 |
| 17 | idle | 1671436165 | 1108725255 | 1108725255 |
| 17 | circle | 1682336834 | 3562953869 | 3562953869 |
| 17 | spray | 656628285 | 2299164400 | 2299164400 |
| 101 | idle | 1582570383 | 2926909481 | 2926909481 |
| 101 | circle | 646275596 | 125764791 | 125764791 |
| 101 | spray | 871344991 | 138408294 | 138408294 |
| 997 | idle | 463379324 | 1967851682 | 1967851682 |
| 997 | circle | 2550743421 | 3085276804 | 3085276804 |
| 997 | spray | 3138015826 | 534803965 | 534803965 |
| 4099 | idle | 215235067 | 4105891745 | 4105891745 |
| 4099 | circle | 2775539575 | 554952369 | 554952369 |
| 4099 | spray | 2360830240 | 835363692 | 835363692 |
| 12289 | idle | 403087398 | 1981583808 | 1981583808 |
| 12289 | circle | 1098100087 | 3414400612 | 3414400612 |
| 12289 | spray | 1258413172 | 2456193337 | 2456193337 |
| 65537 | idle | 3493926554 | 3136696456 | 3136696456 |
| 65537 | circle | 680495523 | 4264982371 | 4264982371 |
| 65537 | spray | 1912774972 | 74658530 | 74658530 |
| 130363 | idle | 2806063779 | 1282400717 | 1282400717 |
| 130363 | circle | 2142753420 | 97764177 | 97764177 |
| 130363 | spray | 2639632019 | 1242829868 | 1242829868 |
| 524287 | idle | 4238897668 | 37085302 | 37085302 |
| 524287 | circle | 875640596 | 2668038790 | 2668038790 |
| 524287 | spray | 3845117891 | 2261912219 | 2261912219 |
| 20260101 | idle | 3887545413 | 2469858023 | 2469858023 |
| 20260101 | circle | 1024684725 | 2987201007 | 2987201007 |
| 20260101 | spray | 1757975718 | 1612857742 | 1612857742 |

## UI 试玩核验

- 证据由最终修复版生产包重新录制：标题、每日种子、双摇杆移动/射击、围巾、恶魔脸、HUD、松开停止、静音、竖屏暂停/恢复。
- 操作录像：`reports/evidence/m1-operation.webm`（844x390，约 6.6 秒）；PR 内嵌预览为 `reports/evidence/m1-operation.webp`。
- 手机截图：`reports/evidence/m1-title.png`、`reports/evidence/m1-gameplay.png`。
- 持续开火回归探针（sim 未受调色板修复影响的先前最终逻辑）：150/150 个 `fire=true` 样本中 `demonFaceTicks` 从未为 0。
- Browser console/pageerror/request failure：0。

## NOT TESTED / 已知问题

- WebKit 浏览器自身滚动和缩放拦截：NOT TESTED（M1_TASK 指定）。
- 真实手机硬件手感、性能、音频可听性：NOT TESTED，需项目所有者真机验收。
- 真实浏览器后台标签页生命周期：headless 中使用 synthetic `document.hidden`/`visibilityState` 覆盖应用逻辑。
- 物理设备旋转：自动化使用 viewport resize。
- 844x390 下整数缩放为 1x，舞台四周黑边明显；CSS viewport 小于 480x272 时可能裁切。
- 外部 PR 预览未配置：未确认零费用、免绑卡且访问受控的托管，使用 LAN preview。

## 证据位置

- 原始命令日志：`reports/raw/`
- 机器可读报告：`reports/qa-report.json`
- 确定性摘要：`reports/generated/determinism-summary.json`
- UI 证据：`reports/evidence/`
