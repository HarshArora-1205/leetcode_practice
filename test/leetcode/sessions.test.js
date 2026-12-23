"use strict";
/** Practice sessions through the bundle: a problem counts when its status is written. */
const assert = require("assert");
const { test } = require("../support/harness");
const { state, startExtension, openWorkspace } = require("./support");

const bar = () => state.statusItems.filter((item) => item.visible).map((item) => item.text).join(" | ");

async function startSession(minutes, target) {
  openWorkspace();
  const ext = await startExtension();
  state.inputAnswers.push(minutes, target);
  await ext.run("startSession");
  const memento = ext.context.globalState;
  return { ...ext, memento, setStatus: (slug, status) => ext.internals.Kn(memento, slug, status), statuses: () => ext.internals.Fa(memento) };
}

test("start: the two input boxes suggest the configured defaults; the status bar shows the session", async () => {
  openWorkspace();
  const ext = await startExtension();
  Object.assign(state.config, { "leetcodePractice.session.defaultMinutes": 45, "leetcodePractice.session.defaultTarget": 3 });
  state.inputAnswers.push("30");
  await ext.run("startSession"); // second box cancelled
  assert.strictEqual(state.lastInput.value, "3");
  assert.doesNotMatch(bar(), /0\/\d/, "cancelled: no session");
  state.inputAnswers.push("30", "2");
  await ext.run("startSession");
  assert.match(bar(), /0\/2/);
});

test("the start message says what counts here", async () => {
  await startSession("30", "2");
  const { text } = state.messages.find((m) => /session started/.test(m.text));
  assert.match(text, /mark(ed)? (as )?solved/);
  assert.doesNotMatch(text, /or pass/);
});

test("solved counts once, attempting does not count, clearing takes it back", async () => {
  const { setStatus } = await startSession("30", "2");
  setStatus("two-sum", "solved");
  assert.match(bar(), /1\/2/);
  setStatus("two-sum", "solved");
  assert.match(bar(), /1\/2/, "counted once");
  setStatus("add-two-numbers", "attempting");
  assert.match(bar(), /1\/2/);
  setStatus("two-sum", undefined);
  assert.match(bar(), /0\/2/);
});

test("the stored statuses are what they were without sessions", async () => {
  const { setStatus, statuses } = await startSession("30", "2");
  setStatus("two-sum", "solved");
  setStatus("add-two-numbers", "attempting");
  const today = new Date().toISOString().slice(0, 10);
  assert.deepStrictEqual(statuses(), { "two-sum": { status: "solved", solvedAt: today }, "add-two-numbers": { status: "attempting" } });
  setStatus("two-sum", undefined);
  assert.deepStrictEqual(statuses(), { "add-two-numbers": { status: "attempting" } });
});

test("\"Mark as solved\" in the sidebar counts too", async () => {
  const { run } = await startSession("30", "2");
  await run("markAsSolved", { item: { id: "1", title: "Two Sum", titleSlug: "two-sum", difficulty: "Easy" } });
  assert.match(bar(), /1\/2/);
});

test("a submission accepted through the extension counts, without changing the stored status", async () => {
  const { internals, statuses } = await startSession("30", "2");
  internals.__lcp().onAccepted("two-sum");
  internals.__lcp().onAccepted("two-sum");
  assert.match(bar(), /1\/2/);
  assert.deepStrictEqual(statuses(), {});
});

test("end: the session leaves the status bar and goes into the history", async () => {
  const { run, setStatus, memento } = await startSession("30", "2");
  setStatus("two-sum", "solved");
  await run("endSession");
  assert.doesNotMatch(bar(), /\/2/);
  const history = memento.get("leetcode-practice.practice.sessionHistory");
  assert.deepStrictEqual(history.map((s) => [s.target, s.solved.map((p) => p.title)]), [[2, ["Two Sum"]]]);
  setStatus("add-two-numbers", "solved");
  assert.doesNotMatch(bar(), /\/2/, "nothing counts afterwards");
});

test("a running session continues after a window reload", async () => {
  const { setStatus, context } = await startSession("30", "2");
  setStatus("two-sum", "solved");
  await startExtension({ context });
  assert.match(bar(), /1\/2/);
});

test("session.showStartButton off hides the idle button", async () => {
  const { run } = await startSession("30", "2");
  await run("endSession");
  assert.match(bar(), /Session/);
  state.config["leetcodePractice.session.showStartButton"] = false;
  state.inputAnswers.push("30", "2");
  await run("startSession");
  await run("endSession");
  assert.doesNotMatch(bar(), /Session/);
});
