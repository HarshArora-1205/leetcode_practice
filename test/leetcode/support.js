"use strict";
/**
 * Loads out/extension.js (a minified bundle) under the fake editor and gives the
 * tests access to a few of its internal functions.
 *
 * The names in INTERNALS are the minifier's, so a rebuilt bundle may rename them.
 * loadBundle() then fails and says which ones are gone.
 */
const fs = require("fs");
const http = require("http");
const https = require("https");
const Module = require("module");
const net = require("net");
const path = require("path");
const { Duplex } = require("stream");
const { vscode, home } = require("../support/register");
const { ROOT, manifest, tempDir } = require("../support/harness");
const { TWO_SUM, SOLUTION } = require("./fixtures");

const PREFIX = "leetcode-practice";
const FAVORITES_VIEW = `${PREFIX}.favoritesView`;
const FAVORITES_KEY = `${PREFIX}.favorites`;
const state = vscode.__state;

/** What each minified name stands for. */
const INTERNALS = {
  Kn: "writes a problem's status",
  Fa: "reads all statuses",
  $r: "problem row in the sidebar",
  Cr: "list of algorithm languages",
  tc: "renders the problem panel",
  lu: "attaches the panel's message handler",
  Re: "open problem panels by slug",
  runCustomInputLocal: "local custom-input run",
  openAndCopyForLeetCode: "\"Submit on leetcode.com\"",
  stripCppForLeetCode: "removes headers and main()",
  __lcp: "loads out/practice/lcPractice.js"
};

// ---------------------------------------------------------------------------
// No network: every attempt fails and is recorded.
// ---------------------------------------------------------------------------
const network = [];

function blocked(target) {
  network.push(String(target));
  return new Error(`network disabled in tests: ${target}`);
}

function describeTarget(options) {
  if (typeof options === "string" || options instanceof URL) return String(options);
  return (options && (options.href || options.hostname || options.host || options.path)) || "?";
}

for (const library of [http, https]) {
  library.request = library.get = (options) => {
    const request = new Duplex({ read() {}, write: (_chunk, _encoding, done) => done() });
    request.setTimeout = () => request;
    const error = blocked(describeTarget(options));
    setImmediate(() => request.destroy(error));
    return request;
  };
}
// Anything that reaches a socket some other way (tls, http2, a bundled client).
net.Socket.prototype.connect = function (...args) {
  const error = blocked(describeTarget(Array.isArray(args[0]) ? args[0][0] : args[0]));
  setImmediate(() => this.destroy(error));
  return this;
};
global.fetch = async (url) => {
  throw blocked(url && url.url ? url.url : url);
};

// ---------------------------------------------------------------------------
// Console: the bundle logs failed requests; keep that out of the test report.
// ---------------------------------------------------------------------------
const loggedErrors = [];
console.error = (...args) => loggedErrors.push(args.map((arg) => (arg && arg.stack) || String(arg)).join(" "));
console.warn = () => {};

// ---------------------------------------------------------------------------
// The parts of the VS Code API only this bundle touches
// ---------------------------------------------------------------------------

/** Stands in for API members no test looks at: callable, constructible, any property. */
function anything(name) {
  const members = new Map();
  return new Proxy(function () {}, {
    get(_, key) {
      if (key === "then" || key === Symbol.iterator) return undefined;
      if (key === Symbol.toPrimitive || key === "toString") return () => `[${name}]`;
      if (!members.has(key)) members.set(key, anything(`${name}.${String(key)}`));
      return members.get(key);
    },
    set: (_, key, value) => Boolean(members.set(key, value)),
    apply: () => anything(`${name}()`),
    construct: () => anything(`new ${name}`)
  });
}

const orAnything = (object, name) => {
  const rest = anything(name);
  return new Proxy(object, { get: (target, key) => (key in target ? target[key] : rest[key]) });
};

const disposable = () => ({ dispose() {} });

function extendFakeEditor() {
  const { createTreeView } = vscode.window;
  Object.assign(vscode.window, {
    activeColorTheme: { kind: 2 },
    visibleTextEditors: [],
    terminals: [],
    tabGroups: { all: [], onDidChangeTabs: disposable, close: async () => {} },
    createTreeView(id, options) {
      const selection = new vscode.EventEmitter();
      return Object.assign(createTreeView(id, options), {
        visible: true,
        onDidChangeSelection: selection.event,
        onDidChangeVisibility: disposable,
        onDidExpandElement: disposable,
        onDidCollapseElement: disposable,
        __select: (item) => selection.fire({ selection: [item] })
      });
    }
  });
  const { getConfiguration } = vscode.workspace;
  Object.assign(vscode.workspace, {
    getConfiguration: (section) => Object.assign(getConfiguration(section), { inspect: () => undefined, has: () => false }),
    getWorkspaceFolder: (uri) => (vscode.workspace.workspaceFolders || []).find((f) => uri.fsPath.startsWith(f.uri.fsPath)),
    asRelativePath: (target) => String((target && target.fsPath) || target),
    findFiles: async () => [],
    onDidSaveTextDocument: disposable,
    onDidOpenTextDocument: disposable,
    onDidCloseTextDocument: disposable,
    onDidChangeWorkspaceFolders: disposable,
    registerTextDocumentContentProvider: disposable
  });
  Object.assign(vscode.workspace.fs, {
    stat: async (uri) => fs.statSync(uri.fsPath),
    writeFile: async (uri, bytes) => fs.writeFileSync(uri.fsPath, bytes),
    createDirectory: async (uri) => fs.mkdirSync(uri.fsPath, { recursive: true }),
    readDirectory: async () => []
  });
  Object.assign(vscode.commands, { getCommands: async () => [...state.commands.keys()] });
  Object.assign(vscode.env, {
    machineId: "test",
    sessionId: "test",
    language: "en",
    appName: "Test",
    uriScheme: "vscode",
    uiKind: 1,
    isTelemetryEnabled: false,
    onDidChangeTelemetryEnabled: disposable,
    asExternalUri: async (uri) => uri
  });
  vscode.version = "1.90.0";
  vscode.ColorThemeKind = { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 };
  vscode.ExtensionMode = { Production: 1, Development: 2, Test: 3 };
  vscode.UIKind = { Desktop: 1, Web: 2 };
  vscode.window = orAnything(vscode.window, "window");
  vscode.workspace = orAnything(vscode.workspace, "workspace");
  vscode.extensions = orAnything({ getExtension: () => undefined, all: [] }, "extensions");
  for (const name of ["languages", "authentication", "lm", "chat", "tasks", "debug"]) vscode[name] = anything(name);
  // The bundle copies the module's own keys, so every class it extends or creates must be a real key.
  for (const name of ["Disposable", "Range", "Position", "Selection", "CodeLens", "Diagnostic", "FileDecoration", "RelativePattern", "TabInputText", "TabInputWebview", "WorkspaceEdit"]) {
    vscode[name] = class {
      constructor(...args) {
        this.args = args;
      }
      dispose() {}
    };
  }
  for (const name of ["DiagnosticSeverity", "FileType", "TextEditorRevealType", "OverviewRulerLane", "QuickPickItemKind"]) vscode[name] = anything(name);
}
extendFakeEditor();

// ---------------------------------------------------------------------------
// Loading and starting the bundle
// ---------------------------------------------------------------------------

/** A fresh copy of the bundle and of the practice modules it requires. */
function loadBundle(root = ROOT) {
  const file = path.join(root, "out", "extension.js");
  for (const loaded of Object.keys(require.cache)) {
    if (loaded.startsWith(path.join(root, "out") + path.sep)) delete require.cache[loaded];
  }
  const getters = Object.keys(INTERNALS).map((name) => `get ${name}() { return typeof ${name} === "undefined" ? undefined : ${name}; }`);
  const bundle = new Module(file, module);
  bundle.filename = file;
  bundle.paths = Module._nodeModulePaths(path.dirname(file));
  bundle._compile(`${fs.readFileSync(file, "utf8")}\n;module.exports.__test = { ${getters.join(", ")} };`, file);
  const internals = bundle.exports.__test;
  const gone = Object.keys(INTERNALS).filter((name) => internals[name] === undefined);
  if (gone.length) {
    throw new Error(
      `out/extension.js no longer has: ${gone.map((name) => `${name} (${INTERNALS[name]})`).join(", ")}. ` +
        "It was probably rebuilt: look up the new names and update INTERNALS in test/leetcode/support.js."
    );
  }
  return { exports: bundle.exports, internals };
}

function makeContext(root = ROOT, extensionPath = root) {
  const dir = tempDir("context");
  const context = vscode.makeContext(dir, extensionPath);
  context.globalState.setKeysForSync = () => {};
  return Object.assign(context, {
    extension: { id: `test.${manifest.name}`, packageJSON: manifest },
    extensionMode: vscode.ExtensionMode.Test,
    logUri: vscode.Uri.file(path.join(dir, "log")),
    asAbsolutePath: (relative) => path.join(root, relative)
  });
}

/** Opens a workspace folder with the `.leetcode` marker, which is where the language comes from. */
function openWorkspace(files = {}, { language = "cpp", folder = tempDir("work space") } = {}) {
  fs.writeFileSync(path.join(folder, ".leetcode"), JSON.stringify({ language }));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), content);
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder), name: "ws", index: 0 }];
  vscode.window.activeTextEditor = undefined;
  return folder;
}

/** Makes `file` the active editor. */
async function openEditor(file) {
  const document = await vscode.workspace.openTextDocument(file);
  vscode.window.activeTextEditor = { document, selection: {} };
}

/** A panel that records what the extension posts; `receive` acts as the page. */
function fakePanel(active = false) {
  const posted = [];
  let handler;
  return {
    posted,
    active,
    visible: active,
    receive: (message) => handler(message),
    webview: {
      postMessage: (message) => Promise.resolve(Boolean(posted.push(JSON.parse(JSON.stringify(message))))),
      onDidReceiveMessage: (listener) => {
        handler = listener;
        return { dispose() {} };
      }
    }
  };
}

/**
 * Activates the extension. Pass the `context` of an earlier start to simulate a
 * window reload on the same storage.
 */
async function startExtension({ root = ROOT, context = makeContext(root) } = {}) {
  for (const item of context.subscriptions.splice(0)) if (item && typeof item.dispose === "function") item.dispose();
  state.commands.clear();
  for (const list of ["treeViews", "statusItems", "messages", "opened", "executed", "inputAnswers"]) state[list].length = 0;
  state.config = {};
  state.messageAnswer = undefined;
  state.quickPickAnswer = undefined;
  const { exports, internals } = loadBundle(root);
  await exports.activate(context);
  return {
    context,
    internals,
    run: (name, ...args) => vscode.commands.executeCommand(`${PREFIX}.${name}`, ...args),
    view: (id) => state.treeViews.find((view) => view.id === id),
    favourites: () => state.treeViews.find((view) => view.id === FAVORITES_VIEW).options.treeDataProvider.getChildren(),
    stored: () => context.globalState.get(FAVORITES_KEY),
    render: async (problem, status, loggedIn = false) =>
      String(await internals.tc(context, problem, status, loggedIn, { asWebviewUri: (uri) => uri, cspSource: "x" })),
    /** Runs custom input and returns the one result message. */
    async customRun(input, expected, problem = TWO_SUM) {
      const panel = fakePanel();
      await internals.runCustomInputLocal(context, problem, input, panel, expected);
      const results = panel.posted.filter((message) => message.event === "customRunResult");
      if (results.length !== 1) throw new Error(`expected one result message, got ${JSON.stringify(panel.posted)}`);
      return results[0];
    },
    /** Opens a (fake) problem panel with the bundle's own message handler. */
    attachPanel(problem = TWO_SUM, { active = false } = {}) {
      const panel = fakePanel(active);
      internals.Re.set(problem.titleSlug, { problem, webviewPanel: panel });
      internals.lu(context, problem.titleSlug, {});
      return panel;
    }
  };
}

/** A copy of what the extension ships, without the given folder names. */
function copyWithout(...names) {
  const copy = tempDir("copy");
  for (const entry of ["package.json", "out", "data", "resources", "icons"]) {
    fs.cpSync(path.join(ROOT, entry), path.join(copy, entry), { recursive: true, filter: (source) => !names.includes(path.basename(source)) });
  }
  return copy;
}

module.exports = {
  PREFIX,
  FAVORITES_KEY,
  FAVORITES_VIEW,
  TWO_SUM,
  SOLUTION,
  vscode,
  state,
  home,
  network,
  loggedErrors,
  loadBundle,
  makeContext,
  openWorkspace,
  openEditor,
  startExtension,
  copyWithout
};
