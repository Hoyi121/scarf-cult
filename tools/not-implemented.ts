const milestone = process.argv[2] ?? 'M2';
const command = process.argv[3] ?? 'test';
process.stdout.write(`NOT IMPLEMENTED (${milestone}): ${command}\n`);
process.exit(2);
