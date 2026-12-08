@AGENTS.md

## Claude orchestrator notes

- `AGENTS.md` above holds this repository's instructions and the shared-documentation rules; it wins over global instructions on conflict.
- At session start, read the shared checkpoint `.claude/progress.md` in the API repository's main checkout, then only the API repository's `docs/platform/` files the task needs.
- Check Codex jobs in both workspaces: run the Codex companion `status --json` once with `--cwd` set to each repository, and record job and thread IDs per workspace in the checkpoint.
- Machine-specific paths are in git-excluded `CLAUDE.local.md` when present. In a worktree it is absent; resolve paths as the API repository's `docs/platform/README.md` describes.
