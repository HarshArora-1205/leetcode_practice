"use strict";
/** package.json against what the extension registers and reads, the packaging script, and the hooks in the bundle. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { ROOT, manifest, test } = require("../support/harness");
const { PREFIX, FAVORITES_VIEW, state, network, loggedErrors, startExtension, openWorkspace } = require("./support");

const { commands, menus, keybindings, views, configuration } = manifest.contributes;
const contributed = new Set(commands.map((c) => c.command));
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), "utf8");
const ADD_ONS = ["addFavorite", "removeFavorite", "toggleFavorite", "startSession", "endSession", "sessionMenu", "setupBrowserHelper"];

test("activation: every contributed command has a handler; nothing of the add-ons is logged as failed", async () => {
  openWorkspace();
  await startExtension();
  assert.deepStrictEqual([...contributed].filter((id) => !state.commands.has(id)), []);
  assert.deepStrictEqual(loggedErrors.filter((line) => line.includes("[leetcode-practice]")), []);
});

test("activation: nothing is requested from leetcode.com", () => {
  assert.deepStrictEqual(network.filter((target) => /leetcode\.(com|cn)/.test(target)), []);
});

test("the add-on commands are registered and contributed; there is no second problem timer", () => {
  for (const name of ADD_ONS) {
    assert.ok(state.commands.has(`${PREFIX}.${name}`), `${name} is registered`);
    assert.ok(contributed.has(`${PREFIX}.${name}`), `${name} is contributed`);
  }
  for (const name of ["timerMenu", "toggleTimer", "resetTimer"]) assert.ok(!state.commands.has(`${PREFIX}.${name}`), name);
});

test("the practice modules register no command that is not contributed", () => {
  // The bundle's own commands appear in it as literals; what is left comes from the practice modules.
  const source = read("out", "extension.js");
  const fromAddOns = [...state.commands.keys()].filter((id) => !source.includes(`"${id}"`));
  assert.deepStrictEqual(fromAddOns.sort(), ADD_ONS.map((name) => `${PREFIX}.${name}`).sort());
});

test("menus and keybindings only use contributed commands", () => {
  for (const [menu, items] of Object.entries(menus)) {
    for (const item of items) if (item.command) assert.ok(contributed.has(item.command), `${menu}: ${item.command}`);
  }
  for (const binding of keybindings || []) assert.ok(contributed.has(binding.command), binding.command);
});

test("the inline star is tied to the two row context values", () => {
  const stars = menus["view/item/context"].filter((item) => /Favorite$/.test(item.command));
  assert.deepStrictEqual(stars, [
    { command: `${PREFIX}.addFavorite`, when: "viewItem == lcex.problem", group: "inline" },
    { command: `${PREFIX}.removeFavorite`, when: "viewItem == lcex.problemFav", group: "inline" }
  ]);
});

test("the Favourites view is declared and created, and has the usual row actions", () => {
  assert.ok(views[`${PREFIX}-container`].some((view) => view.id === FAVORITES_VIEW));
  assert.strictEqual(state.treeViews.filter((view) => view.id === FAVORITES_VIEW).length, 1);
  for (const name of ["markAsSolved", "markAsAttempting", "clearProblemStatus", "openInBrowser"]) {
    const { when } = menus["view/item/context"].find((item) => item.command === `${PREFIX}.${name}`);
    assert.ok(when.includes(`view == ${FAVORITES_VIEW}`), name);
  }
});

test("the add-on settings: declared ones are read, read ones are declared", () => {
  const isAddOn = (key) => key === "autoPasteInBrowser" || key.startsWith("session.");
  const declared = Object.keys(configuration.properties).map((key) => key.replace(/^leetcodePractice\./, "")).filter(isAddOn);
  const code = fs.readdirSync(path.join(ROOT, "out", "practice")).map((name) => read("out", "practice", name)).join("\n");
  const used = [...code.matchAll(/\.(?:get|config)\(\s*"([\w.]+)"/g)].map((match) => match[1]).filter(isAddOn);
  assert.deepStrictEqual([...new Set(used)].sort(), declared.sort());
  assert.strictEqual(declared.length, 4);
});

test("scripts/build-vsix.ps1 packages out and browser-helper", () => {
  const list = /foreach \(\$item in @\(([^)]*)\)\)/.exec(read("scripts", "build-vsix.ps1"))[1];
  const items = [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  for (const name of ["package.json", "out", "browser-helper"]) assert.ok(items.includes(name), name);
});

test("the activation hook passes everything the add-ons ask for", () => {
  const source = read("out", "extension.js");
  const start = source.indexOf('__lcpSafe("activate"');
  const hook = source.slice(start, start + 2000);
  for (const key of ["openItem", "refresh", "getStatus", "resolveActive", "panelFor", "activeProblem"]) assert.ok(hook.includes(`${key}:`) || hook.includes(`${key}(`), key);
});

const HOOKS = [
  "function __lcp(){",
  '__lcpSafe("favoriteMark"',
  '__lcpSafe("problemContext"',
  '__lcpSafe("onStatus"',
  '__lcpSafe("activate"',
  '__lcpSafe("toggleFavoriteFromPanel"',
  '__lcpSafe("checkCustomRun"',
  "await lcpMod.openOnLeetCode(", // the bare name also appears in the check just before the call
  '__lcpSafe("templateData"',
  '__lcpSafe("editorOwnsProblem"',
  '__lcpSafe("onAccepted"'
];
for (const hook of HOOKS) {
  test(`the bundle has this hook exactly once: ${hook}`, () => {
    assert.strictEqual(read("out", "extension.js").split(hook).length - 1, 1, "was the bundle rebuilt without the add-on hooks?");
  });
}
