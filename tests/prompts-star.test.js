const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadPromptBank, parseNumberedPrompts } = require('../src/prompts');
const { parseStoryMarkdown, relevantStories } = require('../src/star');

const root = path.resolve(__dirname, '..');

test('loads local system design and behavioral prompts', () => {
  const prompts = loadPromptBank(root);
  assert.ok(prompts.filter((prompt) => prompt.type === 'system_design').length >= 20);
  assert.ok(prompts.filter((prompt) => prompt.type === 'behavioral').length >= 10);
  assert.equal(new Set(prompts.map((prompt) => prompt.id)).size, prompts.length);
});

test('parses numbered prompts without treating answers as prompts', () => {
  const parsed = parseNumberedPrompts('# System Design Questions: CI/CD\n\n1. Design a pipeline?\nA: Use caching.\n2. Design rollback?\nA: Version artifacts.\n', 'system_design', 'fixture');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].category, 'CI/CD');
  assert.equal(parsed[0].text, 'Design a pipeline?');
});

test('parses STAR markdown stories and ranks relevant stories', () => {
  const markdown = `# Story: Pipeline rescue
tags: cicd, incident, automation
competencies: ownership

## Situation
A pipeline was blocked.

## Task
I had to restore deployment.

## Action
I triaged the scan and automated checks.

## Result
Deployment recovered in 35 minutes and recurrence fell by 80 percent.

---
# Story: Kubernetes migration
tags: kubernetes, migration

## Situation
A cluster needed migration.

## Task
Move workloads safely.

## Action
I planned phased traffic shifts.

## Result
No customer downtime.
`;
  const stories = parseStoryMarkdown(markdown, 'fixture');
  assert.equal(stories.length, 2);
  assert.equal(stories[0].title, 'Pipeline rescue');
  assert.match(stories[0].result, /80 percent/);
  const hints = relevantStories({ text: 'Tell me about a pipeline incident you owned' }, stories, 1);
  assert.equal(hints[0].title, 'Pipeline rescue');
});
