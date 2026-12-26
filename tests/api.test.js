const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../server');

const root = path.resolve(__dirname, '..');

async function withServer(fn) {
  const directory = path.join(root, 'data', `test-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  fs.mkdirSync(directory, { recursive: true });
  const server = createApp({
    rootDir: root,
    dataFile: path.join(directory, 'db.json'),
    env: { TRANSCRIPTION_PROVIDER: 'fake' },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

async function json(response) {
  const body = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${body.error}`);
  return body;
}

test('API runs typed behavioral session and reports history', async () => {
  await withServer(async (base) => {
    const created = await json(await fetch(`${base}/api/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'behavioral', targetSeconds: 120 }),
    }));
    assert.equal(created.session.status, 'active');
    assert.ok(created.session.promptText.length > 10);

    const transcript = 'The situation was a blocked pipeline. My task was to restore deployment safely. I implemented scan triage, I led a canary release, and I created rollback automation. The result was recovery in 35 minutes and repeat blocks decreased by 80 percent.';
    const completed = await json(await fetch(`${base}/api/sessions/${created.session.id}/submit-text`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ transcript, actualDurationSeconds: 110 }),
    }));
    assert.equal(completed.session.status, 'completed');
    assert.equal(completed.session.transcription.provider, 'typed-or-debug');
    assert.ok(completed.session.score.overall > 60);
    assert.ok('situation' in completed.session.score.dimensions);

    const history = await json(await fetch(`${base}/api/history`));
    assert.equal(history.count, 1);
    assert.equal(history.byType.behavioral.count, 1);
    assert.equal(history.byType.behavioral.points[0].overall, completed.session.score.overall);
  });
});

test('API accepts raw audio, uses fake transcription, and persists no audio bytes', async () => {
  await withServer(async (base) => {
    const created = await json(await fetch(`${base}/api/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'system_design', targetSeconds: 180 }),
    }));
    const audio = Buffer.alloc(32000, 7);
    const completed = await json(await fetch(`${base}/api/sessions/${created.session.id}/audio`, {
      method: 'POST',
      headers: { 'content-type': 'audio/webm', 'x-duration-seconds': '120' },
      body: audio,
    }));
    assert.equal(completed.session.status, 'completed');
    assert.equal(completed.session.transcription.provider, 'fake-deterministic');
    assert.match(completed.session.transcript, /deterministic offline transcript/);
    assert.equal(completed.session.audioBytes, undefined);
    assert.ok('technicalDepth' in completed.session.score.dimensions);
  });
});

test('story import endpoint validates and stores STAR markdown', async () => {
  await withServer(async (base) => {
    const markdown = '# Story: Test ownership\ntags: ownership, testing\n\n## Situation\nContext.\n\n## Task\nOwn it.\n\n## Action\nI fixed it.\n\n## Result\nImproved by 20 percent.';
    const imported = await json(await fetch(`${base}/api/stories/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ markdown }),
    }));
    assert.equal(imported.imported, 1);
    const stories = await json(await fetch(`${base}/api/stories`));
    assert.ok(stories.stories.some((story) => story.title === 'Test ownership'));

    const bad = await fetch(`${base}/api/stories/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: 'not a story' }),
    });
    assert.equal(bad.status, 400);
  });
});

test('health and prompt endpoints expose local offline configuration', async () => {
  await withServer(async (base) => {
    const health = await json(await fetch(`${base}/api/health`));
    assert.equal(health.ok, true);
    assert.equal(health.transcriber, 'fake-deterministic');
    const prompts = await json(await fetch(`${base}/api/prompts`));
    assert.ok(prompts.prompts.length > 20);
  });
});
