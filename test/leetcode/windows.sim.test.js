"use strict";
/**
 * SIMULATION, not an execution on Windows: process.platform, path, os, the
 * environment, the file system and the started processes are replaced (see
 * support/win32.js). No compiler runs; the tests check what the extension would
 * start and how it handles what Windows would answer.
 */
const assert = require("assert");
const childProcess = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ROOT, test } = require("../support/harness");
const { TWO_SUM, SOLUTION, vscode, state, openEditor, makeContext, loadBundle } = require("./support");
const helperFiles = ["manifest.json", "content.js"].map((name) => [name, fs.readFileSync(path.join(ROOT, "browser-helper", name), "utf8")]);
const context = makeContext();
const sim = require("../support/win32").install();

const TEMP = "C:\\Users\\Me\\App Data\\Temp"; // with a space, like a user name can have
const FOLDER = "C:\\Users\\Me\\My Practice\\leet code";
const EXTENSION = "C:\\Users\\Me\\.vscode\\extensions\\leetcode practice";
const URL_PLAIN = "https://leetcode.com/problems/two-sum/";
const crlf = (text) => text.replace(/\r?\n/g, "\r\n");
os.tmpdir = () => TEMP;

/** The bundle uses execFile: recorded and answered through the simulated spawn. */
childProcess.execFile = (command, args, options, callback) => {
  const child = childProcess.spawn(command, args, options);
  const output = { stdout: "", stderr: "" };
  child.stdout.on("data", (chunk) => (output.stdout += chunk));
  child.stderr.on("data", (chunk) => (output.stderr += chunk));
  child.on("error", (error) => callback(error, "", ""));
  child.on("close", (code) => callback(code ? Object.assign(new Error(`Command failed: ${command}`), { code }) : null, output.stdout, output.stderr));
  return child;
};

sim.disk.write(`${FOLDER}\\.leetcode`, JSON.stringify({ language: "cpp" }));
for (const [name, content] of helperFiles) sim.disk.write(`${EXTENSION}\\browser-helper\\${name}`, content);
vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(FOLDER), name: "ws", index: 0 }];
const { internals } = loadBundle();

/** Runs custom input; `answer` is what the compiled program would do. */
async function runSimulated(input, expected, answer, compiler = {}) {
  sim.disk.write(`${FOLDER}\\1.cpp`, crlf(SOLUTION));
  sim.spawned.length = 0;
  let source;
  sim.onSpawn = (call) => {
    if (call.command !== "g++") return answer;
    source = sim.disk.read(call.args[call.args.length - 1]);
    return typeof compiler === "function" ? compiler(call) : compiler;
  };
  const posted = [];
  const panel = { webview: { postMessage: (message) => posted.push(message) } };
  await internals.runCustomInputLocal(context, TWO_SUM, input, panel, expected);
  assert.strictEqual(posted.length, 1);
  return { result: posted[0], calls: sim.spawned.slice(), source };
}

test("[win32-sim] custom input: g++ builds main.exe in the temp folder, then main.exe runs; no shell", async () => {
  const { result, calls, source } = await runSimulated("[2,7,11,15]\n9", "[0,1]", { stdout: "[0,1]\r\n" });
  assert.strictEqual(result.ok, true, result.text);
  const dir = path.win32.dirname(calls[1].command);
  assert.strictEqual(path.win32.dirname(dir), TEMP);
  assert.match(path.win32.basename(dir), /^lcex-custom-/);
  assert.deepStrictEqual(calls.map((call) => [call.command, call.args]), [
    ["g++", ["-std=c++17", "-O2", "-o", `${dir}\\main.exe`, `${dir}\\main.cpp`]],
    [`${dir}\\main.exe`, []]
  ]);
  for (const call of calls) assert.ok(!call.options.shell, "never through a shell, so spaces in paths need no quotes");
  assert.strictEqual(calls[1].options.timeout, 5000);
  assert.strictEqual((source.match(/int main/g) || []).length, 1, "the file's own main() is replaced");
  assert.ok(!fs.existsSync(dir), "the temp folder is removed");
});

test("[win32-sim] custom input: CRLF in the boxes and in the program's output", async () => {
  const input = "[2,7,11,15]\r\n9\r\n[3,2,4]\r\n6\r\n";
  const { result } = await runSimulated(input, "[0,1]\r\n[1,2]\r\n", { stdout: "[0,1]\r\n[1,2]\r\n" });
  assert.strictEqual(result.ok, true);
  assert.match(result.text, /^2\/2 passed/);
  assert.ok(!result.text.includes("\r"));
  const missing = await runSimulated(input, "[0,1]\r\n[1,2]", { stdout: "[0,1]\r\n" });
  assert.match(missing.result.text, /^1\/2 passed[^]*output: \(no output\)/, "the end of CRLF output is not an answer");
});

test("[win32-sim] custom input: a compile error names solution.cpp instead of the temp path", async () => {
  // g++ repeats the path it was given
  const compiler = (call) => ({ code: 1, stderr: `${call.args[4]}:7:9: error: 'x' was not declared\r\n` });
  const { result, calls } = await runSimulated("[1,1]\n2", "", {}, compiler);
  assert.strictEqual(result.ok, false);
  assert.strictEqual(calls.length, 1, "nothing is run after a failed build");
  assert.match(result.text, /^Compilation failed:\nsolution\.cpp:7:9: error: 'x' was not declared/);
});

test("[win32-sim] custom input: g++ not installed is reported, not thrown", async () => {
  const error = Object.assign(new Error("spawn g++ ENOENT"), { code: "ENOENT" });
  const { result } = await runSimulated("[1,1]\n2", "", {}, { error });
  assert.strictEqual(result.ok, false);
  assert.match(result.text, /g\+\+ ENOENT/);
});

// The editor writes the drive as "c:", the setting keeps "C:".
test("[win32-sim] custom input: unsaved edits are used when defaultDirectory is an absolute path", async () => {
  const folder = "C:\\Users\\Me\\solutions";
  sim.disk.write(`${FOLDER}\\.leetcode`, JSON.stringify({ language: "cpp", defaultDirectory: folder }));
  sim.disk.write(`${folder}\\1.cpp`, SOLUTION);
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(`${folder}\\1.cpp`));
  document.getText = () => SOLUTION.replace("return {};", "return {}; /* unsaved */");
  vscode.workspace.textDocuments.push(document);
  try {
    const { source } = await runSimulated("[1,1]\n2", "", { stdout: "[0,1]\r\n" });
    assert.ok(source.includes("/* unsaved */"), "the text in the editor is compiled");
  } finally {
    vscode.workspace.textDocuments.pop();
    sim.disk.write(`${FOLDER}\\.leetcode`, JSON.stringify({ language: "cpp" }));
  }
});

async function submit(source) {
  sim.disk.write(`${FOLDER}\\1.cpp`, source);
  await openEditor(vscode.Uri.file(`${FOLDER}\\1.cpp`));
  state.opened.length = 0;
  state.messages.length = 0;
  await internals.openAndCopyForLeetCode(context, TWO_SUM);
  assert.strictEqual(state.opened.length, 1);
  return state.opened[0];
}

test("[win32-sim] open on leetcode.com: a short CRLF solution travels in a link of at most 2000 characters", async () => {
  const url = await submit(crlf(SOLUTION));
  assert.ok(url.startsWith(`${URL_PLAIN}#dsa-paste`) && url.length <= 2000, String(url.length));
  const { decodePayload } = require(path.join(ROOT, "out/practice/browserHelper.js"));
  const { code } = decodePayload(url.replace(/^.*#dsa-paste(=|%3D)/, ""));
  assert.strictEqual(code, state.clipboard);
  assert.match(code, /^class Solution \{\r\n/);
});

test("[win32-sim] open on leetcode.com: over 2000 characters the plain link opens and the clipboard has the code", async () => {
  const url = await submit(crlf(SOLUTION.replace("return {};", `return {}; ${"// filler\n".repeat(200)}`)));
  assert.strictEqual(url, URL_PLAIN);
  assert.ok(state.clipboard.length > 2000);
  assert.match(state.messages[0].text, /too long/);
});

test("[win32-sim] the set-up command copies the helper under the Windows home folder", async () => {
  internals.__lcp().activate({ ...context, extensionPath: EXTENSION, subscriptions: [] }, {});
  await vscode.commands.executeCommand("leetcode-practice.setupBrowserHelper");
  const target = "C:\\Users\\Me\\.dsa-practice\\browser-helper";
  assert.strictEqual(state.clipboard, target);
  for (const [name, content] of helperFiles) assert.strictEqual(sim.disk.read(`${target}\\${name}`), content);
});
