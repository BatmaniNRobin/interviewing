# STAR story Markdown format

Files in `star-stories/*.md` are imported automatically when the server starts. Multiple stories may be placed in one file by separating them with a line containing only `---`.

```markdown
# Story: Concise title
tags: comma, separated, keywords
competencies: ownership, communication
metrics: optional quantified outcomes

## Situation
Context, constraints, stakeholders, and why the moment mattered.

## Task
Your responsibility or goal. Keep it distinct from the team's goal.

## Action
Specific things *you* did, in order. Include decisions, tradeoffs, collaboration, and technical details.

## Result
Outcomes, measurements, learning, and what changed afterward.

---
# Story: Another title
...
```

Import notes:

- `# Story:` is required; the four `##` sections are strongly recommended.
- `tags` and `competencies` connect stories to behavioral prompts and scoring.
- `metrics` should be concrete: percentages, elapsed time, incident reduction, money saved, adoption, or reliability improvements.
- The sample in `star-stories/sample-hotfix.md` is illustrative and can be replaced with personal stories.
- Stories are copied into the local embedded datastore at startup/import time, so runtime operation does not depend on files outside this repository.
