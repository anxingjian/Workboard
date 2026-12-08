/* Offline appearance preference only; never part of project state/history. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WorkboardTheme = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const valid = value => value === 'light' || value === 'dark';
  const toggleMarkup = '<button class="theme-toggle" type="button" data-theme-toggle="true" ' +
    'lang="en" data-i18n-original aria-label="Switch color mode">' +
    '<svg class="theme-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M20.5 14.2A8.8 8.8 0 0 1 9.8 3.5 8.8 8.8 0 1 0 20.5 14.2Z"/></svg>' +
    '<svg class="theme-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path stroke-linecap="round" d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg></button>';

  function create(win, doc, boardId) {
    const element = doc.documentElement;
    const key = `workboard:${boardId}:color-mode`;
    const system = win.matchMedia?.('(prefers-color-scheme: dark)');
    const reduce = win.matchMedia?.('(prefers-reduced-motion: reduce)');
    // An exported HTML carries a fallback, but a choice saved on this device wins.
    let preference = valid(element.dataset.colorPreference) ? element.dataset.colorPreference : null;
    let observedStorage = null;
    try {
      observedStorage = win.localStorage.getItem(key);
      if (valid(observedStorage)) preference = observedStorage;
    } catch { /* Reading can be denied for file URLs; a session still works. */ }
    let mode, animationTimer;
    function sync() {
      for (const button of doc.querySelectorAll('[data-theme-toggle]')) {
        const action = `Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`;
        const time = button.dataset.clockTime ? ` · Local time ${button.dataset.clockTime}` : '';
        button.setAttribute('aria-label', action + time);
        button.title = action + time;
      }
    }
    function apply(animate = false) {
      const next = preference || (system?.matches ? 'dark' : 'light');
      win.clearTimeout(animationTimer);
      delete element.dataset.themeAnimating;
      if (animate && mode && mode !== next && !reduce?.matches) {
        element.dataset.themeAnimating = 'true';
        animationTimer = win.setTimeout(() => { delete element.dataset.themeAnimating; }, 300);
      }
      mode = next;
      element.dataset.colorMode = mode;
      element.dataset.colorPreference = preference || 'system';
      sync();
    }
    function toggle() {
      preference = mode === 'dark' ? 'light' : 'dark';
      try {
        win.localStorage.setItem(key, preference);
        observedStorage = preference;
      } catch { /* Session-only. */ }
      apply(true);
    }
    const click = event => {
      const button = event.target.closest?.('[data-theme-toggle]');
      if (button && !button.disabled) toggle();
    };
    const systemChanged = () => { if (!preference) apply(true); };
    const storageChanged = event => {
      if (event.key !== key && event.key !== null) return;
      if (event.storageArea && event.storageArea !== win.localStorage) return;
      observedStorage = event.newValue;
      preference = valid(event.newValue) ? event.newValue : null;
      apply(true);
    };
    const pageshow = () => {
      try {
        const saved = win.localStorage.getItem(key);
        if (saved !== observedStorage) {
          preference = valid(saved) ? saved : null;
          observedStorage = saved;
        }
      } catch { /* Preserve this session's choice. */ }
      apply();
    };
    system?.addEventListener?.('change', systemChanged);
    win.addEventListener?.('storage', storageChanged);
    win.addEventListener?.('pageshow', pageshow);
    doc.addEventListener('click', click);
    apply(); // Runs in the head, before the first paint and before app startup.
    return {
      sync, toggle, get mode() { return mode; }, get preference() { return preference; },
      prepareExport(clone) {
        delete clone.dataset.themeAnimating;
        delete clone.dataset.clockVisible;
        clone.dataset.colorPreference = preference || 'system';
      },
      destroy() {
        win.clearTimeout(animationTimer);
        delete element.dataset.themeAnimating;
        system?.removeEventListener?.('change', systemChanged);
        win.removeEventListener?.('storage', storageChanged);
        win.removeEventListener?.('pageshow', pageshow);
        doc.removeEventListener('click', click);
      }
    };
  }
  let controller;
  return {
    create, toggleMarkup,
    init(doc, boardId) {
      if (!controller) controller = create(window, doc, boardId);
      return controller;
    },
    sync() { controller?.sync(); },
    toggle() { controller?.toggle(); },
    prepareExport(clone) { controller?.prepareExport(clone); }
  };
});
