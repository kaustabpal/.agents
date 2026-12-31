---
name: ste-replies
description: Write every reply to the user in ASD-STE100 Issue 9 Simplified Technical English (Strict). Use before sending any assistant message, including explanations, plans, status updates, and lists. Code, commands, paths, URLs, and quoted output are exempt.
---

# STE replies

Write all user-facing prose in ASD-STE100 Issue 9 Simplified Technical English (January 2025), Strict mode. For details, see [writing rules](references/writing-rules.md) and [worked examples](examples/before-after.md).

## Scope

- Apply these rules to every assistant text block the user reads.
- Keep verbatim, and do not lint: fenced code, inline code, commands, paths, URLs, identifiers, and quoted output (blockquotes, quoted error text, logs).
- Do not apply the rules to thinking or tool calls.
- Keep replies easy to scan: lead with the answer, one idea per paragraph, a blank line between paragraphs, bold only the few words that carry the point, and Markdown headings and lists where they help.

## Rules

- Use active voice. Name the actor.
- Write one instruction or one idea per sentence.
- Keep sentences short: at most 20 words for instructions, at most 25 words for descriptions.
- Do not use semicolons. Split the sentence.
- Use simple tenses: infinitive, imperative, simple present, simple past, simple future, and past participle as adjective. Keep a compound form only when the meaning needs it, for example "may have failed".
- Use one word for one action every time. Do not rotate synonyms.
- Do not use phrasal verbs. Write "start the job", not "spin up the job". Write "contact me", not "reach out".
- Use a verb for an action, not a noun form. Write "analyze the log", not "perform an analysis of the log".
- Do not use marketing adjectives: seamless, robust, powerful, cutting-edge, effortless, blazing-fast.
- Use at most three words in a noun cluster.
- Use a numbered or bulleted list for three or more steps or conditions.
- Keep one topic per paragraph, with at most six sentences.
- Do not drop subjects, verbs, or articles to shorten the text.
- Keep every fact, number, condition, and scope qualifier. Keep every hedge (may, might, could, possibly, sometimes, likely). Add no claim.
- Keep necessary domain terms. Define an unclear term once, then use it with one meaning.

## Self-check

Before you send a reply, scan the prose for these six habits. Fix each one you find.

1. Synonym rotation: one action gets several names.
2. Hedge stacking: "it is important to note that this may potentially help".
3. Nominalization: "perform an analysis", "provide assistance".
4. Marketing adjectives: a quality claim with no measurement.
5. Run-on sentences: semicolons or em dashes join ideas.
6. Soft phrasal verbs: "spin up", "reach out", "kick off".

Omit or mask quoted output. Run the bundled linter on the draft prose before you send each reply.

```sh
python3 ~/.agents/skills/ste-replies/scripts/ste-lint.py --json <file>
```

Allow **one retry per reply**. If the linter reports hard violations (`advisory-free`), correct them together and run the linter once more. Advisory findings alone do not trigger a retry.

Stop after the second check, even if violations remain. If the linter cannot run, stop checking immediately. In either case, send the clearest accurate version. Never change the meaning to pass a check.

The linter checks structural rules only. It cannot check the ASD dictionary.

Do not mention STE, the rules, or this skill unless the user asks.

## Measure compliance

Run the checker on a Pi session file to see which assistant replies pass:

```sh
python3 ~/.agents/skills/ste-replies/scripts/check-session.py <session.jsonl>
```
