# Architecture

This is a deliberately small, self-hosted, single-user vertical slice. It uses Node's built-in HTTP server, browser APIs, and a JSON embedded datastore so the repository has zero npm dependencies and tests need neither network access nor cloud credentials.

## Components

- `server.js` — HTTP API and static file server. Owns session lifecycle and connects prompt selection, transcription, scoring, STAR retrieval, and persistence.
- `src/prompts.js` — imports numbered prompts from the existing `system_design_questions.txt` and `scenario_questions.txt`, plus built-in behavioral prompts. Prompts are copied into the embedded store with stable IDs.
- `src/db.js` — atomic JSON document store (`data/interview-db.json`) for prompts, stories, sessions, transcripts, scores, and history. This is the "simple local embedded storage" implementation; it can be replaced by SQLite behind the same small data-access surface if concurrent writers ever matter.
- `src/transcription.js` — transcription provider abstraction:
  - `fake` (default): deterministic offline transcript, used by tests and development.
  - `whisper`: OpenAI-compatible `POST /audio/transcriptions`, configured with `WHISPER_*`/`OPENAI_*` env vars.
- `src/scoring.js` — scorer abstraction with deterministic heuristic fallback. System design dimensions: structure, specificity, clarity, time management, technical depth. Behavioral dimensions expose STAR coverage (situation, task, action, result), clarity, time management, and story-bank alignment. `SCORER_API_URL` can point at an external rubric service; failures fall back locally.
- `src/star.js` — parser and relevance matcher for Markdown STAR stories.
- `public/` — browser UI using `MediaRecorder`, `getUserMedia`, `fetch`, a session countdown, typed fallback, results, history, and story import.

## Session flow

1. Browser creates `POST /api/sessions` with type and target duration.
2. Server selects a local prompt and returns it with STAR hints for behavioral sessions.
3. Browser records microphone audio with `MediaRecorder` while a countdown runs. A typed answer path is available for offline/no-microphone use.
4. Audio bytes are posted to `/api/sessions/:id/audio`; the configured transcription provider converts them to text.
5. The scorer receives transcript, prompt, timing, and the STAR bank. The score is persisted with the transcript and session.
6. `/api/history` calculates per-type points and a simple improvement metric: average of the latest three sessions minus average of the first three sessions.

## Data notes

Only metadata and text are stored. Raw audio is intentionally not persisted. JSON writes are atomic via temporary-file rename. For a single-user local app this is sufficient and keeps verification reproducible; SQLite would be preferable if multiple processes or large history volumes become requirements.

## Safety and credentials

No credential is required for the default path. Tests explicitly use the deterministic provider. The real Whisper-compatible provider is only constructed when `TRANSCRIPTION_PROVIDER=whisper`; missing keys then fail fast with a clear error.
