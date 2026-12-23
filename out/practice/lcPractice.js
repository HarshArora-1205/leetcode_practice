"use strict";
/**
 * Practice add-ons for the LeetCode extension. The main bundle (out/extension.js)
 * is minified, so everything new lives here and the bundle only calls in:
 *
 *   activate(context, hooks)                  from the bundle's activate()
 *   onStatus(titleSlug, status)               whenever a problem's status is stored
 *   problemContext(item) / favoriteMark(item) for problem rows in the sidebar
 *   templateData(context, problem)            extra values for the problem panel template
 *   toggleFavoriteFromPanel(...)              the panel's star button
 *   openOnLeetCode(context, {...})            "Submit on leetcode.com"
 *   checkCustomRun(cases, outputs, expected)  expected-output check for local custom input
 *
 * Features: practice sessions (N problems in M minutes, pace colour in the
 * status bar), favourites (star + a Favourites view), default-browser
 * auto-paste through the DSA Paste Helper, expected output for custom input.
 */
const vscode = require("vscode");
const browserHelper = require("./browserHelper");
const { createPracticeTracker } = require("./practiceTracker");

const SECTION = "leetcodePractice";
const PREFIX = "leetcode-practice";
const LABEL = "LeetCode";
const FAVORITES_KEY = "leetcode-practice.favorites";
const FAVORITES_VIEW = "leetcode-practice.favoritesView";
const CONTEXT_PROBLEM = "lcex.problem";
const CONTEXT_FAVORITE = "lcex.problemFav";

/** @type {{context: vscode.ExtensionContext, hooks: object, tracker: object, favorites: FavoritesProvider} | null} */
let state = null;

// ---------------------------------------------------------------------------
// Favourites
// ---------------------------------------------------------------------------
function readFavorites(memento) {
  const raw = memento.get(FAVORITES_KEY);
  if (!raw || typeof raw !== "object") return {};
  const out = {};
  for (const [slug, value] of Object.entries(raw)) {
    if (value && typeof value === "object" && slug) out[slug] = value;
  }
  return out;
}

function isFavorite(titleSlug) {
  if (!state || !titleSlug) return false;
  return Object.prototype.hasOwnProperty.call(readFavorites(state.context.globalState), titleSlug);
}

function favoritesList() {
  if (!state) return [];
  return Object.entries(readFavorites(state.context.globalState))
    .map(([titleSlug, v]) => ({
      id: v.id ? String(v.id) : "",
      titleSlug,
      title: v.title ? String(v.title) : titleFromSlug(titleSlug),
      difficulty: v.difficulty ? String(v.difficulty) : "Unknown",
      addedAt: Number(v.addedAt) || 0
    }))
    .sort((a, b) => a.addedAt - b.addedAt);
}

async function setFavorite(item, on) {
  if (!state || !item || !item.titleSlug) return false;
  const all = readFavorites(state.context.globalState);
  if (on) {
    const previous = all[item.titleSlug] || {};
    all[item.titleSlug] = {
      id: item.id ? String(item.id) : previous.id || "",
      title: item.title || previous.title || titleFromSlug(item.titleSlug),
      difficulty: item.difficulty && item.difficulty !== "Unknown" ? item.difficulty : previous.difficulty || item.difficulty || "Unknown",
      addedAt: previous.addedAt || Date.now()
    };
  } else {
    delete all[item.titleSlug];
  }
  await state.context.globalState.update(FAVORITES_KEY, all);
  refreshViews();
  return Boolean(on);
}

function refreshViews() {
  if (!state) return;
  state.favorites.refresh();
  try {
    if (typeof state.hooks.refresh === "function") state.hooks.refresh();
  } catch (err) {
    console.error("[leetcode-practice] could not refresh the problem lists", err);
  }
}

function titleFromSlug(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

class FavoriteTreeItem extends vscode.TreeItem {
  constructor(item, status) {
    super(item.id ? `${item.id}. ${item.title}` : item.title, vscode.TreeItemCollapsibleState.None);
    // Same shape the extension's own rows have, so its commands (mark solved, open in browser...) work on these.
    this.item = { id: item.id, titleSlug: item.titleSlug, title: item.title, difficulty: item.difficulty };
    this.contextValue = CONTEXT_FAVORITE;
    const statusText = status === "solved" ? " \u2022 \u2713" : status === "attempting" ? " \u2022 Attempting" : "";
    this.description = `${item.difficulty}${statusText}`;
    this.tooltip = item.titleSlug;
    this.iconPath =
      status === "solved"
        ? new vscode.ThemeIcon("check", new vscode.ThemeColor("testing.iconPassed"))
        : new vscode.ThemeIcon("star-full", new vscode.ThemeColor("charts.yellow"));
  }
}

class FavoritesProvider {
  constructor(getStatus) {
    this.getStatus = getStatus;
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.emitter.event;
  }
  refresh() {
    this.emitter.fire(undefined);
  }
  getTreeItem(element) {
    return element;
  }
  getChildren(element) {
    if (element) return [];
    const list = favoritesList();
    if (list.length === 0) {
      const hint = new vscode.TreeItem("No favourites yet", vscode.TreeItemCollapsibleState.None);
      hint.description = "click the star on a problem";
      hint.iconPath = new vscode.ThemeIcon("star-empty");
      return [hint];
    }
    return list.map((item) => {
      let status;
      try {
        status = this.getStatus ? this.getStatus(item.titleSlug) : undefined;
      } catch {
        status = undefined;
      }
      return new FavoriteTreeItem(item, status);
    });
  }
}

/** contextValue for a problem row in the extension's own lists. */
function problemContext(item) {
  return item && isFavorite(item.titleSlug) ? CONTEXT_FAVORITE : CONTEXT_PROBLEM;
}

/** Text appended to a problem row's description. */
function favoriteMark(item) {
  return item && isFavorite(item.titleSlug) ? " \u2022 \u2605" : "";
}

async function resolveCommandItem(arg) {
  if (arg && arg.item && arg.item.titleSlug) return arg.item;
  if (arg && arg.titleSlug) return arg;
  if (state && typeof state.hooks.resolveActive === "function") {
    try {
      const problem = await state.hooks.resolveActive();
      if (problem && problem.titleSlug) return problem;
    } catch {
      // fall through to the warning
    }
  }
  return null;
}

async function favoriteCommand(arg, force) {
  const item = await resolveCommandItem(arg);
  if (!item) {
    vscode.window.showWarningMessage("LeetCode: select a problem in the sidebar (or open one) to change its favourite star.");
    return;
  }
  const on = typeof force === "boolean" ? force : !isFavorite(item.titleSlug);
  await setFavorite(item, on);
  notifyPanel(item.titleSlug);
}

function notifyPanel(titleSlug) {
  if (!state || typeof state.hooks.panelFor !== "function") return;
  try {
    const panel = state.hooks.panelFor(titleSlug);
    if (panel) void panel.webview.postMessage({ event: "favoriteState", favorite: isFavorite(titleSlug) });
  } catch {
    // the panel may be gone
  }
}

async function toggleFavoriteFromPanel(context, problem, panel) {
  if (!state || !problem || !problem.titleSlug) return;
  const on = await setFavorite(
    { id: problem.id, titleSlug: problem.titleSlug, title: problem.title, difficulty: problem.difficulty },
    !isFavorite(problem.titleSlug)
  );
  if (panel) void panel.webview.postMessage({ event: "favoriteState", favorite: on });
}

// ---------------------------------------------------------------------------
// Sessions (the extension already has its own per-problem timer)
// ---------------------------------------------------------------------------
/** Called by the bundle each time a problem's status is written (undefined = cleared). */
function onStatus(titleSlug, status) {
  if (!state || !titleSlug) return;
  try {
    if (status === "solved") {
      const favorite = readFavorites(state.context.globalState)[titleSlug];
      state.tracker.markSolved(titleSlug, (favorite && favorite.title) || titleFromSlug(titleSlug));
    } else {
      state.tracker.markUnsolved(titleSlug);
    }
    state.favorites.refresh();
  } catch (err) {
    console.error("[leetcode-practice] session update failed", err);
  }
}

// ---------------------------------------------------------------------------
// Problem panel
// ---------------------------------------------------------------------------
function decodeEntities(text) {
  return String(text)
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/** The "Output:" value of each example in a LeetCode problem statement, in order. */
function parseExampleOutputs(html) {
  const text = decodeEntities(
    String(html || "")
      .replace(/<(br|\/p|\/div|\/pre|\/li)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  );
  const outputs = [];
  const re = /Output:?[ \t]*([^\n]*)/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    const value = match[1].replace(/\s*Explanation:.*$/i, "").trim();
    if (value) outputs.push(value);
  }
  return outputs;
}

/**
 * Example inputs (one argument per line, as the custom-input box expects) with
 * their expected outputs. Empty when the statement and the example lines
 * cannot be matched up reliably.
 */
function exampleCases(problem) {
  const outputs = parseExampleOutputs(problem && problem.content);
  const raw = problem && (problem.exampleTestCases || problem.exampleTestcases);
  const lines = (Array.isArray(raw) ? raw : String(raw || "").split(/\r?\n/)).map((l) => String(l).trim()).filter((l) => l.length > 0);
  if (outputs.length === 0 || lines.length === 0 || lines.length % outputs.length !== 0) return [];
  const perCase = lines.length / outputs.length;
  return outputs.map((expected, i) => ({ input: lines.slice(i * perCase, (i + 1) * perCase).join("\n"), expected }));
}

/** JSON that is safe inside a <script> element. */
function scriptJson(value) {
  return JSON.stringify(value === undefined ? null : value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** Extra values for out/templates/challenge.ejs. */
function templateData(context, problem) {
  let examples = [];
  try {
    examples = exampleCases(problem);
  } catch {
    examples = [];
  }
  return {
    isFavorite: Boolean(problem && isFavorite(problem.titleSlug)),
    exampleCasesJson: scriptJson(examples),
    practiceAddons: Boolean(state)
  };
}

// ---------------------------------------------------------------------------
// Expected output for the local custom-input run
// ---------------------------------------------------------------------------
function canonical(text) {
  return String(text == null ? "" : text)
    .replace(/["']/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

/** Tolerant compare: spacing and quotes ignored, true/false equal 1/0, decimals within 1e-5. */
function outputsMatch(actual, expected) {
  const a = canonical(actual);
  const e = canonical(expected);
  if (a === e) return true;
  const bool = { true: "1", false: "0" };
  if (bool[e] !== undefined && a === bool[e]) return true;
  if (bool[a] !== undefined && e === bool[a]) return true;
  const tokens = (s) => s.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|[^\d-]+|-/g) || [];
  const ta = tokens(a);
  const te = tokens(e);
  if (ta.length !== te.length) return false;
  for (let i = 0; i < ta.length; i += 1) {
    if (ta[i] === te[i]) continue;
    if (!/^-?\d/.test(ta[i]) || !/^-?\d/.test(te[i])) return false;
    const x = Number(ta[i]);
    const y = Number(te[i]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (Math.abs(x - y) > 1e-5 * Math.max(1, Math.abs(y))) return false;
  }
  return true;
}

/**
 * @param {string[][]} cases     the input lines of each case
 * @param {string[]} outputs     what the program printed, one line per case
 * @param {string} expectedText  the "Expected output" box: one line per case (may be empty or shorter)
 * @returns {{text: string, ok: boolean, total: number, checked: number, passed: number}}
 */
function checkCustomRun(cases, outputs, expectedText) {
  const expected = String(expectedText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  let checked = 0;
  let passed = 0;
  const blocks = cases.map((raw, i) => {
    // stdout split on newlines ends with one empty string: that is "nothing printed", not an empty answer.
    const missing = i >= outputs.length || outputs[i] == null || (outputs[i] === "" && i === outputs.length - 1);
    const out = missing ? "(no output)" : String(outputs[i]);
    let head = `Case ${i + 1}`;
    let tail = "";
    if (i < expected.length) {
      checked += 1;
      const ok = !missing && outputsMatch(out, expected[i]);
      if (ok) passed += 1;
      head = `${ok ? "\u2713" : "\u2717"} Case ${i + 1} - ${ok ? "passed" : "wrong answer"}`;
      tail = `\n  expected: ${expected[i]}`;
    }
    return `${head}\n  input:  ${raw.join("\n          ")}\n  output: ${out}${tail}`;
  });
  let summary = "";
  if (checked > 0) {
    summary = `${passed}/${checked} passed`;
    if (checked < cases.length) summary += ` (${cases.length - checked} case(s) without an expected output)`;
    if (expected.length > cases.length) {
      summary += `\nNote: the expected output has ${expected.length} lines but there are ${cases.length} case(s); the extra lines were ignored.`;
    }
    summary += "\n\n";
  }
  return { text: summary + blocks.join("\n\n"), ok: checked === 0 || passed === checked, total: cases.length, checked, passed };
}

// ---------------------------------------------------------------------------
// Browser
// ---------------------------------------------------------------------------
/** Copies the code and opens the problem in the default browser; the browser helper pastes it when installed. */
async function openOnLeetCode(context, options) {
  return browserHelper.openOnSite(vscode, context, {
    url: options.url,
    code: typeof options.code === "string" ? options.code : null,
    language: options.language || "",
    siteName: "leetcode.com",
    configSection: SECTION,
    commandPrefix: PREFIX,
    label: LABEL
  });
}

// ---------------------------------------------------------------------------
// Activation
// ---------------------------------------------------------------------------
/**
 * @param {vscode.ExtensionContext} context
 * @param {{openItem?: (item: object) => any, refresh?: () => void, getStatus?: (slug: string) => string|undefined,
 *          resolveActive?: () => Promise<object|null>, panelFor?: (slug: string) => vscode.WebviewPanel|undefined}} hooks
 */
function activate(context, hooks) {
  if (state) return state;
  hooks = hooks || {};
  const tracker = createPracticeTracker(context, { configSection: SECTION, commandPrefix: PREFIX, label: LABEL, timer: false, priority: 40 });
  const favorites = new FavoritesProvider(hooks.getStatus);
  state = { context, hooks, tracker, favorites };
  const view = vscode.window.createTreeView(FAVORITES_VIEW, { treeDataProvider: favorites });
  view.onDidChangeSelection(async (event) => {
    const picked = event.selection[0];
    if (picked && picked.item && typeof hooks.openItem === "function") {
      await hooks.openItem(picked.item);
    }
  });
  context.subscriptions.push(
    view,
    vscode.commands.registerCommand(`${PREFIX}.addFavorite`, (arg) => favoriteCommand(arg, true)),
    vscode.commands.registerCommand(`${PREFIX}.removeFavorite`, (arg) => favoriteCommand(arg, false)),
    vscode.commands.registerCommand(`${PREFIX}.toggleFavorite`, (arg) => favoriteCommand(arg)),
    browserHelper.registerSetupCommand(vscode, context, PREFIX, LABEL),
    {
      dispose: () => {
        state = null;
      }
    }
  );
  return state;
}

module.exports = {
  activate,
  onStatus,
  problemContext,
  favoriteMark,
  isFavorite,
  favoritesList,
  setFavorite,
  templateData,
  toggleFavoriteFromPanel,
  openOnLeetCode,
  checkCustomRun,
  outputsMatch,
  parseExampleOutputs,
  exampleCases,
  scriptJson,
  FAVORITES_KEY,
  FAVORITES_VIEW
};
