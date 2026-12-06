import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PurityViolation {
  readonly file: string;
  readonly line: number;
  readonly rule: string;
  readonly text: string;
}

const FORBIDDEN: readonly { readonly rule: string; readonly pattern: RegExp }[] = [
  { rule: 'window', pattern: /\bwindow\b/ },
  { rule: 'document', pattern: /\bdocument\b/ },
  { rule: 'Canvas', pattern: /\bCanvas\b|\bcanvas\b/ },
  { rule: 'Math.random', pattern: /\bMath\s*\.\s*random\b/ },
  { rule: 'Date', pattern: /\bDate\b/ },
  { rule: 'performance', pattern: /\bperformance\b/ },
  { rule: 'Math.sin', pattern: /\bMath\s*\.\s*sin\b/ },
  { rule: 'Math.cos', pattern: /\bMath\s*\.\s*cos\b/ },
  { rule: 'Math.tan', pattern: /\bMath\s*\.\s*tan\b/ },
  { rule: 'Math.atan2', pattern: /\bMath\s*\.\s*atan2\b/ },
];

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

export function checkSimPurity(root = 'src/sim'): PurityViolation[] {
  const violations: PurityViolation[] = [];
  for (const file of listTsFiles(root)) {
    const source = stripComments(readFileSync(file, 'utf8'));
    const lines = source.split(/\r?\n/);
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex];
      for (const forbidden of FORBIDDEN) {
        if (forbidden.pattern.test(line)) {
          violations.push({ file, line: lineIndex + 1, rule: forbidden.rule, text: line.trim() });
        }
      }
    }
  }
  return violations;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const violations = checkSimPurity();
  if (violations.length > 0) {
    for (const v of violations) console.error(`${v.file}:${v.line} forbidden ${v.rule}: ${v.text}`);
    process.exit(1);
  }
  process.stdout.write('check-sim-purity: PASS\n');
}
