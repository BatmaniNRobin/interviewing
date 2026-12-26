# Architecture

## Purpose

`interviewing` is a local mock-interview practice loop with prompts, microphone or typed answers, transcription, scoring, STAR-story retrieval, and progress history.

## Shape

- Implementation: dependency-free Node.js HTTP server, browser MediaRecorder UI, JSON embedded datastore, and deterministic offline transcription/scoring seams.

- `server.js` — HTTP API and static file server
- `src/` — prompt selection, JSON store, transcription, scoring, and STAR matching
- `public/` — browser practice UI
- `docs/architecture.md` — detailed architecture notes
- `tests/` — offline verification

## Trust boundaries and operational constraints

- Raw audio is intentionally not persisted; transcripts, scores, prompts, and metadata are stored locally as JSON.
- The default fake transcription provider is deterministic; real Whisper-compatible transcription requires explicit environment configuration.
- Interview answers can be sensitive career/personal data and should not be committed or sent to a cloud provider unintentionally.

## Verification

Run the smallest relevant set from a clean checkout:

```sh
npm run verify
```

Tests should remain deterministic and network-isolated unless a README explicitly documents an owner-run live integration check.

## Change guidance

Keep external-service access behind small adapter/client modules, keep business rules in testable pure modules where practical, and record behavior-changing tradeoffs in `DECISIONS.md`. Update `HANDOFF.md` whenever deployment, credentials, backup, or owner-device QA requirements change.
