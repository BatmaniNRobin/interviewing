# Owner handoff

## Required owner actions / verification before real use

- [ ] Populate the STAR story bank with real but non-secret stories and review what may be transmitted if external transcription/scoring is enabled.
- [ ] Configure `TRANSCRIPTION_PROVIDER` and Whisper/OpenAI-compatible credentials only when ready; tests should stay on deterministic providers.
- [ ] Back up `data/interview-db.json` if practice history matters.
- [ ] Run browser microphone QA on the target device before relying on timed practice.

## Standing rules

- Keep deployments private (localhost, LAN, Tailscale, or an authenticated reverse proxy) unless a README explicitly says otherwise.
- Never commit secrets, real personal data, live API tokens, database dumps, or uploaded user artifacts.
- After deployment changes, update this file with the exact credential, backup, scheduler, and device-QA steps the owner still needs to perform.
