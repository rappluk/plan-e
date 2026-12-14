# Plan E — Repository Rules

## 1. Always Read `big_picture.md` First
- At the beginning of every conversation or task in this repository, always read `big_picture.md` first to understand the project vision, domain concepts, UX/accessibility principles, and overall goals.

## 2. Reference `implementation_plan.md` & Relevant Phase Docs Before Building or Asking Questions
- Whenever building features, making code or design changes, or asking clarifying questions, read and reference `implementation_plan.md` first for the architecture, core domain rules, and phase index.
- Detailed per-phase specifications live in `docs/phases/phase-*.md`. To save tokens, read **only the phase file(s) that seem relevant** to the current task — you can always come back and read additional phase files later if something seems unclear.
- Respect already-decided choices and avoid re-asking or contradicting settled decisions unless the user explicitly wants to revisit them.

## 3. Keep `big_picture.md`, `implementation_plan.md`, and `docs/phases/` Up to Date
- Any changes that are decided or implemented during chats and agent sessions must always be reflected back into these markdown files:
  - Update `big_picture.md` whenever the product vision, domain concepts, user workflows, or high-level feature scope changes.
  - Update `implementation_plan.md` whenever technical/architectural decisions, core domain rules, conventions, or the phase index/status change.
  - Update the relevant `docs/phases/phase-*.md` file(s) (or add a new phase file linked in the index) whenever phase-specific plans or implementation details change.
- Treat these files as living sources of truth; do not leave decided or implemented changes undocumented in them.

## 4. Offer Structured, Topic-Specific Commits After Changes
- After implementing a feature, bug fix, refactor, or other code/documentation change, always offer to create git commits for the changes.
- Keep commits structured, atomic, and topic-specific according to the added or modified code (for example, separating changes by concern or workspace scope such as `shared`, `server`, `client`, or `docs`, using Conventional Commit messages like `feat(scope): ...`, `fix(scope): ...`, `docs: ...` consistent with the repository history) rather than bundling unrelated changes into a single commit.
- Present the suggested commits as a compact inline copy-command HTML widget (using the `generative_ui` skill and `<agent-embed>`) listing each proposed commit with checkboxes (selected by default), its target files, Conventional Commit message, and a one-click "Copy git commands" button that copies the chained `git add ... && git commit -m "..."` commands to the clipboard (while still allowing the user to ask the agent to run them directly).

## 5. On unclear instructions
- If imprecise instructions would require you to make extensive assumptions, you need to interview the user with multiple choice prompts.
