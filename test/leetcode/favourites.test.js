"use strict";
/** Favourites: the commands, the stored data, the Favourites view and the star on problem rows. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { test, tempDir } = require("../support/harness");
const { TWO_SUM, state, startExtension, openWorkspace, openEditor } = require("./support");

const ITEM = { id: "1", title: "Two Sum", titleSlug: "two-sum", difficulty: "Easy" };
const OTHER = { id: "242", title: "Valid Anagram", titleSlug: "valid-anagram", difficulty: "Easy" };

const ANAGRAM = { ...TWO_SUM, ...OTHER };

/** Makes a solution file that names its problem only in the link at the top the active editor. */
async function openSolutionOf(slug) {
  const file = path.join(tempDir("editor"), "scratch.cpp");
  fs.writeFileSync(file, `// https://leetcode.com/problems/${slug}/\nclass Solution {};\n`);
  await openEditor(file);
}

/** A started extension with nothing open. */
async function start(options) {
  openWorkspace();
  return startExtension(options);
}
const titles = async (ext) => (await ext.favourites()).filter((row) => row.item).map((row) => row.item.title);

test("add and remove from a sidebar row; what is stored", async () => {
  const ext = await start();
  const before = Date.now();
  await ext.run("addFavorite", new ext.internals.$r(ITEM));
  const { addedAt, ...entry } = ext.stored()["two-sum"];
  assert.deepStrictEqual(Object.keys(ext.stored()), ["two-sum"]);
  assert.deepStrictEqual(entry, { id: "1", title: "Two Sum", difficulty: "Easy" });
  assert.ok(addedAt >= before && addedAt <= Date.now());
  await ext.run("removeFavorite", new ext.internals.$r(ITEM));
  assert.deepStrictEqual(ext.stored(), {});
});

test("adding twice keeps the first date; removing something that is not there is harmless", async () => {
  const ext = await start();
  await ext.run("addFavorite", { item: ITEM });
  const first = ext.stored();
  await new Promise((resolve) => setTimeout(resolve, 5));
  await ext.run("addFavorite", { item: ITEM });
  await ext.run("removeFavorite", { item: OTHER });
  assert.deepStrictEqual(ext.stored(), first);
});

test("toggle with a bare problem object", async () => {
  const ext = await start();
  await ext.run("toggleFavorite", TWO_SUM);
  assert.deepStrictEqual(await titles(ext), ["Two Sum"]);
  await ext.run("toggleFavorite", TWO_SUM);
  assert.deepStrictEqual(await titles(ext), []);
});

test("a problem known only by its slug gets a readable title", async () => {
  const ext = await start();
  await ext.run("addFavorite", { titleSlug: "longest-common-prefix" });
  assert.deepStrictEqual(await titles(ext), ["Longest Common Prefix"]);
});

test("nothing selected and nothing open: a warning, nothing stored", async () => {
  const ext = await start();
  for (const command of ["addFavorite", "removeFavorite", "toggleFavorite"]) {
    state.messages.length = 0;
    await ext.run(command);
    assert.deepStrictEqual(state.messages.map((m) => m.kind), ["warn"], command);
    assert.match(state.messages[0].text, /select a problem/);
  }
  assert.strictEqual(ext.stored(), undefined);
});

test("nothing selected: the problem of the active panel, and its star is updated", async () => {
  const ext = await start();
  const background = ext.attachPanel(ANAGRAM);
  const panel = ext.attachPanel(TWO_SUM, { active: true });
  await ext.run("toggleFavorite");
  assert.deepStrictEqual(await titles(ext), ["Two Sum"]);
  assert.deepStrictEqual(panel.posted, [{ event: "favoriteState", favorite: true }]);
  assert.deepStrictEqual(background.posted, []);
});

test("nothing selected: the active panel wins over the file in the editor", async () => {
  const ext = await start();
  await openSolutionOf("valid-anagram");
  ext.attachPanel(ANAGRAM);
  ext.attachPanel(TWO_SUM, { active: true });
  await ext.run("toggleFavorite");
  assert.deepStrictEqual(await titles(ext), ["Two Sum"]);
});

test("nothing selected, no active panel: the problem of the file in the editor", async () => {
  const ext = await start();
  ext.attachPanel(TWO_SUM);
  ext.attachPanel(ANAGRAM);
  await openSolutionOf("valid-anagram");
  await ext.run("toggleFavorite");
  assert.deepStrictEqual(await titles(ext), ["Valid Anagram"]);
});

test("nothing selected, a panel open in the background: a warning, not a guess", async () => {
  const ext = await start();
  ext.attachPanel(TWO_SUM);
  await ext.run("toggleFavorite");
  assert.deepStrictEqual(state.messages.map((m) => m.kind), ["warn"]);
  assert.strictEqual(ext.stored(), undefined);
});

test("the Favourites view: placeholder when empty, then rows in the order they were added", async () => {
  const ext = await start();
  const [hint, ...rest] = await ext.favourites();
  assert.deepStrictEqual([hint.label, hint.item, hint.contextValue, rest.length], ["No favourites yet", undefined, undefined, 0]);
  await ext.run("addFavorite", { item: OTHER });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await ext.run("addFavorite", { item: ITEM });
  ext.internals.Kn(ext.context.globalState, "two-sum", "solved");
  const rows = await ext.favourites();
  assert.deepStrictEqual(rows.map((r) => [r.label, r.description, r.contextValue]), [
    ["242. Valid Anagram", "Easy", "lcex.problemFav"],
    ["1. Two Sum", "Easy • ✓", "lcex.problemFav"]
  ]);
  assert.deepStrictEqual(rows[1].item, ITEM, "the shape the extension's own row commands expect");
});

test("the row commands work on a row of the Favourites view", async () => {
  const ext = await start();
  await ext.run("addFavorite", { item: ITEM });
  const [row] = await ext.favourites();
  await ext.run("markAsAttempting", row);
  assert.strictEqual(ext.internals.Fa(ext.context.globalState)["two-sum"].status, "attempting");
  assert.strictEqual((await ext.favourites())[0].description, "Easy • Attempting");
  await ext.run("removeFavorite", row);
  assert.deepStrictEqual(ext.stored(), {});
});

test("favourites survive a window reload", async () => {
  const ext = await start();
  await ext.run("addFavorite", { item: ITEM });
  const reloaded = await start({ context: ext.context });
  assert.deepStrictEqual(await titles(reloaded), ["Two Sum"]);
  assert.strictEqual(new reloaded.internals.$r(ITEM).contextValue, "lcex.problemFav");
});

test("damaged storage is ignored", async () => {
  const ext = await start();
  for (const damaged of ["text", 5, { "two-sum": null, "valid-anagram": "x" }]) {
    await ext.context.globalState.update("leetcode-practice.favorites", damaged);
    assert.strictEqual((await ext.favourites())[0].label, "No favourites yet");
  }
});

test("problem rows: context value and star mark; the rest of the description is unchanged", async () => {
  const ext = await start();
  const row = (status, showRate) => {
    const { contextValue, description } = new ext.internals.$r({ ...ITEM, acRate: 0.5 }, status, 0, showRate);
    return [contextValue, description];
  };
  assert.deepStrictEqual(row(), ["lcex.problem", "Easy"]);
  assert.deepStrictEqual(row("solved"), ["lcex.problem", "Easy • ✓"]);
  assert.deepStrictEqual(row("attempting"), ["lcex.problem", "Easy • Attempting"]);
  assert.deepStrictEqual(row("solved", true), ["lcex.problem", "Easy • 50.0% • ✓"]);
  await ext.run("addFavorite", { item: ITEM });
  assert.deepStrictEqual(row(), ["lcex.problemFav", "Easy • ★"]);
  assert.deepStrictEqual(row("solved"), ["lcex.problemFav", "Easy • ✓ • ★"]);
});
