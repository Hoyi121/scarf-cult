#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname } from 'node:path';
import { PNG } from 'pngjs';

const ALPHA_THRESHOLD = 32;
const ATLAS_WIDTH = 320;
const PAD = 2;

const PALETTE_RGB = [
  [0xF2, 0xE8, 0xD5],
  [0x14, 0x10, 0x13],
  [0xD9, 0x2B, 0x3A],
  [0xD9, 0xA7, 0x4A],
  [0x3B, 0x31, 0x42],
];

function nearestPaletteColor(r, g, b) {
  let best = PALETTE_RGB[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const color of PALETTE_RGB) {
    const dr = r - color[0];
    const dg = g - color[1];
    const db = b - color[2];
    const distance = dr * dr + dg * dg + db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = color;
    }
  }
  return best;
}

const sheets = {
  hero: {
    file: 'hero_cat_raw.png', cols: 3, rows: 3,
    sprites: [
      ['hero_idle', 0, 0, 32, 32, 'bottom'],
      ['hero_run_a', 0, 1, 32, 32, 'bottom'],
      ['hero_run_b', 0, 2, 32, 32, 'bottom'],
      ['hero_lift', 1, 0, 32, 32, 'bottom'],
      ['hero_hurt', 1, 1, 32, 32, 'bottom'],
      ['portrait_scared', 1, 1, 32, 32, 'center'],
      ['hero_side', 1, 2, 32, 32, 'bottom'],
      ['portrait_normal', 2, 0, 32, 32, 'center'],
      ['portrait_demon', 2, 1, 32, 32, 'center'],
      ['portrait_frenzy', 2, 2, 32, 32, 'center'],
    ],
  },
  enemies: {
    file: 'enemies_boss_raw.png', cols: 3, rows: 3,
    sprites: [
      ['enemy_eye_acolyte', 0, 0, 32, 32, 'bottom'],
      ['enemy_cone_knight', 0, 1, 32, 32, 'bottom'],
      ['enemy_bell_preacher', 0, 2, 32, 32, 'bottom'],
      ['enemy_cult_rat', 1, 0, 32, 32, 'bottom'],
      ['enemy_yarn_bomber', 1, 1, 32, 32, 'bottom'],
      ['enemy_gold_rat', 1, 2, 32, 32, 'bottom'],
      ['boss_grand_vacuum', 2, 0, 64, 64, 'bottom'],
      ['boss_grand_clipper', 2, 1, 64, 64, 'bottom'],
      ['elite_crown', 2, 2, 24, 24, 'center'],
    ],
  },
  charms1: {
    file: 'charms_part1_raw.png', cols: 3, rows: 3,
    sprites: [
      ['charm_cracked_bell', 0, 0, 24, 24, 'center'],
      ['charm_orbit_whisker', 0, 1, 24, 24, 'center'],
      ['charm_twin_button', 0, 2, 24, 24, 'center'],
      ['charm_ricochet_claw', 1, 0, 24, 24, 'center'],
      ['charm_heavy_yarn', 1, 1, 24, 24, 'center'],
      ['charm_return_spool', 1, 2, 24, 24, 'center'],
      ['charm_pentagram_stamp', 2, 0, 24, 24, 'center'],
      ['charm_hairball_sac', 2, 1, 24, 24, 'center'],
      ['charm_blood_fang', 2, 2, 24, 24, 'center'],
    ],
  },
  charms2: {
    file: 'charms_part2_raw.png', cols: 3, rows: 3,
    sprites: [
      ['charm_needle_pin', 0, 0, 24, 24, 'center'],
      ['charm_gravity_knot', 0, 1, 24, 24, 'center'],
      ['charm_static_fur', 0, 2, 24, 24, 'center'],
      ['charm_mimic_stitch', 1, 0, 24, 24, 'center'],
      ['charm_bone_dice', 1, 1, 24, 24, 'center'],
      ['charm_yarn_leech', 1, 2, 24, 24, 'center'],
      ['charm_soul_collar', 2, 0, 24, 24, 'center'],
      ['charm_mirror_yarn', 2, 1, 24, 24, 'center'],
      ['charm_catnip_ember', 2, 2, 24, 24, 'center'],
    ],
  },
  tileset: {
    file: 'tileset_props_raw.png', cols: 4, rows: 4,
    sprites: [
      ['tile_wall', 0, 0, 16, 16, 'center'],
      ['tile_floor_cracked', 0, 1, 16, 16, 'center'],
      ['tile_floor_plain', 0, 2, 16, 16, 'center'],
      ['cult_carpet', 0, 3, 32, 32, 'center'],
      ['door_closed', 1, 0, 32, 32, 'center'],
      ['door_open', 1, 1, 32, 32, 'center'],
      ['altar_arch', 1, 2, 48, 48, 'bottom'],
      ['prop_candle', 1, 3, 24, 32, 'bottom'],
      ['prop_pot', 2, 0, 24, 24, 'bottom'],
      ['prop_pot_broken', 2, 1, 24, 24, 'bottom'],
      ['altar_base', 2, 2, 32, 32, 'bottom'],
      ['pickup_coin', 2, 3, 16, 16, 'center'],
      ['pickup_heart', 3, 0, 16, 16, 'center'],
      ['pickup_shield', 3, 1, 16, 16, 'center'],
      ['pickup_can', 3, 2, 16, 16, 'center'],
      ['pickup_catnip', 3, 3, 16, 16, 'center'],
    ],
  },
  casino: {
    file: 'ui_casino_raw.png', cols: 3, rows: 3,
    sprites: [
      ['casino_machine_idle', 0, 0, 64, 64, 'bottom'],
      ['casino_machine_pull', 0, 1, 64, 64, 'bottom'],
      ['coin_pile', 0, 2, 32, 32, 'center'],
      ['casino_reel_coin', 1, 0, 24, 24, 'center'],
      ['casino_reel_rat', 1, 1, 24, 24, 'center'],
      ['casino_reel_demon', 1, 2, 24, 24, 'center'],
      ['card_frame_1', 2, 0, 90, 110, 'center'],
      ['card_frame_2', 2, 1, 90, 110, 'center'],
      ['card_frame_3', 2, 2, 90, 110, 'center'],
    ],
  },
};

function idx(width, x, y) {
  return (y * width + x) * 4;
}

function alphaAt(png, x, y) {
  return png.data[idx(png.width, x, y) + 3];
}

function dominantBorderColors(png) {
  const counts = new Map();
  const add = (x, y) => {
    const i = idx(png.width, x, y);
    const a = png.data[i + 3];
    if (a < 240) return;
    const key = `${png.data[i]},${png.data[i + 1]},${png.data[i + 2]}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  for (let x = 0; x < png.width; x += 1) {
    add(x, 0); add(x, png.height - 1);
  }
  for (let y = 0; y < png.height; y += 1) {
    add(0, y); add(png.width - 1, y);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([key]) => key.split(',').map(Number));
}

function colorDistance(data, i, rgb) {
  const dr = data[i] - rgb[0];
  const dg = data[i + 1] - rgb[1];
  const db = data[i + 2] - rgb[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function buildKeepMask(png) {
  const total = png.width * png.height;
  const keep = new Uint8Array(total);
  let opaque = 0;
  for (let p = 0; p < total; p += 1) {
    if (png.data[p * 4 + 3] >= 240) opaque += 1;
  }
  const mostlyOpaque = opaque / total > 0.65;
  const backgrounds = mostlyOpaque ? dominantBorderColors(png) : [];
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const p = y * png.width + x;
      const i = p * 4;
      const a = png.data[i + 3];
      if (a < ALPHA_THRESHOLD) continue;
      if (backgrounds.length > 0 && backgrounds.some((rgb) => colorDistance(png.data, i, rgb) <= 18)) continue;
      keep[p] = 1;
    }
  }
  return keep;
}

function dilateMask(mask, width, height, radius) {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (mask[y * width + x] === 0) continue;
      for (let dy = -radius; dy <= radius; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -radius; dx <= radius; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          out[ny * width + nx] = 1;
        }
      }
    }
  }
  return out;
}

function labelComponents(mask, width, height) {
  const labels = new Int32Array(width * height).fill(-1);
  const components = [];
  const stack = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] === 0 || labels[start] !== -1) continue;
    const label = components.length;
    let area = 0;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    labels[start] = label;
    stack.push(start);
    while (stack.length > 0) {
      const p = stack.pop();
      const x = p % width;
      const y = Math.floor(p / width);
      area += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const np = ny * width + nx;
          if (mask[np] === 0 || labels[np] !== -1) continue;
          labels[np] = label;
          stack.push(np);
        }
      }
    }
    components.push({ label, area, minX, minY, maxX, maxY });
  }
  return { labels, components };
}

function componentAssignments(png, keepMask, sheet) {
  const dilated = dilateMask(keepMask, png.width, png.height, 2);
  const { labels, components } = labelComponents(dilated, png.width, png.height);
  const assignment = new Map();
  const cellW = png.width / sheet.cols;
  const cellH = png.height / sheet.rows;
  for (const component of components) {
    if (component.area < 32) continue;
    const cx = (component.minX + component.maxX) / 2;
    const cy = (component.minY + component.maxY) / 2;
    let bestKey = '0,0';
    let bestScore = Number.POSITIVE_INFINITY;
    for (let row = 0; row < sheet.rows; row += 1) {
      for (let col = 0; col < sheet.cols; col += 1) {
        const ex = (col + 0.5) * cellW;
        const ey = (row + 0.5) * cellH;
        const dx = (cx - ex) / cellW;
        const dy = (cy - ey) / cellH;
        const score = dx * dx + dy * dy;
        if (score < bestScore) {
          bestScore = score;
          bestKey = `${row},${col}`;
        }
      }
    }
    assignment.set(component.label, bestKey);
  }
  return { labels, assignment };
}

function extractCell(png, keepMask, regions, sheet, sprite) {
  const [name, row, col, targetW, targetH, anchor] = sprite;
  const wanted = `${row},${col}`;
  let minX = png.width;
  let minY = png.height;
  let maxX = -1;
  let maxY = -1;
  let count = 0;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const p = y * png.width + x;
      if (keepMask[p] === 0) continue;
      if (regions.assignment.get(regions.labels[p]) !== wanted) continue;
      count += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (count === 0) {
    const cellW = png.width / sheet.cols;
    const cellH = png.height / sheet.rows;
    minX = Math.floor((col + 0.2) * cellW);
    maxX = Math.ceil((col + 0.8) * cellW) - 1;
    minY = Math.floor((row + 0.2) * cellH);
    maxY = Math.ceil((row + 0.8) * cellH) - 1;
  }
  minX = Math.max(0, minX - 2);
  minY = Math.max(0, minY - 2);
  maxX = Math.min(png.width - 1, maxX + 2);
  maxY = Math.min(png.height - 1, maxY + 2);
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const crop = new PNG({ width: cropW, height: cropH });
  for (let y = 0; y < cropH; y += 1) {
    for (let x = 0; x < cropW; x += 1) {
      const sx = minX + x;
      const sy = minY + y;
      const sp = sy * png.width + sx;
      const si = sp * 4;
      const di = (y * cropW + x) * 4;
      const keep = keepMask[sp] === 1 && regions.assignment.get(regions.labels[sp]) === wanted;
      const a = png.data[si + 3];
      if (!keep || a < ALPHA_THRESHOLD) {
        crop.data[di + 3] = 0;
      } else {
        const quantized = nearestPaletteColor(png.data[si], png.data[si + 1], png.data[si + 2]);
        crop.data[di] = quantized[0];
        crop.data[di + 1] = quantized[1];
        crop.data[di + 2] = quantized[2];
        crop.data[di + 3] = a;
      }
    }
  }
  return { name, crop, targetW, targetH, anchor, source: sheet.file, cell: [row, col] };
}

function resizeNearest(crop, targetW, targetH, anchor) {
  const scale = Math.min(targetW / crop.width, targetH / crop.height);
  const outW = Math.max(1, Math.round(crop.width * scale));
  const outH = Math.max(1, Math.round(crop.height * scale));
  const out = new PNG({ width: targetW, height: targetH });
  const dx = Math.floor((targetW - outW) / 2);
  const dy = anchor === 'bottom' ? targetH - outH : Math.floor((targetH - outH) / 2);
  for (let y = 0; y < outH; y += 1) {
    const sy = Math.min(crop.height - 1, Math.floor(y * crop.height / outH));
    for (let x = 0; x < outW; x += 1) {
      const sx = Math.min(crop.width - 1, Math.floor(x * crop.width / outW));
      const si = (sy * crop.width + sx) * 4;
      const tx = dx + x;
      const ty = dy + y;
      if (tx < 0 || ty < 0 || tx >= targetW || ty >= targetH) continue;
      const di = (ty * targetW + tx) * 4;
      out.data[di] = crop.data[si];
      out.data[di + 1] = crop.data[si + 1];
      out.data[di + 2] = crop.data[si + 2];
      out.data[di + 3] = crop.data[si + 3];
    }
  }
  return out;
}

function putImage(dst, src, ox, oy) {
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      const dx = ox + x;
      const dy = oy + y;
      if (dx < 0 || dy < 0 || dx >= dst.width || dy >= dst.height) continue;
      const si = (y * src.width + x) * 4;
      const di = (dy * dst.width + dx) * 4;
      const sa = src.data[si + 3] / 255;
      if (sa <= 0) continue;
      const da = dst.data[di + 3] / 255;
      const outA = sa + da * (1 - sa);
      if (outA <= 0) continue;
      for (let c = 0; c < 3; c += 1) {
        dst.data[di + c] = Math.round((src.data[si + c] * sa + dst.data[di + c] * da * (1 - sa)) / outA);
      }
      dst.data[di + 3] = Math.round(outA * 255);
    }
  }
}


const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) === 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data) {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, payload) {
  const out = Buffer.alloc(12 + payload.length);
  out.writeUInt32BE(payload.length, 0);
  out.write(type, 4, 'ascii');
  payload.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), payload])), 8 + payload.length);
  return out;
}

function paletteIndexFor(r, g, b, a) {
  if (a === 0) return 0;
  const color = nearestPaletteColor(r, g, b);
  const colorIndex = PALETTE_RGB.findIndex((entry) => entry[0] === color[0] && entry[1] === color[1] && entry[2] === color[2]);
  const alphaStep = Math.max(1, Math.round(a / 255 * 16));
  return 1 + colorIndex * 16 + (alphaStep - 1);
}

function writeIndexedPalettePng(png, file) {
  const alphaSteps = 16;
  const paletteEntries = 1 + PALETTE_RGB.length * alphaSteps;
  const plte = Buffer.alloc(paletteEntries * 3);
  const trns = Buffer.alloc(paletteEntries);
  trns[0] = 0;
  let cursor = 1;
  for (const color of PALETTE_RGB) {
    for (let step = 0; step < alphaSteps; step += 1) {
      plte[cursor * 3] = color[0];
      plte[cursor * 3 + 1] = color[1];
      plte[cursor * 3 + 2] = color[2];
      trns[cursor] = Math.round((step + 1) * 255 / alphaSteps);
      cursor += 1;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(png.width, 0);
  ihdr.writeUInt32BE(png.height, 4);
  ihdr[8] = 8;
  ihdr[9] = 3;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const scanlines = Buffer.alloc((png.width + 1) * png.height);
  for (let y = 0; y < png.height; y += 1) {
    const row = y * (png.width + 1);
    scanlines[row] = 0;
    for (let x = 0; x < png.width; x += 1) {
      const i = (y * png.width + x) * 4;
      scanlines[row + 1 + x] = paletteIndexFor(png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]);
    }
  }
  const idat = deflateSync(scanlines, { level: 9 });
  const output = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('PLTE', plte),
    pngChunk('tRNS', trns),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(file, output);
}

const FONT = {
  A:['01110','10001','10001','11111','10001','10001','10001'],
  B:['11110','10001','10001','11110','10001','10001','11110'],
  C:['01111','10000','10000','10000','10000','10000','01111'],
  D:['11110','10001','10001','10001','10001','10001','11110'],
  E:['11111','10000','10000','11110','10000','10000','11111'],
  F:['11111','10000','10000','11110','10000','10000','10000'],
  G:['01111','10000','10000','10011','10001','10001','01111'],
  H:['10001','10001','10001','11111','10001','10001','10001'],
  I:['11111','00100','00100','00100','00100','00100','11111'],
  J:['00111','00010','00010','00010','00010','10010','01100'],
  K:['10001','10010','10100','11000','10100','10010','10001'],
  L:['10000','10000','10000','10000','10000','10000','11111'],
  M:['10001','11011','10101','10101','10001','10001','10001'],
  N:['10001','11001','10101','10011','10001','10001','10001'],
  O:['01110','10001','10001','10001','10001','10001','01110'],
  P:['11110','10001','10001','11110','10000','10000','10000'],
  Q:['01110','10001','10001','10001','10101','10010','01101'],
  R:['11110','10001','10001','11110','10100','10010','10001'],
  S:['01111','10000','10000','01110','00001','00001','11110'],
  T:['11111','00100','00100','00100','00100','00100','00100'],
  U:['10001','10001','10001','10001','10001','10001','01110'],
  V:['10001','10001','10001','10001','10001','01010','00100'],
  W:['10001','10001','10001','10101','10101','10101','01010'],
  X:['10001','10001','01010','00100','01010','10001','10001'],
  Y:['10001','10001','01010','00100','00100','00100','00100'],
  Z:['11111','00001','00010','00100','01000','10000','11111'],
  '0':['01110','10001','10011','10101','11001','10001','01110'],
  '1':['00100','01100','00100','00100','00100','00100','01110'],
  '2':['01110','10001','00001','00010','00100','01000','11111'],
  '3':['11110','00001','00001','01110','00001','00001','11110'],
  '4':['00010','00110','01010','10010','11111','00010','00010'],
  '5':['11111','10000','10000','11110','00001','00001','11110'],
  '6':['01110','10000','10000','11110','10001','10001','01110'],
  '7':['11111','00001','00010','00100','01000','01000','01000'],
  '8':['01110','10001','10001','01110','10001','10001','01110'],
  '9':['01110','10001','10001','01111','00001','00001','01110'],
  '_':['00000','00000','00000','00000','00000','00000','11111'],
  '-':['00000','00000','00000','01110','00000','00000','00000'],
  ' ':['00000','00000','00000','00000','00000','00000','00000'],
};

function setPixel(png, x, y, rgb) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const i = (y * png.width + x) * 4;
  png.data[i] = rgb[0];
  png.data[i + 1] = rgb[1];
  png.data[i + 2] = rgb[2];
  png.data[i + 3] = 255;
}

function fillRect(png, x, y, w, h, rgb) {
  for (let yy = y; yy < y + h; yy += 1) for (let xx = x; xx < x + w; xx += 1) setPixel(png, xx, yy, rgb);
}

function strokeRect(png, x, y, w, h, rgb) {
  fillRect(png, x, y, w, 1, rgb);
  fillRect(png, x, y + h - 1, w, 1, rgb);
  fillRect(png, x, y, 1, h, rgb);
  fillRect(png, x + w - 1, y, 1, h, rgb);
}

function drawText(png, text, x, y, rgb, scale = 1) {
  let cx = x;
  for (const raw of text.toUpperCase()) {
    const glyph = FONT[raw] ?? FONT[' '];
    for (let gy = 0; gy < 7; gy += 1) {
      for (let gx = 0; gx < 5; gx += 1) {
        if (glyph[gy][gx] !== '1') continue;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) setPixel(png, cx + gx * scale + sx, y + gy * scale + sy, rgb);
        }
      }
    }
    cx += 6 * scale;
  }
  return cx - x;
}

function textWidth(text, scale = 1) {
  return text.length * 6 * scale - scale;
}

function makePreview(entries) {
  const cols = 5;
  const cellW = 150;
  const cellH = 150;
  const rows = Math.ceil(entries.length / cols);
  const out = new PNG({ width: cols * cellW + 1, height: rows * cellH + 24 });
  fillRect(out, 0, 0, out.width, out.height, [24, 22, 29]);
  drawText(out, 'V4 SPRITE ATLAS PREVIEW', 8, 8, [242, 232, 213], 1);
  const top = 20;
  for (let n = 0; n < entries.length; n += 1) {
    const entry = entries[n];
    const col = n % cols;
    const row = Math.floor(n / cols);
    const x0 = col * cellW;
    const y0 = top + row * cellH;
    for (let y = 0; y < cellH; y += 1) {
      for (let x = 0; x < cellW; x += 1) {
        const check = ((Math.floor(x / 8) + Math.floor(y / 8)) % 2) === 0;
        setPixel(out, x0 + x, y0 + y, check ? [45, 42, 53] : [32, 30, 38]);
      }
    }
    strokeRect(out, x0, y0, cellW, cellH, [217, 43, 58]);
    const maxW = 118;
    const maxH = 108;
    const scale = Math.min(maxW / entry.image.width, maxH / entry.image.height, 3);
    const dw = Math.max(1, Math.round(entry.image.width * scale));
    const dh = Math.max(1, Math.round(entry.image.height * scale));
    const ox = x0 + Math.floor((cellW - dw) / 2);
    const oy = y0 + 7 + Math.floor((maxH - dh) / 2);
    for (let y = 0; y < dh; y += 1) {
      const sy = Math.min(entry.image.height - 1, Math.floor(y / scale));
      for (let x = 0; x < dw; x += 1) {
        const sx = Math.min(entry.image.width - 1, Math.floor(x / scale));
        const si = (sy * entry.image.width + sx) * 4;
        if (entry.image.data[si + 3] === 0) continue;
        const di = ((oy + y) * out.width + ox + x) * 4;
        for (let c = 0; c < 4; c += 1) out.data[di + c] = entry.image.data[si + c];
      }
    }
    const label = entry.name;
    const scaleText = label.length > 22 ? 1 : 1;
    const lx = x0 + Math.max(3, Math.floor((cellW - textWidth(label, scaleText)) / 2));
    drawText(out, label, lx, y0 + 126, [217, 167, 74], scaleText);
  }
  return out;
}


function makeWhiteSilhouette(image) {
  const out = new PNG({ width: image.width, height: image.height });
  for (let i = 0; i < image.data.length; i += 4) {
    out.data[i] = 0xF2;
    out.data[i + 1] = 0xE8;
    out.data[i + 2] = 0xD5;
    out.data[i + 3] = image.data[i + 3];
  }
  return out;
}

function ensure(file) {
  mkdirSync(dirname(file), { recursive: true });
}

const extracted = [];
for (const sheet of Object.values(sheets)) {
  const path = `assets/raw/${sheet.file}`;
  const png = PNG.sync.read(readFileSync(path));
  const keep = buildKeepMask(png);
  const regions = componentAssignments(png, keep, sheet);
  for (const sprite of sheet.sprites) {
    const cell = extractCell(png, keep, regions, sheet, sprite);
    const image = resizeNearest(cell.crop, cell.targetW, cell.targetH, cell.anchor);
    extracted.push({ ...cell, image });
  }
}

const silhouettes = [];
for (const entry of extracted) {
  if (!/^(hero|enemy|boss|prop)_/.test(entry.name)) continue;
  silhouettes.push({ ...entry, name: `${entry.name}_white`, image: makeWhiteSilhouette(entry.image), internal: true });
}
const allFrames = [...extracted, ...silhouettes];

const duplicates = new Set();
for (const entry of allFrames) {
  if (duplicates.has(entry.name)) throw new Error(`duplicate sprite name ${entry.name}`);
  duplicates.add(entry.name);
}

const packOrder = [...allFrames].sort((a, b) => (b.image.height - a.image.height) || (b.image.width - a.image.width) || a.name.localeCompare(b.name));
let cursorX = PAD;
let cursorY = PAD;
let shelfH = 0;
let atlasH = PAD;
for (const entry of packOrder) {
  const w = entry.image.width;
  const h = entry.image.height;
  if (cursorX + w + PAD > ATLAS_WIDTH) {
    cursorX = PAD;
    cursorY += shelfH + PAD;
    shelfH = 0;
  }
  entry.atlasX = cursorX;
  entry.atlasY = cursorY;
  cursorX += w + PAD;
  shelfH = Math.max(shelfH, h);
  atlasH = Math.max(atlasH, cursorY + h + PAD);
}

const atlas = new PNG({ width: ATLAS_WIDTH, height: atlasH });
for (const entry of allFrames) putImage(atlas, entry.image, entry.atlasX, entry.atlasY);

const frames = {};
for (const entry of allFrames) {
  frames[entry.name] = {
    x: entry.atlasX,
    y: entry.atlasY,
    w: entry.image.width,
    h: entry.image.height,
    ax: entry.anchor === 'bottom' ? entry.image.width / 2 : entry.image.width / 2,
    ay: entry.anchor === 'bottom' ? entry.image.height : entry.image.height / 2,
    anchor: entry.anchor,
    source: entry.source,
    cell: entry.cell,
  };
}
const manifest = {
  image: 'assets/sprites/atlas.png',
  width: ATLAS_WIDTH,
  height: atlasH,
  generatedBy: 'scripts/build-sprites.mjs',
  frames,
};

ensure('public/assets/sprites/atlas.png');
writeIndexedPalettePng(atlas, 'public/assets/sprites/atlas.png');
writeFileSync('public/assets/sprites/sprites.json', `${JSON.stringify(manifest, null, 2)}\n`);
const runtimeFrames = {};
for (const entry of allFrames) {
  runtimeFrames[entry.name] = [entry.atlasX, entry.atlasY, entry.image.width, entry.image.height, entry.image.width / 2, entry.anchor === 'bottom' ? entry.image.height : entry.image.height / 2];
}
const runtimeManifest = { image: manifest.image, width: manifest.width, height: manifest.height, frames: runtimeFrames };
ensure('src/generated/sprites-manifest.ts');
writeFileSync('src/generated/sprites-manifest.ts', `// Generated by scripts/build-sprites.mjs; do not edit by hand.\nexport const SPRITE_MANIFEST = ${JSON.stringify(runtimeManifest)} as const;\nexport type SpriteName = keyof typeof SPRITE_MANIFEST.frames;\n`);

const preview = makePreview(extracted);
ensure('reports/v4/atlas-preview.png');
writeFileSync('reports/v4/atlas-preview.png', PNG.sync.write(preview));

console.log(`sprites: ${allFrames.length} frames (${extracted.length} source + ${silhouettes.length} flash silhouettes), atlas ${ATLAS_WIDTH}x${atlasH}`);
console.log('wrote public/assets/sprites/atlas.png');
console.log('wrote public/assets/sprites/sprites.json');
console.log('wrote src/generated/sprites-manifest.ts');
console.log('wrote reports/v4/atlas-preview.png');
