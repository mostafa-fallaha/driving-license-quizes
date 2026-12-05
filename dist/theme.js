"use strict";

(() => {
  const storageKey = "darb-color-theme";
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const preference = window.matchMedia?.("(prefers-color-scheme: dark)");
  let choice;
  let toggle;

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "light" || saved === "dark") choice = saved;
  } catch {
    // Keep theme switching available when browser storage is disabled.
  }

  function applyTheme() {
    const theme = choice ?? (preference?.matches ? "dark" : "light");
    root.setAttribute("data-theme", theme);
    themeColor.content = theme === "dark" ? "#111c19" : "#f3f1e9";
    toggle?.setAttribute("aria-pressed", String(theme === "dark"));
  }

  applyTheme();
  preference?.addEventListener?.("change", applyTheme);

  document.addEventListener("DOMContentLoaded", () => {
    toggle = document.querySelector("#theme-toggle");
    applyTheme();
    toggle.addEventListener("click", () => {
      choice = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme();
      try {
        localStorage.setItem(storageKey, choice);
      } catch {
        // The selected theme still applies for the current visit.
      }
    });
  });
})();
