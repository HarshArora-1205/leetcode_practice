# Tests

```
npm test                             # everything
node test/run-all.js panel sim       # only files whose path contains "panel" or "sim"
node test/leetcode/sessions.test.js  # one file, with every test listed
```

Plain Node 18+, no dependencies, no network, no editor or browser. `HOME` and the
temp folder point at a throw-away directory. Tests that compile C++ report SKIP
when `g++` is missing.

A test written with `knownBug(...)` is correct but the extension does not pass it
yet. It counts as a failure. When the bug is fixed, change it to `test(...)`.

| File | Covers |
| --- | --- |
| `shared/practiceTracker` | problem timer, sessions, pace colours (injected clock) |
| `shared/browserHelper` | payload, URL, helper installation, messages |
| `shared/contentScript` | `browser-helper/`: manifest, and `content.js` against fake editors |
| `shared/windows.sim` | the Windows branches of the shared modules (simulated) |
| `leetcode/lcPractice` | output comparison, custom-run report, examples from the statement |
| `leetcode/favourites` | commands, storage, Favourites view, star on problem rows |
| `leetcode/sessions` | sessions counted through the extension's status writes |
| `leetcode/customInput` | real g++ compile and run of custom input |
| `leetcode/problemPanel` | panel HTML, escaping, its script under the fake DOM |
| `leetcode/panelMessages` | messages from the panel, on the extension side |
| `leetcode/openInBrowser` | "Submit on leetcode.com", browser-helper set-up |
| `shared/pasteHelperPages` | `content.js`: what Undo restores, moving to another problem |
| `leetcode/manifest` | `package.json` against the code, packaging list, hooks in the bundle |
| `leetcode/withoutAddOns` | the extension with `out/practice` missing |
| `leetcode/windows.sim` | custom input, links and paths on Windows (simulated) |

`shared/` and `support/` contain nothing specific to this extension and are the same
files as in the sibling extensions. `shared/testCaseUi` is not here because this
extension has no `out/practice/testCaseUi.js`.

## The minified bundle

`out/extension.js` is minified. `leetcode/support.js` loads it with a few of its
internal functions exposed, by their minified names (`INTERNALS`). If the bundle is
rebuilt, loading fails with the list of names to look up again, and
`leetcode/manifest` fails if a hook into `out/practice` was lost.

## What is simulated

- **VS Code**: `support/vscode.js` is a small fake of the API; `leetcode/support.js`
  adds what only this bundle touches.
- **Webview and web pages**: `support/dom.js` is a fake DOM. Layout and real browser
  behaviour are not tested.
- **Windows**: the `windows.sim` files replace `process.platform`, `path`, `os`, the
  file system and the started processes (`support/win32.js`). They check what the
  extension would start and how it handles typical answers. Nothing is executed on
  Windows.
