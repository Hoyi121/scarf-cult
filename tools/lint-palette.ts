import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface PaletteViolation {
  readonly file: string;
  readonly line: number;
  readonly rule: string;
  readonly text: string;
}

function listTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) listTsFiles(path, out);
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(path);
  }
  return out;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function lintPalette(root = 'src'): PaletteViolation[] {
  const violations: PaletteViolation[] = [];
  const colorLiteral = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;
  const styleAssignment = /\b(?:fillStyle|strokeStyle)\s*=\s*([^;]+)/;

  for (const file of listTsFiles(root)) {
    if (file.endsWith('src/data/palette.ts')) continue;
    const source = stripComments(readFileSync(file, 'utf8'));
    const lines = source.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (colorLiteral.test(line)) violations.push({ file, line: i + 1, rule: 'color-literal', text: line.trim() });
      const assignment = styleAssignment.exec(line);
      if (assignment && !/^\s*PAL\.[A-Z]+\s*$/.test(assignment[1]) && !/gradient\s*(?:as\s+[^;]+)?\s*$/.test(assignment[1])) {
        violations.push({ file, line: i + 1, rule: 'style-not-pal', text: line.trim() });
      }
    }
  }
  return violations;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const violations = lintPalette();
  if (violations.length > 0) {
    for (const v of violations) console.error(`${v.file}:${v.line} ${v.rule}: ${v.text}`);
    process.exit(1);
  }
  process.stdout.write('lint-palette: PASS\n');
}
