const { storyKeywords } = require('./star');

const RUBRIC_VERSION = 'heuristic-v1';

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function countWords(text) {
  return (text.match(/\b[\w'-]+\b/g) || []).length;
}

function hits(text, needles) {
  const lower = text.toLowerCase();
  return needles.filter((needle) => lower.includes(needle)).length;
}

function numberCount(text) {
  return (text.match(/\b\d+(?:\.\d+)?%?\b/g) || []).length;
}

function estimatedDuration(text, actualDurationSeconds) {
  if (Number.isFinite(actualDurationSeconds) && actualDurationSeconds > 0) return actualDurationSeconds;
  return Math.round((countWords(text) / 150) * 60);
}

function timeScore(text, targetSeconds, actualDurationSeconds) {
  const actual = estimatedDuration(text, actualDurationSeconds);
  if (!targetSeconds) return { score: 75, actual };
  const ratio = actual / targetSeconds;
  let score;
  if (ratio < 0.45) score = 45 + ratio * 70;
  else if (ratio <= 1.15) score = 100 - Math.abs(0.9 - ratio) * 35;
  else score = 100 - (ratio - 1.15) * 75;
  return { score: clamp(score, 20, 100), actual };
}

function clarityScore(text) {
  const words = countWords(text);
  const fillers = (text.toLowerCase().match(/\b(um|uh|like|you know|basically|actually)\b/g) || []).length;
  const sentences = Math.max(1, (text.match(/[.!?]+/g) || []).length);
  const averageSentence = words / sentences;
  let score = 82;
  if (words < 45) score -= 18;
  if (words > 650) score -= 15;
  if (averageSentence > 34) score -= 14;
  if (averageSentence < 7) score -= 8;
  score -= Math.min(25, fillers * 4);
  if (/\b(first|then|next|finally|because|therefore|however)\b/i.test(text)) score += 10;
  return clamp(score);
}

function specificityScore(text, technical = false) {
  const technologies = hits(text, ['kubernetes', 'docker', 'terraform', 'ansible', 'postgres', 'mysql', 'redis', 'kafka', 's3', 'aws', 'gcp', 'azure', 'prometheus', 'grafana', 'api', 'database', 'cache', 'queue', 'load balancer', 'ci/cd', 'helm']);
  const examples = hits(text, ['for example', 'for instance', 'in a similar', 'specifically', 'concretely', 'measured', 'metric']);
  let score = 35 + Math.min(35, numberCount(text) * 8) + Math.min(technical ? 30 : 20, technologies * 5) + examples * 6;
  if (countWords(text) > 100) score += 6;
  return clamp(score);
}

function scoreSystemDesign({ transcript, targetSeconds, actualDurationSeconds }) {
  const structureKeywords = ['requirement', 'constraint', 'clarify', 'architecture', 'component', 'api', 'data model', 'scale', 'traffic', 'latency', 'tradeoff', 'failure', 'monitor', 'rollback'];
  const depthCategories = [
    ['cache', 'caching', 'cdn'],
    ['database', 'shard', 'replica', 'index', 'postgres', 'mysql'],
    ['queue', 'kafka', 'event', 'asynchronous'],
    ['consistency', 'availability', 'partition', 'cap theorem'],
    ['security', 'authentication', 'authorization', 'encryption', 'secret'],
    ['observability', 'monitoring', 'logging', 'metrics', 'tracing'],
    ['deployment', 'rollback', 'canary', 'blue/green', 'ci/cd'],
  ];
  const structureHits = hits(transcript, structureKeywords);
  const categoryHits = depthCategories.filter((group) => group.some((needle) => transcript.toLowerCase().includes(needle))).length;
  const timing = timeScore(transcript, targetSeconds, actualDurationSeconds);
  const dimensions = {
    structure: clamp(25 + structureHits * 8),
    specificity: specificityScore(transcript, true),
    clarity: clarityScore(transcript),
    timeManagement: timing.score,
    technicalDepth: clamp(25 + categoryHits * 10 + Math.min(15, numberCount(transcript) * 3)),
  };
  const overall = clamp(
    dimensions.structure * 0.2 +
      dimensions.specificity * 0.2 +
      dimensions.clarity * 0.15 +
      dimensions.timeManagement * 0.15 +
      dimensions.technicalDepth * 0.3,
  );
  const feedback = [];
  if (dimensions.structure < 70) feedback.push('Use an explicit interview structure: requirements, high-level design, deep dives, tradeoffs, and operations.');
  if (dimensions.specificity < 70) feedback.push('Add concrete technologies, quantities, examples, and measurable constraints.');
  if (dimensions.technicalDepth < 70) feedback.push('Go deeper on storage, scaling, consistency, reliability, security, and observability tradeoffs.');
  if (dimensions.timeManagement < 70) feedback.push(`Pace the answer closer to the target; estimated duration was ${timing.actual}s versus ${targetSeconds || 'unset'}s target.`);
  if (!feedback.length) feedback.push('Strong structured answer. Keep making tradeoffs explicit and quantify the operating constraints.');
  return { provider: 'heuristic', rubricVersion: RUBRIC_VERSION, overall, dimensions, feedback, estimatedDurationSeconds: timing.actual };
}

function starPartPresent(part, text) {
  const lower = text.toLowerCase();
  const explicit = new RegExp(`\\b${part}\\b`, 'i').test(text);
  const cues = {
    situation: ['situation', 'context', 'at the time', 'when i was', 'team was', 'project'],
    task: ['task', 'goal', 'responsible', 'needed to', 'my job', 'objective'],
    action: ['i implemented', 'i led', 'i created', 'i built', 'i decided', 'i negotiated', 'i investigated', 'i automated', 'i worked'],
    result: ['result', 'outcome', 'reduced', 'increased', 'improved', 'decreased', 'saved', 'learned', '%'],
  };
  return explicit || cues[part].some((cue) => lower.includes(cue));
}

function scoreBehavioral({ transcript, targetSeconds, actualDurationSeconds, stories = [] }) {
  const parts = ['situation', 'task', 'action', 'result'];
  const partScores = Object.fromEntries(parts.map((part) => [part, starPartPresent(part, transcript) ? 100 : 25]));
  const timing = timeScore(transcript, targetSeconds, actualDurationSeconds);
  const lower = transcript.toLowerCase();
  let bestStory = null;
  let bestOverlap = 0;
  for (const story of stories) {
    const overlap = storyKeywords(story).filter((word) => lower.includes(word)).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestStory = story;
    }
  }
  const hasMetric = numberCount(transcript) > 0 || /\bpercent|reduced|increased|improved|saved\b/i.test(transcript);
  const dimensions = {
    situation: partScores.situation,
    task: partScores.task,
    action: partScores.action,
    result: clamp(partScores.result + (hasMetric ? 10 : -10)),
    clarity: clarityScore(transcript),
    timeManagement: timing.score,
    storyAlignment: bestStory ? clamp(35 + bestOverlap * 15) : 40,
  };
  const overall = clamp(
    dimensions.situation * 0.13 +
      dimensions.task * 0.13 +
      dimensions.action * 0.24 +
      dimensions.result * 0.2 +
      dimensions.clarity * 0.12 +
      dimensions.timeManagement * 0.1 +
      dimensions.storyAlignment * 0.08,
  );
  const missing = parts.filter((part) => partScores[part] < 100).map((part) => part.toUpperCase());
  const feedback = [];
  if (missing.length) feedback.push(`Missing or weak STAR coverage: ${missing.join(', ')}. Label those parts explicitly while practicing.`);
  if (!hasMetric) feedback.push('Quantify the result with a percentage, time saved, incident reduction, revenue, or another measurable outcome.');
  if (bestStory) feedback.push(`Detected alignment with STAR story “${bestStory.title}”; make the connection explicit if intentional.`);
  else if (stories.length) feedback.push('Your STAR bank has stories available; explicitly map this answer to one and reuse its strongest proof points.');
  if (!feedback.length) feedback.push('Strong STAR answer with a clear action and measurable result.');
  return {
    provider: 'heuristic',
    rubricVersion: RUBRIC_VERSION,
    overall,
    dimensions,
    feedback,
    estimatedDurationSeconds: timing.actual,
    matchedStoryId: bestStory?.id || null,
  };
}

class HeuristicScorer {
  constructor() {
    this.name = 'heuristic';
  }

  async score(input) {
    if (input.type === 'behavioral') return scoreBehavioral(input);
    return scoreSystemDesign(input);
  }
}

class HttpScorer {
  constructor(env, fallback = new HeuristicScorer()) {
    this.name = 'http-rubric';
    this.url = env.SCORER_API_URL;
    this.apiKey = env.SCORER_API_KEY;
    this.fallback = fallback;
  }

  async score(input) {
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}) },
        body: JSON.stringify(input),
      });
      if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
      const score = await response.json();
      return { ...score, provider: this.name, rubricVersion: score.rubricVersion || 'external' };
    } catch (error) {
      const fallback = await this.fallback.score(input);
      fallback.warning = `External scorer unavailable; deterministic heuristic used instead: ${error.message}`;
      return fallback;
    }
  }
}

function createScorer(env = process.env) {
  if (env.SCORER_API_URL) return new HttpScorer(env);
  return new HeuristicScorer();
}

module.exports = { HeuristicScorer, HttpScorer, createScorer, scoreBehavioral, scoreSystemDesign, clarityScore, timeScore, RUBRIC_VERSION };
