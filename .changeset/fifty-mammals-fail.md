---
"strip-wc-comments": patch
---

Replaced hand-rolled comment scanner with acorn tokenizer. Fixes false positives where `//` inside regex literals, multi-line template literals, and block comments was incorrectly treated as an inline comment.
