"use strict";
/** out/practice/lcPractice.js: the functions that need no editor. */
const assert = require("assert");
const path = require("path");
const vm = require("vm");
require("../support/register");
const { ROOT, test, knownBug } = require("../support/harness");
const { TWO_SUM } = require("./fixtures");
const lcp = require(path.join(ROOT, "out/practice/lcPractice.js"));
const { outputsMatch, checkCustomRun, parseExampleOutputs, exampleCases, scriptJson, templateData } = lcp;

const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

function same(...pairs) {
  for (const [actual, expected] of pairs) assert.strictEqual(outputsMatch(actual, expected), true, `${actual} should equal ${expected}`);
}
function different(...pairs) {
  for (const [actual, expected] of pairs) assert.strictEqual(outputsMatch(actual, expected), false, `${actual} should differ from ${expected}`);
}

test("outputsMatch: spacing around brackets and commas, and quotes around a single string, do not matter", () => {
  same(["[0,1]", "[0, 1]"], ["[0,1]", " [ 0 , 1 ]\r"], ["abc", '"abc"'], ["abc", "abc"], ['["a","b"]', '[ "a" , "b" ]'], ["", '""']);
  different(['["a, b"]', '["a,b"]']);
});

test("outputsMatch: a lone true/false equals 1/0, in any case and in both directions", () => {
  same(["1", "true"], ["0", "false"], ["true", "1"], ["false", "0"], ["true", "true"], ["1", "True"], ["true", "TRUE"]);
  different(["1", "false"], ["0", "true"], ["2", "true"], ["true", "false"]);
});

test("outputsMatch: decimals within 1e-5", () => {
  same(["2.5", "2.50000"], ["2", "2.00000"], ["0.333333", "0.33333"], ["[1.5,2]", "[1.50000,2.00000]"], ["-0.5", "-0.50000"]);
  same(["1e-05", "0.00001"], ["1.23457e+06", "1234570"], ["1.23457e+06", "1234567.5"]);
  different(["2.5", "2.51"], ["0.3333", "0.3334"], ["1.5", "-1.5"]);
});

test("outputsMatch: whole numbers must be equal", () => {
  different(["1000000006", "1000000007"], ["100001", "100000"], ["[123456789]", "[123456780]"], ["9007199254740993", "9007199254740992"]);
});

test("outputsMatch: letter case and spaces inside a value matter", () => {
  different(["Hello", '"hello"'], ['["aB"]', '["ab"]'], ["blueskythe", '"blue sky the"'], ['["a b"]', '["ab"]']);
  same(["blue sky the", '"blue sky the"'], ['["a b","c"]', '["a b", "c"]']);
});

test("outputsMatch: strings of digits with leading zeros differ from the number", () => {
  different(["0100", '"100"'], ['["01"]', '["1"]']);
});

test("outputsMatch: decimals inside quotes are compared as text", () => different(['["0.50"]', '["0.5"]']));

test("outputsMatch: a list with an empty string is not an empty list", () => {
  different(['[""]', "[]"]);
});

test("outputsMatch: real differences", () => {
  different(
    ["[1,2]", "[12]"],
    ["[1,2]", "[2,1]"],
    ["[1,2]", "[1,2,3]"],
    ["[[1],[2]]", "[[1,2]]"],
    ["[1,2]", "1,2"],
    ["abc", "abd"],
    ["", "0"],
    ["3", "-3"],
    ["5", "abc"]
  );
});

const CASES = [["[2,7]", "9"], ["[3,2,4]", "6"]];

test("checkCustomRun: every case passes", () => {
  assert.deepStrictEqual(checkCustomRun(CASES, ["[0,1]", "[1,2]", ""], "[0,1]\r\n[1, 2]\r\n"), {
    text:
      "2/2 passed\n\n" +
      "✓ Case 1 - passed\n  input:  [2,7]\n          9\n  output: [0,1]\n  expected: [0,1]\n\n" +
      "✓ Case 2 - passed\n  input:  [3,2,4]\n          6\n  output: [1,2]\n  expected: [1, 2]",
    ok: true,
    total: 2,
    checked: 2,
    passed: 2
  });
});

test("checkCustomRun: a failing case is marked and the run is not ok", () => {
  const report = checkCustomRun(CASES, ["[0,1]", "[1,2]", ""], "[0,1]\n[0,2]");
  assert.deepStrictEqual([report.ok, report.checked, report.passed], [false, 2, 1]);
  assert.match(report.text, /^1\/2 passed\n/);
  assert.match(report.text, /✓ Case 1 - passed/);
  assert.match(report.text, /✗ Case 2 - wrong answer[^]*output: \[1,2\]\n {2}expected: \[0,2\]$/);
});

test("checkCustomRun: fewer expected lines than cases", () => {
  const report = checkCustomRun(CASES, ["[0,1]", "[9,9]", ""], "[0,1]");
  assert.deepStrictEqual([report.ok, report.total, report.checked, report.passed], [true, 2, 1, 1]);
  assert.match(report.text, /^1\/1 passed \(1 case\(s\) without an expected output\)/);
  assert.match(report.text, /\n\nCase 2\n[^]*output: \[9,9\]$/);
});

test("checkCustomRun: more expected lines than cases are ignored with a note", () => {
  const report = checkCustomRun(CASES.slice(0, 1), ["[0,1]", ""], "[0,1]\n[1,2]\n[5]");
  assert.deepStrictEqual([report.ok, report.checked, report.passed], [true, 1, 1]);
  assert.match(report.text, /Note: the expected output has 3 lines but there are 1 case\(s\)/);
});

test("checkCustomRun: without expected output it only lists the outputs", () => {
  for (const nothing of ["", "  \n\n", undefined, null]) {
    const report = checkCustomRun(CASES.slice(0, 1), ["[0,1]", ""], nothing);
    assert.deepStrictEqual(report, { text: "Case 1\n  input:  [2,7]\n          9\n  output: [0,1]", ok: true, total: 1, checked: 0, passed: 0 });
  }
});

test("checkCustomRun: a case the program printed nothing for fails", () => {
  for (const outputs of [["[0,1]", ""], ["[0,1]"]]) {
    const report = checkCustomRun(CASES, outputs, "[0,1]\n[1,2]");
    assert.deepStrictEqual([report.ok, report.passed], [false, 1]);
    assert.match(report.text, /✗ Case 2 - wrong answer[^]*output: \(no output\)/);
  }
});

test("checkCustomRun: the empty string after the last newline is not an answer", () => {
  assert.match(checkCustomRun([["1"]], [""], "").text, /output: \(no output\)$/);
  assert.strictEqual(checkCustomRun([["1"]], [""], '""').ok, false, "no output is not an empty string");
  assert.strictEqual(checkCustomRun([["1"]], ["", ""], '""').ok, true, "an empty line is");
});

test("checkCustomRun: more output lines than cases (debug prints) are shown but not checked", () => {
  const report = checkCustomRun(CASES, ["debug 1", "[0,1]", "[1,2]", ""], "[0,1]\n[1,2]");
  assert.strictEqual(report.ok, false);
  assert.ok(report.text.startsWith("Not checked:"), report.text);
  for (const line of ["debug 1", "[0,1]", "[1,2]"]) assert.ok(report.text.includes(line), line);
  assert.doesNotMatch(report.text, /passed|wrong answer/);
});

test("checkCustomRun: blank lines do not count as extra output, and without expected output nothing is refused", () => {
  assert.doesNotMatch(checkCustomRun(CASES, ["[0,1]", "[1,2]", "", ""], "[0,1]\n[1,2]").text, /Not checked/);
  const report = checkCustomRun(CASES, ["debug 1", "[0,1]", "[1,2]", ""], "");
  assert.strictEqual(report.ok, true);
  assert.doesNotMatch(report.text, /Not checked/);
});

test("parseExampleOutputs: one value per example, tags removed, entities decoded", () => {
  assert.deepStrictEqual(parseExampleOutputs(TWO_SUM.content), ["[0,1]", "[1,2]"]);
  const html =
    "<pre><b>Output:</b> &quot;a &amp;&lt;b&gt;&quot;</pre>" +
    "<div class='example-block'><p><strong>Output:</strong> <span class='example-io'>&#39;x&#39;&nbsp;&#8594;</span></p></div>" +
    "Output: [1,<em>2</em>]<br/>next line";
  assert.deepStrictEqual(parseExampleOutputs(html), ['"a &<b>"', "'x' →", "[1,2]"]);
});

test("parseExampleOutputs: an entity is decoded once only", () => {
  assert.deepStrictEqual(parseExampleOutputs("Output: &amp;lt;"), ["&lt;"]);
});

test("parseExampleOutputs: an explanation on the same line is cut off", () => {
  assert.deepStrictEqual(parseExampleOutputs("<pre>Output: 5 <b>Explanation:</b> 2 + 3</pre>"), ["5"]);
});

test("parseExampleOutputs: nothing to find", () => {
  for (const html of ["", null, undefined, "<p>No examples</p>", "<p>Output format</p>"]) assert.deepStrictEqual(parseExampleOutputs(html), []);
  assert.deepStrictEqual(parseExampleOutputs("<p>Output:</p>"), [""], "a label without a value is reported as such");
});

test("exampleCases: inputs are split evenly over the outputs", () => {
  const expected = [
    { input: "[2,7,11,15]\n9", expected: "[0,1]" },
    { input: "[3,2,4]\n6", expected: "[1,2]" }
  ];
  assert.deepStrictEqual(exampleCases(TWO_SUM), expected);
  const perCase = ["[2,7,11,15]\n9", "[3,2,4]\n6"];
  for (const exampleTestCases of [perCase, perCase.join("\n").split("\n"), perCase.join("\r\n")]) {
    assert.deepStrictEqual(exampleCases({ ...TWO_SUM, exampleTestCases }), expected, JSON.stringify(exampleTestCases));
  }
});

test("exampleCases: empty when inputs and outputs cannot be matched up", () => {
  const uneven = { ...TWO_SUM, exampleTestCases: ["[1]", "2", "[3]"] };
  for (const problem of [uneven, { ...TWO_SUM, exampleTestCases: [] }, { ...TWO_SUM, content: "" }, {}, null, undefined]) {
    assert.deepStrictEqual(exampleCases(problem), []);
  }
});

const withContent = (content, ...exampleTestCases) => exampleCases({ content, exampleTestCases });

test("exampleCases: none when an output is on the line after its label", () => {
  assert.deepStrictEqual(withContent("<pre>Output:\n[1]\n</pre><pre>Output: [2]</pre>", "1\n2"), []);
  assert.deepStrictEqual(withContent("<pre><b>Output</b>\n[null,1]\n</pre>", '["A","get"]\n[[],[]]'), []);
});

test("exampleCases: none when an output describes more than the returned value", () => {
  assert.deepStrictEqual(withContent("<pre>Output: 2, nums = [1,2,_]</pre>", "[1,1,2]"), []);
});

test('exampleCases: the word "Output" inside an explanation is not another example', () => {
  const content = "<pre>Input: nums = [2], k = 1\nOutput: [2]\nExplanation: Output has one element.</pre>";
  const cases = withContent(content, "[2]\n1");
  assert.deepStrictEqual(cases, [{ input: "[2]\n1", expected: "[2]" }]);
});

test("scriptJson: safe inside a script element and still the same value", () => {
  const value = { text: `</script><script>alert(1)</script><!-- & ${LINE_SEPARATOR}${PARAGRAPH_SEPARATOR}` };
  const json = scriptJson(value);
  for (const raw of ["<", ">", "&", LINE_SEPARATOR, PARAGRAPH_SEPARATOR]) assert.ok(!json.includes(raw), JSON.stringify(raw));
  assert.deepStrictEqual(JSON.parse(json), value);
  assert.strictEqual(vm.runInNewContext(`(${json}).text`), value.text);
  assert.strictEqual(scriptJson(undefined), "null");
});

test("templateData before activation: examples but no star", () => {
  const data = templateData({}, TWO_SUM);
  assert.deepStrictEqual({ ...data, exampleCasesJson: JSON.parse(data.exampleCasesJson).length }, { isFavorite: false, exampleCasesJson: 2, practiceAddons: false });
  assert.strictEqual(templateData({}, null).exampleCasesJson, "[]");
});
