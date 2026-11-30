---
name: x-post-drafting
description: Draft, rewrite, or polish X (Twitter) posts for a user's account — including single-post and thread alternatives with exact character counts, tier-aware fit checks (280 vs Premium 25,000), style-preserving rewrites that keep the author's voice and drop em dashes, ambiguity fixes, and figure selection from the author's own site. Use when the user asks to write, frame, rewrite, or improve an X post, asks whether a draft fits the character limit, wants a line repaired, or wants a figure to pair with a pinned post.
whenToUse: Load this when the task concerns the user's X/Twitter account — drafting a pinned post, rewriting an existing post to improve flow and remove repetition while keeping the author's voice, checking whether a draft fits under 280 or a Premium 25,000-character limit, resolving a single ambiguous line, or recommending a specific figure/image from the author's own site to attach to a post.
version: 1
---

# X Post Drafting & Rewriting

## Steps

**0. Identify the task.** Is the user asking to (a) write a new post, (b) rewrite an existing post, (c) check a draft's length, (d) fix one line, or (e) pick a figure? Choose the flow below.

### A. Get the source text (for rewrites)

1. Search the conversation and the workspace for the post text (e.g., `read file_path=<path>`) and quote what you find. If it is present, go to **B**.
2. If it is not present, try the account **only if it is directly reachable**: `x_search query="recent posts by @<handle>" max_results=15`.
3. If X is unreachable and the search returns only indirect, second-hand results (a web mirror answered instead of X), treat them as **unreliable — not the post itself**. Do not rewrite from them.
4. Ask the user to paste the text with a paste option:
   `ask_user_question` with a question like "How would you like to share the X post you want rewritten?" and options including "I'll paste it" (paste the full text in chat) and "Fetch my latest post".
5. Wait for real text, then proceed to **B**. **Never invent or fabricate a post to rewrite.**

> Source precedence: conversation/workspace → account fetch (only if directly reachable) → ask the user to paste.

### B. Style-preserving rewrite of a real post

1. Keep the author's register, persona, and tone. Do not shift to a generic marketing voice.
2. Condense repeated doubles and redundancy into a single clear phrase (e.g., "the world is changing and it is changing very fast" → "the world is changing fast"; remove a "continuously... always" double).
3. Use **no em dashes** (—). Replace with commas, periods, or colons.
4. Keep every distinct idea and the topic; tighten flow without adding new claims.
5. Optionally apply the `hemingway` skill for readability metrics (passive voice, adverbs), but keep the X mechanics in this skill.
6. End with a short bulleted list of what changed (what was removed/merged and why).

### C. New post drafting (single + thread)

1. Distill the user's stated interests into **about 3 numbered points** (or bullets), one idea each. Do not hardcode a topic — use whatever the user states (e.g., LLM/ML internals, backend/distributed storage, etc.).
2. Provide a single-post draft that fits the relevant limit.
3. Provide a two-tweet thread alternative, with each tweet within the limit.
4. Recommend which option to pin and why (e.g., the single post is tightest; the thread preserves more of the user's full wording).

### D. Character count & tier fit check

1. Compute the exact character count with a script, not by eyeballing. Use `x_len` from [references/char-count.md](references/char-count.md):
   ```python
   import re
   def x_len(s):
       emoji = re.findall(r'[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]', s)
       return len(s) + len(emoji)
   ```
   Print the total and note that emoji count as 2 chars on X.
2. Check the account tier. If the account is verified/X Premium (blue), the limit is **25,000**; otherwise **280**. Cite a live source (e.g., X Help Center, "About X Premium"; TechCrunch on the 2023 Premium long-post change).
3. If the tier allows more and the draft is under the applicable limit, say it fits **as written** and do **not** force trims down to 280.
4. Report both the computed count and the limit used.

### E. Ambiguous line rewrite

1. Rewrite the flagged line so it has **one clear reading** — remove any word that reads two ways (e.g., "deep ML" as "go deep" vs "deep learning") and fix any dangling pronoun ("it" with no antecedent).
2. Keep it **at most ~10 words**, one explicit idea, preserving the user's phrasing where possible (e.g., "in depth", "everyday systems").
3. Keep all other bullets and the CTA unchanged.
4. Recompute the full post length with **D**.

### F. Figure selection from the author's own site

1. Read the user's own site/blog first (e.g., `read_page url=<author-site-post> query="what figures or images are in this post, list their files and what each figure shows"`). Do not suggest generic stock.
2. Name **one specific existing image asset by URL** that already lives on the site (e.g., `https://caliperdynamics.com/images/self-attention-layer.svg`).
3. Explain how that figure proves **at least two** of the post's bullets, visible at a glance (e.g., the Q/K/V pipeline diagram proves "breaking down LLM architectures from first principles").
4. Keep it to one concrete asset, and note where the post could link back to it.

## Pitfalls

- **Do not fabricate a post** when no source text exists; do not rewrite from indirect web mirrors.
- **Do not force-trim to 280** before checking the account tier; Premium (verified/blue) allows up to 25,000.
- **Emoji count as 2** on X, and **URLs count as 23** — compute, do not estimate.
- **No em dashes** in rewrites.
- **Do not invent a figure**; read the author's own site and name a real asset.
- **Do not hardcode a topic**; distill whatever the user states.
- **Preserve the user's voice**; do not impose marketing register.

## Verification

- The exact character count is shown and runs under the applicable limit (280 or 25,000), with emoji handling noted.
- Rewrites keep the author's voice, merge repeated doubles, contain no em dashes, and end with a what-changed list.
- When the source was unavailable, the agent asked the user to paste it and did not rewrite from indirect results.
- A figure recommendation names a real asset by URL from the author's own site and maps it to at least two of the post's bullets.
