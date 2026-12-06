import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

function listFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) listFiles(path, out);
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

const dist = 'dist';
try {
  statSync(dist);
} catch {
  console.error('dist/ not found; run npm run build first');
  process.exit(1);
}

const files = listFiles(dist).filter((file) => !file.endsWith('.map'));
let total = 0;
const rows: { file: string; rawBytes: number; gzipBytes: number }[] = [];
for (const file of files) {
  const body = readFileSync(file);
  const gzipBytes = gzipSync(body).byteLength;
  total += gzipBytes;
  rows.push({ file: relative(dist, file), rawBytes: body.byteLength, gzipBytes });
}

const limitBytes = 150 * 1024;
const report = { totalGzipBytes: total, limitBytes, pass: total < limitBytes, files: rows };
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!report.pass) process.exit(1);
