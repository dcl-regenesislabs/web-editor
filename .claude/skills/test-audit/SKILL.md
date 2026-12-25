---
name: test-audit
description: Review changed tests for independent evidence of an observable regression.
---

Read the diff and the production callers. For each changed test, identify the public
behavior it protects, a credible regression, and why an existing test would miss it.

- Flag assertions that repeat the implementation, source text or a mock's own output.
- Look for duplicate coverage, production seams used only by tests and tests that
  would fail after an equivalent refactor. Keep independent contract and security checks.
- For fixes, look for proof that fails before the fix for the intended reason and
  passes after it, or a runnable reproduction. Never claim a run you did not see.

Report concrete findings with a changed file, line, impact and a suggested fix.
When clear, name the behavior checked or explain why the change needs no test.
Leave changes to the author.
