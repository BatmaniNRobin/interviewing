const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const required = [
  'server.js',
  'public/index.html',
  'public/app.js',
  'public/style.css',
  'src/db.js',
  'src/prompts.js',
  'src/scoring.js',
  'src/star.js',
  'src/transcription.js',
  'docs/star-format.md',
  '.env.example',
];

for (const file of required) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) throw new Error(`Missing build artifact/source file: ${file}`);
  if (!fs.statSync(full).size) throw new Error(`Empty required file: ${file}`);
}

const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
for (const asset of ['/app.js', '/style.css']) {
  if (!html.includes(asset)) throw new Error(`index.html does not reference ${asset}`);
}

const { createApp } = require('../server');
if (typeof createApp !== 'function') throw new Error('server.js does not export createApp');
console.log(`Build check passed: ${required.length} required files and server module are present.`);
