import { writeFileSync, statSync } from 'node:fs';
import { build } from 'vite';

await build({ configFile: 'vite.wx.config.ts', logLevel: 'silent' });
writeFileSync('dist-wx/game.json', JSON.stringify({ deviceOrientation: 'landscape', showStatusBar: false, networkTimeout: { request: 5000 } }, null, 2));
writeFileSync('dist-wx/project.config.json', JSON.stringify({ appid: 'touristappid', compileType: 'game', libVersion: 'latest', projectname: 'scarf-cult', setting: { es6: true, minified: true } }, null, 2));
const gameBytes = statSync('dist-wx/game.js').size;
const gameLimitBytes = 110 * 1024;
console.log(`dist-wx/game.js ${gameBytes} bytes (limit ${gameLimitBytes})`);
if (gameBytes > gameLimitBytes) throw new Error('dist-wx/game.js exceeds 110 KB');
