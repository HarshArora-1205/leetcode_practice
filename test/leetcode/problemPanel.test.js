"use strict";
/** out/templates/challenge.ejs rendered by the bundle, and its script under the fake DOM. */
const assert = require("assert");
const { test } = require("../support/harness");
const { TWO_SUM, startExtension, openWorkspace } = require("./support");
const { openPage } = require("./page");

const EVIL = `</script><script>alert("x")</script><img src=x onerror='alert(1)'>"&'`;
const NO_EXAMPLES = { ...TWO_SUM, content: "<p>No examples here.</p>" };

async function render({ problem = TWO_SUM, status, loggedIn, favourite } = {}) {
  openWorkspace();
  const ext = await startExtension();
  if (favourite) await ext.run("addFavorite", problem);
  return ext.render(problem, status, loggedIn);
}

test("the new controls are there", async () => {
  const page = openPage(await render());
  for (const id of ["favStarBtn", "localExpected", "useExamplesBtn"]) assert.ok(page.$(`#${id}`), id);
  assert.deepStrictEqual(page.$$("#challengeLang option").map((o) => o.value), ["cpp", "java", "python", "javascript", "typescript"]);
});

test("all the old controls are still there", async () => {
  const page = openPage(await render({ loggedIn: true }));
  const ids = [
    ..."timer timerPause timerRestart focusLayoutBtn stopInterviewBtn hintChipBtn analyzeChipBtn hintAnalysisBtn".split(" "),
    ..."challengeLang altLangsLine localInput runLocalInputBtn localRunStatus localOutput customInput notes".split(" ")
  ];
  for (const id of ids) assert.ok(page.$(`#${id}`), id);
  for (const label of ["Solve", "Run", "Run on LeetCode", "Submit", "Submit on leetcode.com", "Mark as solved", "Run custom input"]) {
    assert.ok(page.$$("button").some((button) => button.textContent.trim() === label), label);
  }
  assert.match(page.$(".content").textContent, /Made-up statement/);
});

test("the old buttons still post their messages", async () => {
  const page = openPage(await render({ loggedIn: true }));
  const expected = { Run: "run", "Submit on leetcode.com": "copyAndOpenWeb", "Mark as solved": "markAsSolved", Solve: "solve", Submit: "submit" };
  for (const [label, event] of Object.entries(expected)) {
    page.$$("button").find((button) => button.textContent.trim() === label).click();
    assert.strictEqual(page.posted[page.posted.length - 1].event, event);
    assert.strictEqual(page.posted[page.posted.length - 1].titleSlug, "two-sum");
  }
});

test("the first example's output is filled in next to its input", async () => {
  const page = openPage(await render());
  assert.strictEqual(page.$("#localInput").value, "[2,7,11,15]\n9");
  assert.strictEqual(page.$("#localExpected").value, "[0,1]");
});

test("the first example's output is not filled in next to a different input", async () => {
  const page = openPage(await render({ problem: { ...TWO_SUM, sampleTestCase: "[5,5]\n10" } }));
  assert.strictEqual(page.$("#localExpected").value, "");
});

test("Use examples, then Run: the message to the extension, and its answer", async () => {
  const page = openPage(await render());
  assert.strictEqual(page.$("#useExamplesBtn").hidden, false);
  page.$("#useExamplesBtn").click();
  page.$("#runLocalInputBtn").click();
  assert.deepStrictEqual(page.postedAs("runCustomInput"), [
    { event: "runCustomInput", titleSlug: "two-sum", customInput: "[2,7,11,15]\n9\n[3,2,4]\n6", expectedOutput: "[0,1]\n[1,2]" }
  ]);
  assert.strictEqual(page.$("#runLocalInputBtn").disabled, true);
  page.$("#runLocalInputBtn").click();
  assert.strictEqual(page.postedAs("runCustomInput").length, 1, "no second run while one is going");

  page.send({ event: "customRunResult", ok: false, text: "1/2 passed <b>" });
  assert.strictEqual(page.$("#runLocalInputBtn").disabled, false);
  assert.strictEqual(page.$("#localRunStatus").textContent, "Failed");
  assert.strictEqual(page.$("#localOutput").textContent, "1/2 passed <b>");
  assert.strictEqual(page.$("#localOutput").hidden, false);
  assert.ok(page.$("#localOutput").classList.contains("err"));

  page.send({ event: "customRunResult", ok: true, text: "2/2 passed" });
  assert.strictEqual(page.$("#localRunStatus").textContent, "Done");
  assert.ok(!page.$("#localOutput").classList.contains("err"));
});

test("without examples the button stays hidden and Run sends what was typed", async () => {
  const page = openPage(await render({ problem: NO_EXAMPLES }));
  assert.strictEqual(page.$("#useExamplesBtn").hidden, true);
  page.type(page.$("#localInput"), "[1,1]\n2");
  page.$("#runLocalInputBtn").click();
  assert.deepStrictEqual(page.postedAs("runCustomInput")[0], { event: "runCustomInput", titleSlug: "two-sum", customInput: "[1,1]\n2", expectedOutput: "" });
});

test("star: initial state, click, and the answer from the extension", async () => {
  const page = openPage(await render());
  const star = page.$("#favStarBtn");
  const shown = () => [star.textContent, star.getAttribute("aria-pressed"), star.title];
  assert.deepStrictEqual(shown(), ["☆", "false", "Add to favourites"]);
  star.click();
  assert.deepStrictEqual(page.postedAs("toggleFavorite"), [{ event: "toggleFavorite", titleSlug: "two-sum" }]);
  page.send({ event: "favoriteState", favorite: true });
  assert.deepStrictEqual(shown(), ["★", "true", "Remove from favourites"]);
  page.send({ event: "favoriteState", favorite: false });
  assert.deepStrictEqual(shown(), ["☆", "false", "Add to favourites"]);
  assert.strictEqual(openPage(await render({ favourite: true })).$("#favStarBtn").textContent, "★");
});

test("hostile title, slug and examples stay text", async () => {
  const example = EVIL.replace(/=/g, ":"); // an output with "=" is not offered as an example
  const text = example.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const problem = { ...TWO_SUM, title: EVIL, titleSlug: EVIL, content: `<pre>Output: ${text}</pre>`, exampleTestCases: [example], sampleTestCase: "" };
  for (const favourite of [false, true]) {
    const page = openPage(await render({ problem, favourite }));
    assert.strictEqual(page.$$("script").length, 1);
    assert.strictEqual(page.$("img"), null);
    assert.ok(page.$("h1").textContent.startsWith(`1. ${EVIL}`));
    page.$("#useExamplesBtn").click();
    assert.deepStrictEqual([page.$("#localInput").value, page.$("#localExpected").value], [example, example]);
  }
});
