const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { JsonDatabase } = require('./src/db');
const { seedPrompts, choosePrompt } = require('./src/prompts');
const { parseStoryMarkdown, relevantStories } = require('./src/star');
const { createTranscriptionProvider } = require('./src/transcription');
const { createScorer } = require('./src/scoring');

try {
  process.loadEnvFile?.();
} catch (error) {
  void error;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    ...headers,
  });
  res.end(payload);
}

function sendJson(res, status, body) {
  send(res, status, body, { 'content-type': 'application/json; charset=utf-8' });
}

function readBody(req, limit = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > limit) {
        reject(new Error('Request body is too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const body = await readBody(req, 2 * 1024 * 1024);
  if (!body.length) return {};
  return JSON.parse(body.toString('utf8'));
}

function publicSession(session) {
  if (!session) return null;
  const { audioBytes, ...rest } = session;
  return rest;
}

function loadStoryFiles(db, rootDir) {
  const storiesDir = path.join(rootDir, 'star-stories');
  if (!fs.existsSync(storiesDir)) return;
  const existing = new Set(db.all('stories').map((story) => story.id));
  const additions = [];
  for (const file of fs.readdirSync(storiesDir).filter((name) => name.endsWith('.md')).sort()) {
    const parsed = parseStoryMarkdown(fs.readFileSync(path.join(storiesDir, file), 'utf8'), `star-stories/${file}`);
    for (const story of parsed) {
      if (!existing.has(story.id)) additions.push({ ...story, createdAt: new Date().toISOString() });
    }
  }
  if (additions.length) db.insertMany('stories', additions);
}

async function completeSession({ db, scorer, session, transcript, actualDurationSeconds, transcription }) {
  const stories = session.type === 'behavioral' ? db.all('stories') : [];
  const score = await scorer.score({
    type: session.type,
    prompt: session.promptText,
    transcript,
    targetSeconds: session.targetSeconds,
    actualDurationSeconds,
    stories,
  });
  return db.update('sessions', session.id, {
    status: 'completed',
    transcript,
    transcription,
    actualDurationSeconds: Number.isFinite(actualDurationSeconds) ? actualDurationSeconds : score.estimatedDurationSeconds,
    submittedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    score,
  });
}

function summarizeHistory(sessions) {
  const completed = sessions
    .filter((session) => session.status === 'completed' && session.score)
    .sort((a, b) => new Date(a.completedAt) - new Date(b.completedAt));
  const byType = {};
  for (const type of ['system_design', 'behavioral']) {
    const rows = completed.filter((session) => session.type === type);
    const points = rows.map((session, index) => ({
      sessionId: session.id,
      index: index + 1,
      completedAt: session.completedAt,
      overall: session.score.overall,
      dimensions: session.score.dimensions,
      promptText: session.promptText,
    }));
    const average = (items) => (items.length ? Math.round(items.reduce((sum, item) => sum + item.overall, 0) / items.length) : null);
    const first = average(points.slice(0, 3));
    const recent = average(points.slice(-3));
    byType[type] = {
      count: points.length,
      firstAverage: first,
      recentAverage: recent,
      improvement: first !== null && recent !== null ? recent - first : null,
      points,
    };
  }
  return { count: completed.length, byType, sessions: completed.map(publicSession).reverse() };
}

function createApp(options = {}) {
  const rootDir = options.rootDir || __dirname;
  const dataFile = options.dataFile || process.env.DATA_FILE || path.join(rootDir, 'data', 'interview-db.json');
  const db = options.db || new JsonDatabase(dataFile);
  seedPrompts(db, rootDir);
  loadStoryFiles(db, rootDir);
  const transcriber = options.transcriber || createTranscriptionProvider(options.env || process.env);
  const scorer = options.scorer || createScorer(options.env || process.env);
  const publicDir = path.join(rootDir, 'public');

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const route = `${req.method} ${url.pathname}`;
    try {
      if (route === 'GET /api/health') {
        return sendJson(res, 200, { ok: true, transcriber: transcriber.name, scorer: scorer.name });
      }

      if (route === 'GET /api/prompts') {
        return sendJson(res, 200, { prompts: db.all('prompts') });
      }

      if (route === 'GET /api/stories') {
        return sendJson(res, 200, { stories: db.all('stories') });
      }

      if (route === 'POST /api/stories/import') {
        const body = await readJson(req);
        if (!body.markdown || typeof body.markdown !== 'string') return sendJson(res, 400, { error: 'markdown is required' });
        const parsed = parseStoryMarkdown(body.markdown, body.source || 'api-import');
        if (!parsed.length) return sendJson(res, 400, { error: 'No valid STAR stories found. See docs/star-format.md.' });
        const imported = parsed.map((story) => db.upsertById('stories', { ...story, createdAt: new Date().toISOString() }));
        db.save();
        return sendJson(res, 201, { imported: imported.length, stories: imported });
      }

      if (route === 'GET /api/history') {
        return sendJson(res, 200, summarizeHistory(db.all('sessions')));
      }

      if (route === 'POST /api/sessions') {
        const body = await readJson(req);
        const type = body.type === 'system_design' ? 'system_design' : 'behavioral';
        const targetSeconds = clampInteger(body.targetSeconds, 60, 900, type === 'system_design' ? 300 : 180);
        const prompt = choosePrompt(db, type);
        const stories = type === 'behavioral' ? relevantStories(prompt, db.all('stories')) : [];
        const session = db.insert('sessions', {
          id: crypto.randomUUID(),
          type,
          promptId: prompt.id,
          promptText: prompt.text,
          promptCategory: prompt.category,
          targetSeconds,
          status: 'active',
          createdAt: new Date().toISOString(),
          storyHints: stories,
          transcript: null,
          transcription: null,
          actualDurationSeconds: null,
          score: null,
        });
        return sendJson(res, 201, { session: publicSession(session) });
      }

      const sessionMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)(?:\/(audio|submit-text|cancel))?$/);
      if (sessionMatch) {
        const session = db.find('sessions', decodeURIComponent(sessionMatch[1]));
        if (!session) return sendJson(res, 404, { error: 'Session not found' });
        const action = sessionMatch[2] || '';

        if (req.method === 'GET' && !action) return sendJson(res, 200, { session: publicSession(session) });

        if (req.method === 'POST' && action === 'cancel') {
          if (session.status === 'active') db.update('sessions', session.id, { status: 'cancelled', completedAt: new Date().toISOString() });
          return sendJson(res, 200, { session: publicSession(db.find('sessions', session.id)) });
        }

        if (session.status !== 'active') return sendJson(res, 409, { error: `Session is already ${session.status}` });

        if (req.method === 'POST' && action === 'submit-text') {
          const body = await readJson(req);
          if (!body.transcript || typeof body.transcript !== 'string' || body.transcript.trim().length < 10) {
            return sendJson(res, 400, { error: 'transcript of at least 10 characters is required' });
          }
          const updated = await completeSession({
            db,
            scorer,
            session,
            transcript: body.transcript.trim(),
            actualDurationSeconds: Number(body.actualDurationSeconds) || null,
            transcription: { provider: 'typed-or-debug', confidence: 1 },
          });
          return sendJson(res, 200, { session: publicSession(updated) });
        }

        if (req.method === 'POST' && action === 'audio') {
          const audioBuffer = await readBody(req);
          if (!audioBuffer.length) return sendJson(res, 400, { error: 'audio body is required' });
          const mimeType = req.headers['content-type'] || 'audio/webm';
          const actualDurationSeconds = Number(req.headers['x-duration-seconds']) || null;
          const transcription = await transcriber.transcribe({ audioBuffer, mimeType, session });
          if (!transcription.text || !transcription.text.trim()) return sendJson(res, 502, { error: 'transcription returned empty text' });
          const updated = await completeSession({
            db,
            scorer,
            session,
            transcript: transcription.text.trim(),
            actualDurationSeconds,
            transcription: { provider: transcription.provider, confidence: transcription.confidence ?? null },
          });
          return sendJson(res, 200, { session: publicSession(updated) });
        }
      }

      if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
        const requested = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
        const filePath = path.normalize(path.join(publicDir, requested));
        if (!filePath.startsWith(publicDir)) return send(res, 403, 'Forbidden');
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          return send(res, 200, fs.readFileSync(filePath), { 'content-type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream' });
        }
        return send(res, 404, 'Not found');
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (error) {
      const status = error instanceof SyntaxError ? 400 : 500;
      return sendJson(res, status, { error: error.message });
    }
  });
}

function clampInteger(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function start() {
  const port = Number(process.env.PORT || 4173);
  const server = createApp();
  server.listen(port, () => {
    console.log(`Mock interview loop running at http://localhost:${port}`);
    console.log(`Data file: ${process.env.DATA_FILE || path.join(__dirname, 'data', 'interview-db.json')}`);
  });
}

if (require.main === module) start();

module.exports = { createApp, summarizeHistory, completeSession };
