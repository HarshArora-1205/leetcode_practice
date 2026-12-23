"use strict";
/** "Run custom input": a real g++ compile and run through the bundle. */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const { test, skipIfMissing } = require("../support/harness");
const { TWO_SUM, SOLUTION, startExtension, openWorkspace } = require("./support");

const BOTH = "[2,7,11,15]\n9\n[3,2,4]\n6";

async function start(solution = SOLUTION, options) {
  openWorkspace(solution === null ? {} : { "1.cpp": solution }, options);
  return startExtension();
}
const withBody = (body) => SOLUTION.replace(/ {8}for[^]*?return \{\};/, `        ${body}`);

test("expected output for every case, all correct", async () => {
  skipIfMissing("g++");
  const result = await (await start()).customRun(BOTH, "[0,1]\n[1, 2]");
  assert.strictEqual(result.ok, true, result.text);
  assert.match(result.text, /^2\/2 passed\n\n✓ Case 1 - passed/);
  assert.match(result.text, /\n\nRan in \d+ ms \(compile \d+ ms\)\.$/);
});

test("one wrong case", async () => {
  skipIfMissing("g++");
  const result = await (await start()).customRun(BOTH, "[0,1]\n[0,2]");
  assert.strictEqual(result.ok, false);
  assert.match(result.text, /^1\/2 passed/);
  assert.match(result.text, /✗ Case 2 - wrong answer\n[^]*output: \[1,2\]\n {2}expected: \[0,2\]/);
});

test("without expected output the result has the old shape, also when the field is missing", async () => {
  skipIfMissing("g++");
  const ext = await start();
  for (const expected of ["", undefined]) {
    const result = await ext.customRun("[2,7,11,15]\n9", expected);
    assert.deepStrictEqual(Object.keys(result).sort(), ["event", "ok", "text"]);
    assert.strictEqual(result.ok, true);
    assert.match(result.text, /^Case 1\n {2}input: {2}\[2,7,11,15\]\n {10}9\n {2}output: \[0,1\]\n\nRan in \d+ ms \(compile \d+ ms\)\.$/);
  }
});

test("debug prints with an expected output: not checked, the raw output is shown", async () => {
  skipIfMissing("g++");
  const ext = await start(withBody('cout << "debug" << endl; return {0, 1};'));
  const result = await ext.customRun("[2,7,11,15]\n9", "[0,1]");
  assert.strictEqual(result.ok, false);
  assert.match(result.text, /^Not checked:[^]*debug\n[^]*\[0,1\]/);
});

test("wrong number of argument lines", async () => {
  const result = await (await start()).customRun("[2,7,11,15]", "[0,1]");
  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.text, "twoSum takes 2 argument(s), one per line, but the input has 1 line(s).");
});

test("empty input, a value that does not fit, no solution file, another language", async () => {
  const ext = await start();
  assert.match((await ext.customRun(" \n", "")).text, /Custom input is empty/);
  assert.match((await ext.customRun('"text"\n9', "")).text, /Case 1 uses a type .* or a value doesn't match/);
  assert.match((await (await start(null)).customRun(BOTH, "")).text, /No solution file found/);
  assert.match((await (await start(SOLUTION, { language: "java" })).customRun(BOTH, "")).text, /C\+\+ only/);
});

test("a compile error is shown with a readable file name", async () => {
  skipIfMissing("g++");
  const result = await (await start(withBody("return missing_name;"))).customRun(BOTH, "[0,1]\n[1,2]");
  assert.strictEqual(result.ok, false);
  assert.match(result.text, /^Compilation failed:\n[^]*solution\.cpp:\d+:\d+: error: [^\n]*missing_name/);
  assert.ok(!result.text.includes(os.tmpdir()), "no temp path");
});

test("a crash is reported as a runtime error, not as passed", async () => {
  skipIfMissing("g++");
  const result = await (await start(withBody("exit(3);"))).customRun(BOTH, "[0,1]\n[1,2]");
  assert.strictEqual(result.ok, false);
  assert.match(result.text, /^Runtime error \(exit code 3\)\.\n\n0\/2 passed[^]*\(no output\)/);
});

test("the solution file is not changed and no temp folder is left", async () => {
  skipIfMissing("g++");
  const folder = openWorkspace({ "1.cpp": SOLUTION });
  const ext = await startExtension();
  await ext.customRun(BOTH, "[0,1]\n[1,2]", TWO_SUM);
  assert.strictEqual(fs.readFileSync(`${folder}/1.cpp`, "utf8"), SOLUTION);
  assert.deepStrictEqual(fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith("lcex-custom-")), []);
});
