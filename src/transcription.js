class FakeTranscriber {
  constructor() {
    this.name = 'fake-deterministic';
  }

  async transcribe({ audioBuffer, mimeType = 'application/octet-stream' }) {
    const bytes = audioBuffer?.length || 0;
    const durationHint = Math.max(1, Math.round(bytes / 16000));
    return {
      provider: this.name,
      text: [
        'First, I clarify the requirements, constraints, users, and success metrics.',
        'Then I describe the architecture with concrete components, APIs, data storage, caching, asynchronous queues, and scaling tradeoffs.',
        'In a similar situation on my team, my task was to reduce deployment risk. I led the design, implemented progressive delivery, added monitoring, and documented rollback.',
        'The result was a measurable improvement: deployment time dropped by forty percent, incidents decreased, and the team learned a reusable operating pattern.',
        ` deterministic offline transcript for ${bytes} bytes of ${mimeType}, approximately ${durationHint} seconds of audio.`,
      ].join(' '),
      confidence: 1,
    };
  }
}

class WhisperCompatibleTranscriber {
  constructor(env) {
    this.name = 'whisper-compatible';
    this.apiKey = env.WHISPER_API_KEY || env.OPENAI_API_KEY;
    this.baseUrl = (env.WHISPER_BASE_URL || env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    this.model = env.WHISPER_MODEL || 'whisper-1';
    if (!this.apiKey) throw new Error('WHISPER_API_KEY or OPENAI_API_KEY is required for whisper transcription');
  }

  async transcribe({ audioBuffer, mimeType = 'audio/webm' }) {
    const form = new FormData();
    const extension = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : 'webm';
    form.set('file', new Blob([audioBuffer], { type: mimeType }), `answer.${extension}`);
    form.set('model', this.model);
    const response = await fetch(`${this.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}` },
      body: form,
    });
    if (!response.ok) throw new Error(`Whisper transcription failed: ${response.status} ${await response.text()}`);
    const json = await response.json();
    return { provider: this.name, text: json.text || '', confidence: json.confidence ?? null };
  }
}

function createTranscriptionProvider(env = process.env) {
  const provider = (env.TRANSCRIPTION_PROVIDER || 'fake').toLowerCase();
  if (provider === 'whisper' || provider === 'openai') return new WhisperCompatibleTranscriber(env);
  if (provider !== 'fake') throw new Error(`Unsupported TRANSCRIPTION_PROVIDER: ${provider}`);
  return new FakeTranscriber();
}

module.exports = { FakeTranscriber, WhisperCompatibleTranscriber, createTranscriptionProvider };
