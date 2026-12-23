"use strict";
/** Runs the script of the problem panel under the fake DOM, plus the DOM members only this page uses. */
const { Element, createWebview } = require("../support/dom");

class ClassList {
  constructor(element) {
    this.element = element;
  }
  get names() {
    return this.element.className.split(/\s+/).filter(Boolean);
  }
  contains(name) {
    return this.names.includes(name);
  }
  toggle(name, on) {
    const others = this.names.filter((other) => other !== name);
    this.element.className = (on ? [...others, name] : others).join(" ");
  }
}

const reflected = (name) => ({
  configurable: true,
  get() {
    return this.getAttribute(name) || "";
  },
  set(value) {
    this.setAttribute(name, value);
  }
});

Object.defineProperties(Element.prototype, {
  classList: { configurable: true, get() { return new ClassList(this); } },
  title: reflected("title"),
  type: reflected("type"),
  disabled: {
    configurable: true,
    get() {
      return this.attributes.has("disabled");
    },
    set(on) {
      if (on) this.attributes.set("disabled", "");
      else this.attributes.delete("disabled");
    }
  },
  innerHTML: {
    configurable: true,
    set(html) {
      if (html !== "") throw new Error("the fake DOM only supports clearing innerHTML");
      this.textContent = "";
    }
  }
});
Element.prototype.hasAttribute = function (name) {
  return this.attributes.has(name);
};
Element.prototype.removeAttribute = function (name) {
  this.attributes.delete(name);
};

/** Loads the page: runs its scripts and connects the inline onclick handlers. */
function openPage(html) {
  // EJS writes a double quote as &#34;, which the shared parser does not decode.
  const page = createWebview(html.replace(/&#34;/g, "&quot;"));
  page.run("var __api = acquireVsCodeApi(); acquireVsCodeApi = function () { return { postMessage: __api.postMessage, setState: function () {}, getState: function () {} }; };");
  for (const script of page.$$("script")) page.run(script.textContent);
  for (const element of page.$$("[onclick]")) element.onclick = () => page.run(element.getAttribute("onclick"));
  page.postedAs = (event) => page.posted.filter((message) => message.event === event);
  return page;
}

module.exports = { openPage };
