import { cpSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';

function directoryBytes(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) total += directoryBytes(path);
    else if (entry.isFile()) total += statSync(path).size;
  }
  return total;
}

await build({ configFile: 'vite.wx.config.ts', logLevel: 'silent' });
cpSync('public/assets', 'dist-wx/assets', { recursive: true });
writeFileSync('dist-wx/game.json', JSON.stringify({ deviceOrientation: 'landscape', showStatusBar: false, networkTimeout: { request: 5000 } }, null, 2));
writeFileSync('dist-wx/project.config.json', JSON.stringify({ appid: 'touristappid', compileType: 'game', libVersion: 'latest', projectname: 'scarf-cult', setting: { es6: true, minified: true } }, null, 2));
const gameBytes = statSync('dist-wx/game.js').size;
const totalBytes = directoryBytes('dist-wx');
const totalLimitBytes = 2 * 1024 * 1024;
console.log(`dist-wx/game.js ${gameBytes} bytes`);
console.log(`dist-wx total ${totalBytes} bytes (limit ${totalLimitBytes})`);
if (totalBytes > totalLimitBytes) throw new Error('dist-wx total exceeds 2.0 MB');
