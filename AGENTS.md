# Repository Instructions

## Commit Messages

All commits in this repository MUST use the Conventional Commits format:

```text
<type>[optional scope]: <description>
```

Valid examples:

```text
fix(render): add lifecycle diagnostics
refactor(webview): render SVG with Graphviz WASM
docs: update credits
chore(deps): prune unused render dependencies
```

Use a lowercase type such as `feat`, `fix`, `docs`, `style`, `refactor`,
`perf`, `test`, `build`, `ci`, `chore`, or `revert`. Use an optional scope when
it clarifies the affected area. The description must be concise, imperative,
and start with a lowercase letter unless it begins with a proper noun.

## Build and Test

When the user has not given explicit instructions, after completing modifications:

1. Do not run unit tests;
2. Package and generate a VSIX.
