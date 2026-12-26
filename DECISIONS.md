# Decisions

- 2026-12-26: Documentation audit recorded the currently implicit project decisions below; earlier informal decisions may not be represented.
- A zero-dependency local embedded JSON store is used for the vertical slice because the app is single-user and test reproducibility matters.
- Provider seams are used for transcription and scoring so cloud-backed implementations remain optional and replaceable.
- Behavioral scoring exposes STAR dimensions instead of a single opaque score.
