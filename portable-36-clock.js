(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WorkboardClock = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  // Original implementation inspired by Makoto Koizumi's KEHAI for Lemnos.
  // No third-party code, media, packages or time service.
  const markup = '<span class="kehai-face" aria-hidden="true">' +
    '<span class="kehai-hand kehai-hour"></span>' +
    '<span class="kehai-hand kehai-minute"></span>' +
    '<span class="kehai-second"></span></span><time class="kehai-time sr-only" aria-hidden="true"></time>';
  const pad = value => String(value).padStart(2, '0');
  function reading(date, reduced = false) {
    const seconds = reduced ? 0 : date.getSeconds() + date.getMilliseconds() / 1000;
    const minutes = date.getMinutes() + seconds / 60;
    return {
      hour: ((date.getHours() % 12) + minutes / 60) * 30,
      minute: minutes * 6,
      second: seconds * 6,
      label: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
      time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(Math.floor(seconds))}`
    };
  }
  function mount(host, win = window, doc = document, now = () => new Date()) {
    const desktop = win.matchMedia('(min-width: 1081px)');
    const reduce = win.matchMedia('(prefers-reduced-motion: reduce)');
    const contrast = win.matchMedia('(forced-colors: active)');
    const hour = host.querySelector('.kehai-hour');
    const minute = host.querySelector('.kehai-minute');
    const second = host.querySelector('.kehai-second');
    let enabled = false, inView = false, asleep = false, destroyed = false, timer = null;
    let lastLabel = '';
    function stop() {
      if (timer !== null) win.clearTimeout(timer);
      timer = null;
    }
    function active() { return !destroyed && !host.hidden && inView && !doc.hidden && !asleep; }
    function paint() {
      const date = now(), value = reading(date, reduce.matches);
      hour.style.transform = `rotate(${value.hour}deg)`;
      minute.style.transform = `rotate(${value.minute}deg)`;
      second.style.transform = `rotate(${value.second}deg)`;
      const time = host.querySelector('.kehai-time');
      if (time) time.dateTime = value.time;
      if (lastLabel !== value.label) {
        lastLabel = value.label;
        if (time) time.textContent = value.label;
        host.dataset.clockTime = value.label;
        host.setAttribute('aria-label', `Local time ${value.label}`);
        win.WorkboardTheme?.sync();
      }
      return date;
    }
    function tick() {
      timer = null;
      if (!active()) return;
      const date = paint();
      // Read wall time afresh, never increment a counter: sleep, clock changes,
      // timezone changes and delayed callbacks cannot accumulate clock drift.
      const delay = reduce.matches
        ? 60000 - (date.getSeconds() * 1000 + date.getMilliseconds()) : 50;
      timer = win.setTimeout(tick, delay);
    }
    function refresh() {
      stop();
      const show = enabled && desktop.matches && !contrast.matches && !destroyed;
      host.hidden = !show;
      if (doc.documentElement) doc.documentElement.dataset.clockVisible = String(show && inView);
      host.classList.toggle('is-reduced', reduce.matches);
      host.parentNode?.classList.toggle('has-clock', show);
      if (show) paint();
      if (active()) tick();
    }
    const observer = new win.IntersectionObserver(entries => {
      inView = entries.some(entry => entry.isIntersecting);
      refresh();
    });
    observer.observe(host);
    const hide = () => { asleep = true; stop(); };
    const show = () => { asleep = false; refresh(); };
    for (const media of [desktop, reduce, contrast]) media.addEventListener('change', refresh);
    doc.addEventListener('visibilitychange', refresh);
    win.addEventListener('pagehide', hide);
    win.addEventListener('pageshow', show);
    win.addEventListener('focus', refresh);
    return {
      update(header, eligible) {
        if (destroyed) return;
        if (header && host.parentNode !== header) {
          host.parentNode?.classList.toggle('has-clock', false);
          inView = false;
          observer.unobserve(host);
          header.appendChild(host);
          observer.observe(host);
        }
        enabled = Boolean(header && eligible);
        refresh();
      },
      destroy() {
        destroyed = true;
        refresh();
        observer.disconnect();
        for (const media of [desktop, reduce, contrast]) media.removeEventListener('change', refresh);
        doc.removeEventListener('visibilitychange', refresh);
        win.removeEventListener('pagehide', hide);
        win.removeEventListener('pageshow', show);
        win.removeEventListener('focus', refresh);
        host.remove();
      }
    };
  }
  let controller, failed = false;
  function sync(header, eligible) {
    if (failed || typeof window.matchMedia !== 'function' ||
        typeof window.IntersectionObserver !== 'function') return;
    let host;
    try {
      if (!controller) {
        if (!header || !eligible) return;
        host = document.createElement('button');
        host.type = 'button';
        host.className = 'kehai-clock';
        host.dataset.themeToggle = 'true';
        host.hidden = true;
        host.lang = 'en';
        host.setAttribute('data-i18n-original', '');
        host.innerHTML = markup;
        controller = mount(host);
      }
      controller.update(header, eligible);
    } catch {
      // Decorative clock failure must not interrupt task editing.
      failed = true;
      controller?.destroy();
      host?.remove();
      header?.classList.remove('has-clock');
    }
  }
  return {reading, markup, mount, sync};
});
