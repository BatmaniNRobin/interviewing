# Mock Interview Loop

A local, self-hosted, single-user mock interview runner built around the interview material already in this repository. It supports timed system-design and behavioral sessions, browser microphone capture, Whisper-compatible transcription, deterministic offline transcription for development, rubric scoring, a Markdown STAR story bank, and improvement history.

## Quick start

Requires Node.js 26.x. There are no npm dependencies.

```bash
npm install --ignore-scripts   # optional; creates/updates lockfile if desired, installs nothing
npm start
```

Open <http://localhost:4173>.

Default configuration uses the deterministic fake transcription provider, so microphone submission works without credentials or network access. For realistic practice, speak naturally; for offline tests/development use the typed fallback or the fake provider transcript.

## Verification

```bash
npm run verify
```

Equivalent individual commands:

```bash
npm run lint       # JavaScript syntax check
npm run typecheck  # dependency-free module-shape/syntax check (closest practical JS equivalent)
npm test           # node:test suite, no external network or microphone
npm run build      # required-file/server-module smoke check
```

## Configuration

Copy `.env.example` to `.env` if desired. The server automatically loads `.env` when present; shell environment variables also work.

Important variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4173` | HTTP port |
| `DATA_FILE` | `./data/interview-db.json` | Embedded local datastore |
| `TRANSCRIPTION_PROVIDER` | `fake` | `fake` or `whisper` |
| `WHISPER_API_KEY` / `OPENAI_API_KEY` | unset | Required only for Whisper provider |
| `WHISPER_BASE_URL` / `OPENAI_BASE_URL` | OpenAI-compatible URL | Whisper-compatible endpoint root |
| `WHISPER_MODEL` | `whisper-1` | Transcription model |
| `SCORER_API_URL` | unset | Optional external rubric scorer |
| `SCORER_API_KEY` | unset | Optional bearer token for scorer |

If `SCORER_API_URL` is absent or unavailable, the deterministic heuristic rubric is used. See `docs/architecture.md` for design notes and tradeoffs.

## Using the interview loop

1. Choose **System design** or **Behavioral / STAR** and a target length.
2. Start the timed session.
3. Grant microphone access and record, or use the typed answer fallback.
4. Submit before or after the target; time management is scored against the target rather than hard-stopping you.
5. Review transcript, rubric dimensions, feedback, and history trends.

System-design prompts are extracted from `system_design_questions.txt`. Scenario questions from `scenario_questions.txt` and several built-in behavioral questions feed the behavioral bank. Prompts are copied into the embedded store with stable IDs.

## STAR story bank

Markdown files under `star-stories/` load automatically. A sample story is included in `star-stories/sample-hotfix.md`; replace it with personal stories. The UI can also import additional Markdown. The format is documented in `docs/star-format.md`.

Behavioral scoring checks STAR coverage (situation, task, action, result), result quantification, pacing, clarity, and whether transcript language aligns with stories in the bank. Story titles/tags are surfaced as hints before recording.

## API sketch

- `POST /api/sessions` — create `{type,targetSeconds}` session
- `GET /api/sessions/:id` — inspect a session
- `POST /api/sessions/:id/audio` — raw audio body plus `x-duration-seconds`
- `POST /api/sessions/:id/submit-text` — submit typed transcript
- `POST /api/sessions/:id/cancel` — cancel active session
- `GET /api/history` — completed sessions, trend points, improvement summary
- `GET /api/stories` / `POST /api/stories/import` — STAR bank operations
- `GET /api/prompts` — imported prompt bank
- `GET /api/health` — configured providers

## Repository data and privacy

Raw audio is not persisted. Transcripts, scores, prompts, imported stories, and timing metadata are stored in `data/interview-db.json`, which is gitignored. The app is single-user and has no authentication; bind/use it locally rather than exposing it to a network.

## Limitations

- The heuristic scorer is a practical practice aid, not a human-quality interviewer or calibrated hiring rubric.
- Fake transcription intentionally returns fixed text so tests are deterministic; it does not represent recognition quality.
- JSON embedded storage is appropriate for one local user but not concurrent multi-process writes.
- Browser recording support depends on `MediaRecorder` and microphone permissions; the typed fallback remains available.
