"""One offline CPU check. Read six excerpts via stdin and emit a boolean only."""
from pathlib import Path
import json
import sys

import numpy as np
from tokenizers import Tokenizer

root = Path.home() / ".pi/agent/drift"
sys.path.insert(0, str(root))
import onnxruntime as ort


def normalized(x):
    return x / max(np.linalg.norm(x), 1e-8)


def detect(texts):
    tok = Tokenizer.from_file(str(root / "tokenizer.json"))
    tok.no_padding()
    tok.enable_truncation(max_length=128)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = opts.inter_op_num_threads = 1
    model = ort.InferenceSession(str(root / "mini.onnx"), opts, providers=["CPUExecutionProvider"])

    def embed(text):
        ids = np.array([tok.encode(text).ids], dtype=np.int64)
        inputs = dict(input_ids=ids, attention_mask=np.ones_like(ids), token_type_ids=np.zeros_like(ids))
        return normalized(model.run(None, inputs)[0][0].mean(axis=0))

    vectors = np.stack([embed(t) for t in texts])
    old, new = vectors[:4], vectors[4:]
    center = normalized(old.mean(axis=0))
    distance = 1 - center @ normalized(new.mean(axis=0))
    # Reward two coherent clusters and discount overlap with any previous prompt.
    pair = new[0] @ new[1]
    score = distance + 0.35 * pair + 0.5 * (old @ center).mean() - 0.4 * (old @ new.T).max()
    if pair >= 0.15 and score >= 1.26:
        return True
    # A mixed session may lack a tight baseline. Check the most recent
    # three prompts for consistent separation from both new prompts.
    recent = old[1:]
    recent_distance = 1 - normalized(recent.mean(axis=0)) @ normalized(new.mean(axis=0))
    return (pair >= 0.22 and distance >= 0.78 and recent_distance >= 0.85
            and (recent @ new.T).max() <= 0.22)


if __name__ == "__main__":
    print("1" if detect(json.load(sys.stdin)) else "0")
