# OVERNIGHT V2 REPORT — SCARF.CULT V2.0

## Phase commits

| Phase | Commit | Scope |
|---|---|---|
| 1 | `754d234bcebe22de58c906d410d046291f1171cd` | adaptive chiptune BGM, floating combat text, boss intro, environmental props |
| 2 | `e550e47c28f3e1c251e258f2948b8035af2f7c1d` | 6 new charms, elite affixes, floor 2 dungeon, grand clipper boss |
| 3 | `4e63008b37b3970ed51e33fb266f73fa1f516868` | 3 starter classes, endless loop+, codex & achievements persistence |
| 4 | `5c1bde8d6b70927824ebdda69a3ce6c73f5daf51` | wx release hardening, hidden debug backdoor, health warning |

## Final gates

- `npm run test:release`: PASS (`typecheck`, `lint`, `test`, `build`, `build:wx`, `test:e2e`).
- Vitest: 20 files, 80/80 PASS.
- Playwright E2E: 23 passed / 3 cross-project skipped / 0 failed.
- `dist-wx/game.js`: 85,999 bytes (< 120,000 byte requirement).
- Heavy stress pipeline from the expanded 18-charm pool (`twin_button ×3`, `orbit_whisker`, `pentagram_stamp`, `mirror_yarn`), BGM path enabled by user gesture, targets/floating text active:
  - Chromium mobile: 59.44 FPS, max player bullets 32, sigils 12, console errors 0.
  - WebKit mobile: 62.16 FPS, max player bullets 32, sigils 12, console errors 0.

## Required verification highlights

- 18-charms fuzz: 260 random/boundary arrangements of 2–6 slots × 300 ticks; no exceptions or NaN; caps asserted (bullets ≤300, generation ≤2, sigils ≤12, turrets ≤6).
- Noncommutativity: includes live downstream-turret `[mimic_stitch, heavy_yarn]` vs `[heavy_yarn, mimic_stitch]` and draft-level `[bone_dice, twin_button]` vs `[twin_button, bone_dice]`.
- Dungeon: 1,000 seeds for floor 1 + 1,000 seeds for floor 2 (2,000 total) verify connectivity, required room roles, depth ordering, walkability, and no internal softlocks.
- `tests/boss-floor2.spec.ts`: verifies floor-1 boss trapdoor, floor transition, Grand Clipper phase transition, and victory.
- wx mock: verifies hidden debug eye by default, five-title-cat-tap producer unlock, no-WebAudio silent degradation, SafeArea mapping, share registration, and `wx.setStorageSync` persistence.
- wx title health warning uses the exact required text and remains inside the safe framed Canvas bottom area.

## Evidence

- Title/classes/codex screenshot: `reports/v2/title-classes-codex.png`
- Floor-2 Grand Clipper screenshot: `reports/v2/floor2-grand-clipper.png`
- Floor-2 boss gameplay video: `reports/v2/floor2-boss-gameplay.webm`
- Stress JSON: `reports/showcase-stress-chromium-mobile.json`, `reports/showcase-stress-webkit-mobile.json`

## Honest boundary

Real WeChat DevTools import, physical-device touch/audio/FPS/SafeArea/share UI, and real-device performance remain NOT TESTED; wx verification is mock-based plus deterministic headless simulation.
