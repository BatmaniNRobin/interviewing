const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreBehavioral, scoreSystemDesign, HeuristicScorer } = require('../src/scoring');
const { FakeTranscriber } = require('../src/transcription');

test('behavioral heuristic detects STAR coverage and quantified results', () => {
  const transcript = [
    'The situation was that a critical production deployment pipeline was blocked during customer impact.',
    'My task was to decide whether the security scan truly blocked release and coordinate a safe path.',
    'I implemented a temporary exception, I led the security review, I created a canary release, and I prepared rollback.',
    'The result was deployment recovery in 35 minutes, incidents decreased by 80 percent, and the team learned a better triage process.',
  ].join(' ');
  const score = scoreBehavioral({ transcript, targetSeconds: 120, actualDurationSeconds: 110, stories: [] });
  assert.equal(score.dimensions.situation, 100);
  assert.equal(score.dimensions.task, 100);
  assert.equal(score.dimensions.action, 100);
  assert.ok(score.dimensions.result >= 90);
  assert.ok(score.overall > 70);
});

test('weak behavioral answer receives actionable STAR feedback', () => {
  const score = scoreBehavioral({ transcript: 'We fixed it and moved on.', targetSeconds: 120, actualDurationSeconds: 20, stories: [] });
  assert.ok(score.overall < 70);
  assert.ok(score.feedback.some((line) => line.includes('STAR coverage')));
});

test('system design heuristic rewards architecture depth and specificity', () => {
  const transcript = 'First I clarify requirements, traffic, latency, constraints, and success metrics. The architecture uses an API load balancer, Kubernetes services, PostgreSQL database replicas, Redis caching, Kafka asynchronous queue processing, encryption, Prometheus monitoring, tracing, rollback, and canary deployment. I would trade consistency for availability in the notification path, use 2 replicas initially, and scale to 1000 requests per second.';
  const strong = scoreSystemDesign({ transcript, targetSeconds: 180, actualDurationSeconds: 170 });
  const weak = scoreSystemDesign({ transcript: 'I would use microservices and make it scalable.', targetSeconds: 180, actualDurationSeconds: 10 });
  assert.ok(strong.overall > weak.overall);
  assert.ok(strong.dimensions.technicalDepth > 70);
  assert.ok(strong.dimensions.structure > 70);
});

test('heuristic scorer honors behavioral/system dispatch', async () => {
  const scorer = new HeuristicScorer();
  const behavioral = await scorer.score({ type: 'behavioral', transcript: 'situation task I implemented result improved by 20 percent', targetSeconds: 60, actualDurationSeconds: 55, stories: [] });
  const system = await scorer.score({ type: 'system_design', transcript: 'requirements architecture database cache monitoring tradeoff', targetSeconds: 60, actualDurationSeconds: 55, stories: [] });
  assert.ok('storyAlignment' in behavioral.dimensions);
  assert.ok('technicalDepth' in system.dimensions);
});

test('fake transcription is deterministic and offline', async () => {
  const transcriber = new FakeTranscriber();
  const input = { audioBuffer: Buffer.from('abc'), mimeType: 'audio/webm' };
  const first = await transcriber.transcribe(input);
  const second = await transcriber.transcribe(input);
  assert.deepEqual(first, second);
  assert.equal(first.provider, 'fake-deterministic');
  assert.match(first.text, /clarify the requirements/);
});
