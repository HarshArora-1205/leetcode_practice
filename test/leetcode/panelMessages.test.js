"use strict";
/** Messages from the problem panel, handled by the bundle. */
const assert = require("assert");
const { test, skipIfMissing } = require("../support/harness");
const { SOLUTION, state, startExtension, openWorkspace } = require("./support");

async function open() {
  openWorkspace({ "1.cpp": SOLUTION });
  const ext = await startExtension();
  return { ext, panel: ext.attachPanel() };
}

test("toggleFavorite stores the problem and answers with the new state", async () => {
  const { ext, panel } = await open();
  await panel.receive({ event: "toggleFavorite", titleSlug: "two-sum" });
  assert.strictEqual(ext.stored()["two-sum"].title, "Two Sum");
  await panel.receive({ event: "toggleFavorite", titleSlug: "two-sum" });
  assert.deepStrictEqual(ext.stored(), {});
  assert.deepStrictEqual(panel.posted, [{ event: "favoriteState", favorite: true }, { event: "favoriteState", favorite: false }]);
});

test("runCustomInput passes the expected output on", async () => {
  skipIfMissing("g++");
  const { panel } = await open();
  for (const [expectedOutput, ok, summary] of [["[1,2]", true, "1/1 passed"], ["[2,1]", false, "0/1 passed"]]) {
    panel.posted.length = 0;
    await panel.receive({ event: "runCustomInput", titleSlug: "two-sum", customInput: "[3,2,4]\n6", expectedOutput });
    const [result] = panel.posted.filter((m) => m.event === "customRunResult");
    assert.strictEqual(result.ok, ok);
    assert.ok(result.text.startsWith(summary), result.text);
  }
});

test("markAsSolved works as before", async () => {
  const { ext, panel } = await open();
  await panel.receive({ event: "markAsSolved", titleSlug: "two-sum" });
  assert.strictEqual(ext.internals.Fa(ext.context.globalState)["two-sum"].status, "solved");
});

test("copyAndOpenWeb opens the browser", async () => {
  const { panel } = await open();
  await panel.receive({ event: "copyAndOpenWeb", titleSlug: "two-sum" });
  assert.strictEqual(state.opened.length, 1);
  assert.match(state.clipboard, /^class Solution/);
});

test("messages for a problem that is not open are ignored", async () => {
  const { ext, panel } = await open();
  await panel.receive({ event: "toggleFavorite", titleSlug: "other" });
  assert.strictEqual(ext.stored(), undefined);
});
