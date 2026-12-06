import { writeFileSync, statSync } from 'node:fs';
import { build } from 'vite';

await build({ configFile: 'vite.wx.config.ts', logLevel: 'silent' });
writeFileSync('dist-wx/game.json', JSON.stringify({ deviceOrientation: 'landscape', showStatusBar: false, networkTimeout: { request: 5000 } }, null, 2));
writeFileSync('dist-wx/project.config.json', JSON.stringify({ appid: 'touristappid', compileType: 'game', libVersion: 'latest', projectname: 'scarf-cult', setting: { es6: true, minified: true } }, null, 2));
console.log(`dist-wx/game.js ${statSync('dist-wx/game.js').size} bytes`);
