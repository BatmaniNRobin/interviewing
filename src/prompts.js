const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function stableId(input) {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);
}

function words(input) {
  return input.toLowerCase().match(/[a-z][a-z0-9-]+/g) || [];
}

function parseNumberedPrompts(markdown, type, source) {
  const prompts = [];
  let category = 'general';
  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(/^#\s+(.+)$/);
    if (heading) {
      category = heading[1].replace(/^System Design Questions:\s*/i, '').replace(/^Scenario-Based Questions:\s*/i, '').trim();
      continue;
    }
    const numbered = line.match(/^\s*\d+\.\s+(.+)$/);
    if (!numbered) continue;
    const text = numbered[1].trim();
    prompts.push({
      id: stableId(`${source}:${category}:${text}`),
      type,
      category,
      text,
      tags: [...new Set(words(`${category} ${text}`).filter((w) => w.length > 4).slice(0, 8))],
      source,
    });
  }
  return prompts;
}

const FALLBACK_BEHAVIORAL = [
  'Tell me about a time you had to resolve a disagreement with a teammate or stakeholder.',
  'Describe a time you delivered meaningful improvement under a tight deadline.',
  'Tell me about a production incident you owned. What did you do and what changed afterward?',
  'Describe a time you influenced a technical decision without formal authority.',
  'Tell me about a mistake you made at work and how you recovered from it.',
];

function fallbackBehavioralPrompts() {
  return FALLBACK_BEHAVIORAL.map((text) => ({
    id: stableId(`fallback-behavioral:${text}`),
    type: 'behavioral',
    category: 'behavioral',
    text,
    tags: words(text).filter((w) => w.length > 4),
    source: 'built-in',
  }));
}

function loadPromptBank(rootDir) {
  const prompts = [];
  const systemPath = path.join(rootDir, 'system_design_questions.txt');
  const scenarioPath = path.join(rootDir, 'scenario_questions.txt');
  if (fs.existsSync(systemPath)) {
    prompts.push(...parseNumberedPrompts(fs.readFileSync(systemPath, 'utf8'), 'system_design', 'system_design_questions.txt'));
  }
  if (fs.existsSync(scenarioPath)) {
    prompts.push(...parseNumberedPrompts(fs.readFileSync(scenarioPath, 'utf8'), 'behavioral', 'scenario_questions.txt'));
  }
  prompts.push(...fallbackBehavioralPrompts());
  const seen = new Set();
  return prompts.filter((prompt) => {
    if (seen.has(prompt.id)) return false;
    seen.add(prompt.id);
    return true;
  });
}

function seedPrompts(db, rootDir) {
  const existing = new Set(db.all('prompts').map((prompt) => prompt.id));
  const missing = loadPromptBank(rootDir).filter((prompt) => !existing.has(prompt.id));
  if (missing.length) db.insertMany('prompts', missing.map((prompt) => ({ ...prompt, createdAt: new Date().toISOString() })));
  return db.all('prompts');
}

function choosePrompt(db, type) {
  const candidates = db.all('prompts').filter((prompt) => prompt.type === type);
  if (!candidates.length) throw new Error(`No prompts available for ${type}`);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

module.exports = { stableId, parseNumberedPrompts, loadPromptBank, seedPrompts, choosePrompt, fallbackBehavioralPrompts };
