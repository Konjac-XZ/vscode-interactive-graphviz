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

## VS Code Webview Lifecycle

This extension must keep Graphviz preview panels working after VS Code's
**Move into New Window** command. That command recreates the webview in another
VS Code window; it is not just a hidden/revealed panel, so
`retainContextWhenHidden` alone is not enough.

When changing preview, renderer, or webview lifecycle code, preserve all of
these pieces together:

- `package.json` must keep the `onWebviewPanel:graphvizPreview` activation
  event for restored preview panels.
- `src/extension.ts` must keep registering a `WebviewPanelSerializer` for the
  `graphvizPreview` view type.
- `content/index.html` must keep using `vscode.setState`/`vscode.getState` to
  persist at least the DOT `content`, `uri`, `title`, `search`, selected engine,
  and render options from `renderDot` messages.
- `InteractiveWebviewGenerator.restorePreviewPanel` must rebuild the restored
  panel from that serialized state, or reopen the document from the serialized
  URI as a fallback.
- Webview reloads must preserve/queue the latest DOT source until the recreated
  page posts `onPageLoaded`; do not clear `waitingForRendering`/`lastDotSource`
  during `updateContent` or similar reload paths without immediately replacing
  it.

Before accepting changes in this area, manually verify this exact use case:
open a DOT preview, run **Move into New Window** on the preview tab, and confirm
the moved preview renders the graph instead of becoming blank.
