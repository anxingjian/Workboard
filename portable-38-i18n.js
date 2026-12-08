/* Offline view translations only. Source data and personal records stay original. */
(function (root) {
  'use strict';
  const catalog = root.WorkboardEnglish || {};
  const strings = catalog.strings || {};
  const chineseCatalog = root.WorkboardChinese || {};
  const chineseStrings = chineseCatalog.strings || {};
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const escapeRE = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const phrases = Object.keys(strings).filter(s => s.length > 1).sort((a, b) => b.length - a.length);
  const expression = phrases.length ? new RegExp(phrases.map(escapeRE).join('|'), 'g') : null;
  const nodes = new WeakMap(), attributes = new WeakMap();
  let language = root.WorkboardConfig?.language || 'en', storageKey = '', document, observer;
  function english(text) {
    if (own(strings, text)) return strings[text];
    const trimmed = text.trim();
    if (own(strings, trimmed)) return text.replace(trimmed, () => strings[trimmed]);
    let result = text;
    for (const [pattern, replacement] of catalog.patterns || [])
      result = result.replace(new RegExp(pattern, 'g'), replacement);
    result = expression ? result.replace(expression, match => strings[match]) : result;
    // Newly collected, untranslated prose stays original, never half-translated.
    return /[\u3400-\u9fff]/.test(result) ? text : result;
  }
  function chinese(text) {
    if (own(chineseStrings, text)) return chineseStrings[text];
    const trimmed = text.trim();
    if (own(chineseStrings, trimmed)) return text.replace(trimmed, () => chineseStrings[trimmed]);
    // Only whole-string UI templates; never translate fragments of unknown prose.
    for (const [pattern, replacement] of chineseCatalog.patterns || []) {
      const expression = new RegExp(pattern);
      if (expression.test(text)) return text.replace(expression, replacement);
    }
    return text;
  }
  const t = text => (language === 'en' ? english : chinese)(String(text ?? ''));
  function translateValue(current, record) {
    const original = record && current === record.output ? record.original : current;
    return {original, output: t(original)};
  }
  function apply(scope = document?.body) {
    if (!scope || !document) return;
    observer?.disconnect();
    function walk(node, protectedText = false) {
      if (node.nodeType === 3) {
        if (protectedText) return;
        const record = translateValue(node.nodeValue, nodes.get(node));
        const override = `data-i18n-${language}`;
        // An override belongs to the source present on first observation, not to
        // later content reused in the same node.
        const previous = nodes.get(node);
        record.overrideSource = previous?.overrideSource ?? record.original;
        if (record.original === record.overrideSource && node.parentElement?.hasAttribute(override))
          record.output = node.parentElement.getAttribute(override);
        nodes.set(node, record);
        if (node.nodeValue !== record.output) node.nodeValue = record.output;
        return;
      }
      if (node.nodeType !== 1) return;
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG'].includes(node.tagName)) return;
      if (node.hasAttribute('data-i18n-preserve')) return;
      // "original" marks provenance, not a language exemption. Keep the stored
      // record untouched, but translate its reading projection like other copy.
      const skip = protectedText || node.hasAttribute('data-locale') ||
        ['TEXTAREA', 'INPUT'].includes(node.tagName) ||
        node.hasAttribute('contenteditable');
      const saved = attributes.get(node) || {};
      for (const name of ['aria-label', 'title', 'placeholder', 'alt']) {
        if (!node.hasAttribute(name) || protectedText) continue;
        const record = translateValue(node.getAttribute(name), saved[name]);
        record.overrideSource = saved[name]?.overrideSource ?? record.original;
        const override = `data-i18n-${language}-${name}`;
        if (record.original === record.overrideSource && node.hasAttribute(override))
          record.output = node.getAttribute(override);
        saved[name] = record;
        if (node.getAttribute(name) !== record.output) node.setAttribute(name, record.output);
      }
      attributes.set(node, saved);
      for (const child of node.childNodes) walk(child, skip);
    }
    walk(scope);
    document.documentElement.lang = language;
    document.querySelectorAll('[data-locale]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.locale === language));
    });
    observer?.observe(document.body, {
      childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ['aria-label', 'title', 'placeholder', 'alt']
    });
  }
  function setLanguage(next) {
    if (!['zh-CN', 'en'].includes(next)) return;
    language = next;
    try { root.localStorage.setItem(storageKey, language); } catch { /* Session-only preference. */ }
    // No rerender: focused inputs, unsaved values, open disclosures and scroll survive.
    apply();
  }
  function init(doc, boardId) {
    document = doc;
    storageKey = `workboard:${boardId}:language`;
    try { const saved = root.localStorage.getItem(storageKey); if (['en', 'zh-CN'].includes(saved)) language = saved; } catch {}
    if (root.MutationObserver) observer = new root.MutationObserver(() => apply());
    // Registered after the app handlers; supports deterministic non-browser tests too.
    for (const event of ['click', 'change', 'input']) document.addEventListener(event, e => {
      const button = e.target.closest?.('[data-locale]');
      if (event === 'click' && button) setLanguage(button.dataset.locale);
      else apply();
    });
    apply();
  }
  const api = {init, apply, setLanguage, t, english, chinese, get language() { return language; }};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardI18n = api;
})(globalThis);
