---
name: log-ai-usage
description: Append an honest entry to docs/ai-usage-log.md after finishing a task, after a notable AI failure or hallucination, or when a human had to step in.
---

# log-ai-usage

`docs/ai-usage-log.md` feeds Karl's course reflection. Accuracy matters more
than looking good: failures and fixes are as useful as successes.

## When

- After finishing a task or PR.
- After a notable failure, wrong assumption, or hallucinated API/file.
- Whenever Karl had to intervene.

## Steps

1. Get today's date with `date +%F` (don't guess it).
2. Append (don't rewrite earlier entries) at the end of the file:

```
### <YYYY-MM-DD> — <task or PR>
- Tool: <Claude Code cloud session / subagent / skill name / other>
- What it did: <one line>
- Outcome: worked first try | needed fixes | failed
- Human intervention: <none | what Karl had to do>
- Notable: <hallucination, surprising success, time saved, lesson>
```

3. Pick exactly one Outcome value. "needed fixes" if any check, test, or
   reviewer finding forced a change.
4. Keep each line to one sentence. Name concrete things (file, command, error).
5. Commit with the related work, or alone as `docs: ai usage log`.
