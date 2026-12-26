# Review

What a reviewer of this repository checks, human or agent. Read with [AGENTS.md](AGENTS.md)
(where a change goes, the loop) and [ARCHITECTURE.md](ARCHITECTURE.md) (the four layers and the
contract). The steps to run the editor are in the [verify skill](.claude/skills/verify/SKILL.md).

Tag each finding `P0` (wrong, unsafe or unproven: blocks), `P1` (a real bug, a broken contract or
missing evidence: blocks), `P2` (worth noting) or `Pre-existing` (not this diff). Anchor it to a
file and line and say what to do instead. No style nits. A review that finds nothing says so in
one line. A review is of one commit: say which.

## Shared checks

Fetch the base and check out the PR branch. On a clean checkout with dependencies
installed, run `npm run review`. It scans for secrets, checks new JS/TS lines since
the merge base with `origin/main`, and runs the full validation suite. For another
base add `-- --base origin/branch-name`. GitHub runs the same checks on the proposed
merge against its first parent. Empty tests, self-comparisons, identical branches
and redundant rethrows appear as advisory line annotations. Secrets and failed
validation block the check.

Authors and reviewers also apply [test-audit](.claude/skills/test-audit/SKILL.md)
and [code-simplifier](.claude/skills/code-simplifier/SKILL.md). Check what could
regress and which code could be simpler without losing behavior. Resolve blocking
findings before opening the PR. To record the review, run the checks once with
both notes. For example, for a change to undo history, an author might run

```sh
npm run review -- --test-audit "Undo restores both transforms after a group move" \
  --code-simplifier "The move and resize paths already share one undo record"
```

Open this repository as the agent project. In Codex, review and trust the project
hook in `/hooks`. In Claude Code, accept project trust and check `/hooks`. The
`PreToolUse` hooks check direct `gh pr create` and GitHub MCP `create_pull_request`
calls against the current branch. They require both notes and a passing run for
the current commit and local base revision. A rerun replaces the previous result.
The notes stay in the worktree's Git directory. They record the author's judgment.
CI independently runs the mechanical checks without calling a model.

Manual PRs, shell wrappers and sessions opened outside the repository can skip
the local hook. Keep the GitHub `validate` check required for merge. An approved
GitHub review request to `regenesis-claw` includes code review, visual review and a
[paid Codex comparison](docs/ASSISTANT-BENCHMARK.md#pr-comparison). Each explicit
re-request starts a fresh trial. Run the [local benchmark](docs/ASSISTANT-BENCHMARK.md#on-demand-comparison)
live only when requested.

## Every pull request

- The body says what was run and what was not. A claim with no observed evidence (command
  output, a screenshot, a log line) is unproven.
- `npm run validate` passed on the head commit. A change to runtime behaviour was checked
  in the running editor (the verify skill) or says why it could not.
- A bug fix ships a reproduction or a test that fails before and passes after.
- Anything a person sees has a before and an after screenshot of the same screen, taken from the
  running editor on a hardware GPU, not described from the code. A screenshot from a software
  renderer or of a different screen is not evidence.
- New tests are few and test behaviour, not implementation. A flaky test is fixed or removed,
  never retried.
- Every commit on `main...HEAD` belongs to this change.
- No secrets, machine paths or private repository names in tracked files.

## The layers

- **The engine is stock upstream.** No forks, patches or vendored engine code: a capability the
  editor needs is built scene-side or proposed upstream.
- **`packages/contract` is the source of truth** for the message bus and the `EditorShell` interface. A change
  to a message has both ends changed in the same pull request and the contract's types updated.
- **A change lives in the package that owns it** (the table in AGENTS.md). Editor logic in the
  explorer, or explorer logic here, is a finding.
- State that two processes share is synchronised through the documented path, not a new side
  channel.

## The web editor and the service (`packages/web`, `packages/service`)

- Read [docs/WEB-EDITOR.md](docs/WEB-EDITOR.md) for how a change reaches players; a change to the
  host contract names the explorer commit it was checked against.
- The assistant authenticates with an OAuth session, never an API key.
- A scene's code and assets are untrusted input: check what a hostile scene can make the editor
  or the service do, and what crosses the fetch bridge.
- The trust boundaries and release checks in [SECURITY.md](SECURITY.md) still hold.

## Security pass

Separately from correctness: injection (shell, path, HTML), anything user- or scene-controlled
reaching a file path, a URL fetch or `innerHTML`; authentication and authorisation on service
routes; tokens or sessions written to disk or logs; new dependencies and install scripts; changes
to workflows, release or publishing steps.
