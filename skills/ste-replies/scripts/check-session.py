#!/usr/bin/env python3
"""Check assistant replies in Pi session files against the ASD-STE100 structural rules.

Usage:
    check-session.py SESSION.jsonl [SESSION.jsonl ...] [--last N] [--json]

The linter is reused from ~/.agents/skills/asd-ste100/scripts/ste-lint.py.
Quoted blocks and double-quoted spans are masked because the skill exempts them.
Exit 1 when at least one reply has hard violations.
"""
import argparse
import importlib.util
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True

LINTER = Path(__file__).resolve().parents[2] / "asd-ste100" / "scripts" / "ste-lint.py"
BLOCKQUOTE = re.compile(r"^[ \t]*>.*$", re.M)
QUOTED = re.compile(r'"[^"\n]*"')


def load_linter():
    if not LINTER.exists():
        raise FileNotFoundError(LINTER)
    spec = importlib.util.spec_from_file_location("ste_lint", LINTER)
    if spec is None or spec.loader is None:
        raise ImportError(f"Cannot load linter: {LINTER}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def blank(match):
    return " " * len(match.group(0))


def mask_exempt(text):
    text = BLOCKQUOTE.sub(blank, text)
    return QUOTED.sub(blank, text)


def assistant_texts(path, last=None):
    replies = []
    for raw in Path(path).read_text(errors="replace").splitlines():
        try:
            entry = json.loads(raw)
        except ValueError:
            continue
        if entry.get("type") != "message":
            continue
        message = entry.get("message") or {}
        if message.get("role") != "assistant":
            continue
        content = message.get("content") or []
        if isinstance(content, str):
            parts = [content]
        else:
            parts = [
                block.get("text", "")
                for block in content
                if isinstance(block, dict) and block.get("type") == "text"
            ]
        text = "\n\n".join(part.strip() for part in parts if part and part.strip())
        if text:
            replies.append(text)
    return replies[-last:] if last else replies


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sessions", nargs="+")
    parser.add_argument("--last", type=int, default=0, help="check only the last N replies per file")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    try:
        ste_lint = load_linter()
    except (FileNotFoundError, ImportError) as error:
        print(f"Cannot load linter: {error}", file=sys.stderr)
        return 2

    results = []
    total = 0
    failed = 0
    for session in args.sessions:
        for index, text in enumerate(assistant_texts(session, args.last or None), 1):
            findings, words = ste_lint.lint(mask_exempt(text))
            hard = [f for f in findings if f.get("level") == "advisory-free"]
            total += 1
            if hard:
                failed += 1
            results.append({
                "session": session,
                "reply": index,
                "words": words,
                "hard": len(hard),
                "advisory": len(findings) - len(hard),
                "findings": hard,
                "preview": " ".join(text.split())[:80],
            })

    if args.json:
        print(json.dumps({
            "replies": total,
            "with_hard_violations": failed,
            "results": results,
        }, indent=2))
    else:
        for result in results:
            status = "PASS" if result["hard"] == 0 else (
                f"FAIL ({result['hard']} hard, {result['advisory']} advisory)"
            )
            print(f"{result['session']} reply {result['reply']}: {status} — {result['preview']}")
            for finding in result["findings"]:
                print(f"  line {finding['line']}: {finding['rule']}: {finding['match']!r}")
        print(f"\n{total - failed}/{total} replies pass; {failed} have hard violations.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
