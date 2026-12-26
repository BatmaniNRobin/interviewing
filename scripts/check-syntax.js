const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const skip = new Set(['.git', 'node_modules', 'data']);
const files = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) files.push(full);
  }
}

walk(root);
let failed = false;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed = true;
    console.error(result.stderr || result.stdout);
  }
}

if (!failed && process.argv.includes('--strict-shape')) {
  const requiredExports = [
    ['server.js', 'createApp'],
    ['src/transcription.js', 'createTranscriptionProvider'],
    ['src/scoring.js', 'createScorer'],
    ['src/star.js', 'parseStoryMarkdown'],
  ];
  for (const [file, marker] of requiredExports) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    if (!source.includes(marker)) {
      failed = true;
      console.error(`${file} does not expose expected module shape (${marker})`);
    }
  }
}

if (failed) process.exit(1);
console.log(`Syntax/module-shape check passed for ${files.length} JavaScript files.`);
