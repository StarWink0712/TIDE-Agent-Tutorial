import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Vitest retains Node's global storage; use jsdom's browser storage instead.
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: globalThis.jsdom.window.localStorage,
});

afterEach(cleanup);
beforeEach(() => localStorage.clear());

// jsdom does not implement the browser's modal top layer.
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute("open");
};

// Layout and resize notifications are exercised in the browser.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
