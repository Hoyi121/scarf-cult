import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { parseArgs } from 'node:util';
import QRCode from 'qrcode';

const args = parseArgs({
  options: {
    port: { type: 'string', default: '4173' },
  },
  allowPositionals: false,
});
const port = Number.parseInt(args.values.port, 10);
if (!Number.isInteger(port) || port <= 0) throw new Error('invalid port');

const viteBin = 'node_modules/vite/bin/vite.js';
if (!existsSync('dist/index.html')) {
  process.stdout.write('dist/ not found; building production bundle...\n');
  const build = spawnSync(process.execPath, [viteBin, 'build'], { stdio: 'inherit' });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const server = spawn(process.execPath, [viteBin, 'preview', '--host', '0.0.0.0', '--port', String(port)], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.pipe(process.stdout);
server.stderr.pipe(process.stderr);

const addresses: string[] = [];
for (const infos of Object.values(networkInterfaces())) {
  for (const info of infos ?? []) {
    if (info.family === 'IPv4' && !info.internal) addresses.push(info.address);
  }
}

const urls = [`http://localhost:${port}/`, ...addresses.map((ip) => `http://${ip}:${port}/`)];
process.stdout.write('\nSCARF.CULT LAN preview\n');
for (const url of urls) process.stdout.write(`  ${url}\n`);
process.stdout.write('\nScan for first LAN address:\n');
if (addresses.length > 0) {
  const qr = await QRCode.toString(addresses.length > 0 ? `http://${addresses[0]}:${port}/` : urls[0], { type: 'terminal', small: true });
  process.stdout.write(`${qr}\n`);
} else {
  process.stdout.write('No non-internal IPv4 address found; use localhost on this machine.\n');
}

process.on('SIGINT', () => {
  server.kill('SIGINT');
  process.exit(0);
});
process.on('SIGTERM', () => {
  server.kill('SIGTERM');
  process.exit(0);
});
