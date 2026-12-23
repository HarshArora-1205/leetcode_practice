"use strict";
/** "Submit on leetcode.com": the clipboard, the link for the browser helper, and setting the helper up. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { ROOT, test } = require("../support/harness");
const { TWO_SUM, SOLUTION, vscode, state, home, startExtension, openWorkspace, openEditor } = require("./support");

const URL_PLAIN = "https://leetcode.com/problems/two-sum/";
const PYTHON = "# https://leetcode.com/problems/two-sum/\nclass Solution:\n    def twoSum(self, nums, target):\n        return []  # é ✓\n";

/** Opens the problem and returns what reached the browser and the clipboard. */
async function submit({ files = { "1.cpp": SOLUTION }, editor, language, config = {} } = {}) {
  const folder = openWorkspace(files, { language });
  const ext = await startExtension();
  Object.assign(state.config, config);
  state.clipboard = "before";
  if (editor) await openEditor(path.join(folder, editor));
  await ext.internals.openAndCopyForLeetCode(ext.context, TWO_SUM);
  assert.strictEqual(state.opened.length, 1);
  return { url: state.opened[0], clipboard: state.clipboard, message: state.messages.map((m) => m.text).join("\n") };
}

function payloadOf(url) {
  const [base, fragment] = url.split("#");
  assert.strictEqual(base, URL_PLAIN);
  const match = /^dsa-paste(?:=|%3D)([\w-]+)$/.exec(fragment);
  assert.ok(match, `fragment: ${String(fragment).slice(0, 60)}`);
  return JSON.parse(Buffer.from(match[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
}

test("C++: only the class, on the clipboard and in the link", async () => {
  const { url, clipboard } = await submit();
  assert.ok(clipboard.startsWith("class Solution {") && clipboard.endsWith("};"), clipboard);
  assert.deepStrictEqual(payloadOf(url), { v: 1, code: clipboard, lang: "cpp" });
});

test("the active editor's file is used when there is one", async () => {
  const { url } = await submit({ files: { "mine.cpp": SOLUTION.replace("return {};", "return {7};") }, editor: "mine.cpp" });
  assert.match(payloadOf(url).code, /return \{7\};/);
});

test("another language: the whole file, with its language id", async () => {
  const { url, clipboard } = await submit({ files: { "1.py": PYTHON }, editor: "1.py" });
  assert.strictEqual(clipboard, PYTHON);
  assert.deepStrictEqual(payloadOf(url), { v: 1, code: PYTHON, lang: "python" });
  const closed = await submit({ files: { "1.py": PYTHON }, language: "python" });
  assert.deepStrictEqual(payloadOf(closed.url), { v: 1, code: PYTHON, lang: "python" }, "also when the file is not open");
});

const ANAGRAM = "// https://leetcode.com/problems/valid-anagram/\nclass Solution { /* anagram */ };\n";
const withoutLink = (source) => source.replace(/^.*problems.*\n/, "");

test("the active file belongs to another problem: this problem's own file is sent", async () => {
  const { url, clipboard } = await submit({ files: { "1.cpp": SOLUTION, "242.cpp": ANAGRAM }, editor: "242.cpp" });
  assert.match(clipboard, /twoSum/);
  assert.deepStrictEqual(payloadOf(url), { v: 1, code: clipboard, lang: "cpp" });
});

test("the active file belongs to another problem and this one has no file: plain link, clipboard left alone", async () => {
  const { url, clipboard } = await submit({ files: { "242.cpp": ANAGRAM }, editor: "242.cpp" });
  assert.deepStrictEqual([url, clipboard], [URL_PLAIN, "before"]);
});

test("a similar slug is another problem", async () => {
  const { url, clipboard } = await submit({ files: { "x.cpp": SOLUTION.replace("two-sum/", "two-sum-ii-input-array-is-sorted/") }, editor: "x.cpp" });
  assert.deepStrictEqual([url, clipboard], [URL_PLAIN, "before"]);
});

test("an active file without a link counts by its name: problem id or slug", async () => {
  // Java files are named after their class.
  for (const name of ["1.cpp", "two-sum.cpp", "LCexMain1.java"]) {
    // The saved copy differs from the editor, so the editor's text must be the one sent.
    const folder = openWorkspace({ [name]: withoutLink(SOLUTION) });
    const ext = await startExtension();
    await openEditor(path.join(folder, name));
    vscode.window.activeTextEditor.document.getText = () => withoutLink(SOLUTION).replace("return {};", "return {7};");
    await ext.internals.openAndCopyForLeetCode(ext.context, TWO_SUM);
    assert.match(payloadOf(state.opened[0]).code, /return \{7\};/, name);
  }
});

test("an active file that says nothing about its problem: copied, but not put in the link", async () => {
  const { url, clipboard, message } = await submit({ files: { "scratch.cpp": withoutLink(SOLUTION) }, editor: "scratch.cpp" });
  assert.strictEqual(url, URL_PLAIN);
  assert.match(clipboard, /^class Solution/);
  assert.match(message, /not clearly this problem's solution/);
});

test("setting off: the plain link, code on the clipboard", async () => {
  const { url, clipboard } = await submit({ config: { "leetcodePractice.autoPasteInBrowser": false } });
  assert.strictEqual(url, URL_PLAIN);
  assert.match(clipboard, /^class Solution/);
});

test("no solution file: the plain link, the clipboard is left alone", async () => {
  const { url, clipboard } = await submit({ files: {} });
  assert.strictEqual(url, URL_PLAIN);
  assert.strictEqual(clipboard, "before");
});

test("code too long for a link: the plain link, all of it on the clipboard, and a message", async () => {
  const long = PYTHON + "# filler\n".repeat(15000);
  const { url, clipboard, message } = await submit({ files: { "1.py": long }, editor: "1.py" });
  assert.strictEqual(url, URL_PLAIN);
  assert.strictEqual(clipboard, long);
  assert.match(message, /too long/);
});

test("the set-up command copies the helper to ~/.dsa-practice/browser-helper", async () => {
  openWorkspace();
  const ext = await startExtension();
  await ext.run("setupBrowserHelper");
  const target = path.join(home, ".dsa-practice", "browser-helper");
  assert.strictEqual(state.clipboard, target);
  for (const name of fs.readdirSync(path.join(ROOT, "browser-helper"))) {
    assert.ok(fs.readFileSync(path.join(target, name)).equals(fs.readFileSync(path.join(ROOT, "browser-helper", name))), name);
  }
});
