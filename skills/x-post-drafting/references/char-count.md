# X Character Counting Reference

X measures post length with a weighted model, not raw Unicode code points.

## Rules
- Most **emoji** count as **2 characters** (they occupy 2 UTF-16 code units). A single wave emoji adds **+1** to `len(text)`.
- **URLs** count as **23 characters**, regardless of the actual URL length, whether or not already wrapped in t.co.
- **Normal text** counts 1 per code point; whitespace and line breaks each count as 1.

## Python helper
```python
import re

def x_len(s):
    """Approximate X post length: URLs count as 23, emoji count as 2."""
    s = re.sub(r'https?://\S+', 'X' * 23, s)
    emoji = re.findall(r'[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]', s)
    return len(s) + len(emoji)
```

## Limits
- Default (free) account: **280 characters**.
- Verified / X Premium (blue): **up to 25,000 characters per post**.
  - Source: X Help Center, "About X Premium"; TechCrunch, "Twitter now allows subscribers to post 25,000-character long tweets" (2023-06-27).

## Example
For `"Say hi wave emoji I reply to everyone."`:
- `len(t)` = 27
- `x_len(t)` = 28 (the single emoji is counted as 2)
