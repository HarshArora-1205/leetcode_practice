"use strict";
/** A copy of the extension without out/practice must behave as it did before the add-ons. */
const assert = require("assert");
const { test } = require("../support/harness");
const { PREFIX, FAVORITES_VIEW, TWO_SUM, SOLUTION, state, loggedErrors, startExtension, openWorkspace, copyWithout } = require("./support");
const { openPage } = require("./page");

const ITEM = { id: "1", title: "Two Sum", titleSlug: "two-sum", difficulty: "Easy" };
let ext;

test("it activates; the old commands are there, the add-ons are not", async () => {
  openWorkspace({ "1.cpp": SOLUTION });
  ext = await startExtension({ root: copyWithout("practice", "browser-helper") });
  assert.strictEqual(ext.internals.__lcp(), null);
  assert.ok(state.commands.has(`${PREFIX}.markAsSolved`));
  assert.ok(!state.commands.has(`${PREFIX}.addFavorite`));
  assert.strictEqual(ext.view(FAVORITES_VIEW), undefined);
});

test("problem rows", () => {
  const row = new ext.internals.$r(ITEM, "solved");
  assert.deepStrictEqual([row.label, row.description, row.contextValue], ["1. Two Sum", "Easy • ✓", undefined]);
});

test("status writes", () => {
  ext.internals.Kn(ext.context.globalState, "two-sum", "solved");
  assert.strictEqual(ext.internals.Fa(ext.context.globalState)["two-sum"].status, "solved");
});

test("the panel renders without the star, and its script runs", async () => {
  const page = openPage(await ext.render(TWO_SUM));
  assert.strictEqual(page.$("#favStarBtn"), null);
  assert.strictEqual(page.$("#useExamplesBtn").hidden, true);
  page.$("#runLocalInputBtn").click();
  assert.strictEqual(page.postedAs("runCustomInput").length, 1);
});

test("the star message from a panel does nothing", async () => {
  const panel = ext.attachPanel();
  await panel.receive({ event: "toggleFavorite", titleSlug: "two-sum" });
  assert.deepStrictEqual(panel.posted, []);
});

test("open on leetcode.com: clipboard, plain link and the old message", async () => {
  state.messages.length = 0;
  await ext.internals.openAndCopyForLeetCode(ext.context, TWO_SUM);
  assert.deepStrictEqual(state.opened, ["https://leetcode.com/problems/two-sum/"]);
  assert.match(state.clipboard, /^class Solution/);
  assert.match(state.messages[0].text, /^Copied clean solution for "two-sum"/);
});

test("the missing module is logged exactly once", () => {
  const lines = loggedErrors.filter((line) => line.includes("[leetcode-practice]"));
  assert.strictEqual(lines.length, 1, lines.join("\n"));
  assert.match(lines[0], /practice add-ons could not be loaded/);
});
