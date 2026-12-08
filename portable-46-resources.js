/* Presentation only: never trim source evidence, mutate data or advance dates.
 * Stable source annotations are bundled locally; historical views use only
 * sources present in that snapshot. Unknown device scope is never guessed.
 */
(function (root) {
  'use strict';
  const catalog = typeof module !== 'undefined' && module.exports
    ? require('./resource-catalog.json') : root.WorkboardResourceCatalog;
  const appIcons = typeof module !== 'undefined' && module.exports
    ? require('../assets/icons/apps.json') : root.WorkboardAppIcons;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  function urlFor(source) {
    try {
      const url = new URL(source.url);
      return url.protocol === 'https:' && !url.username && !url.password ? url : null;
    } catch { return null; }
  }
  const isFigma = url => /^(www\.)?figma\.com$/.test(url.hostname) &&
    /^\/(design|file|proto)\//.test(url.pathname);
  const isTeams = url => url.hostname === 'teams.microsoft.com';
  const isComment = source => /comment|评论|#\d/i.test(
    [source.id, source.label, source.locator].join(' ')) ||
    Boolean(urlFor(source)?.searchParams.has('comment-id'));
  const isRecording = source => /录屏|录像|转录|recording|transcript/i.test(
    [source.kind, source.displayKind].join(' '));
  function metadata(source) {
    return source.resource || catalog.sources[source.id] || {};
  }
  function appFor(source) {
    const url = urlFor(source);
    if (!url) return /^file:/i.test(source?.url || '') ? 'document' : '';
    const host = url.hostname;
    // The destination wins over labels: a Figma notification is still Outlook,
    // and a Teams post mentioning a Loop table is still a Teams link.
    if (/^(www\.)?figma\.com$/.test(host)) return 'figma';
    if (['teams.microsoft.com', 'teams.cloud.microsoft'].includes(host)) return 'teams';
    if (['outlook.office.com', 'outlook.office365.com', 'outlook.live.com',
      'outlook.cloud.microsoft'].includes(host)) return 'outlook';
    if (['loop.cloud.microsoft', 'loop.microsoft.com'].includes(host)) return 'loop';
    if (/(^|\.)sharepoint\.com$/.test(host)) {
      if (/^\/:fl:\//i.test(url.pathname) ||
          /(?:^|[\s/])loop(?:$|[\s/])/i.test(
            [metadata(source).kind, source.displayKind, source.kind].join(' '))) return 'loop';
      if (/^\/:w:\//i.test(url.pathname) || /\.docx?$/i.test(url.pathname)) return 'word';
      if (/^\/:x:\//i.test(url.pathname) || /\.xlsx?$/i.test(url.pathname)) return 'excel';
      if (/^\/:p:\//i.test(url.pathname) || /\.pptx?$/i.test(url.pathname)) return 'powerpoint';
      if (/^\/:o:\//i.test(url.pathname)) return 'onenote';
      return 'sharepoint';
    }
    return /\.(pdf|md|txt)$/i.test(url.pathname) ? 'document' : 'link';
  }
  let iconSequence = 0;
  function appIcon(source) {
    const app = appFor(source);
    if (!app) return '';
    let svg = appIcons[app];
    if (!svg) return '';
    // Gradient IDs must be unique when the same app occurs several times.
    const prefix = `source-app-${++iconSequence}-`;
    svg = svg.replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}${id}"`)
      .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${prefix}${id})`);
    return svg.replace('<svg ', `<svg class="source-app-icon" data-source-app="${app}" aria-hidden="true" focusable="false" `);
  }
  function resourceKind(source) {
    const url = urlFor(source), meta = metadata(source);
    if (!url || meta.current === false || isRecording(source) || isComment(source)) return null;
    if (isFigma(url)) return !meta.kind || meta.kind === 'figma' ? 'figma' : null;
    // A Teams discussion containing a Loop table is not a direct current Loop entry.
    if (isTeams(url) || /outlook\./.test(url.hostname)) return null;
    const kind = meta.kind || [source.displayKind, source.kind].join(' ');
    if (/\bspec\b/i.test(kind)) return 'spec';
    if (/\bloop\b/i.test(kind)) return 'loop';
    return null;
  }
  function identity(source) {
    const url = urlFor(source);
    if (!url) return '';
    if (isFigma(url)) {
      // Preserve distinct frames/devices; ignore only link/view tracking.
      const file = url.pathname.split('/')[2];
      const branch = url.pathname.match(/\/branch\/([^/]+)/)?.[1] || '';
      return `figma:${file}:${branch}:${(url.searchParams.get('node-id') || '').replace(/-/g, ':')}`;
    }
    for (const name of ['e', 'web', 'utm_source', 'utm_medium', 'utm_campaign'])
      url.searchParams.delete(name);
    url.searchParams.sort();
    return url.href;
  }
  const time = source => Date.parse(source.date) || 0;
  function decodeLink(value) {
    // Decode saved routing metadata only; never resolve links over the network.
    if (!value || value.length > 32768) return '';
    try {
      return decodeURIComponent(Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')),
        c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
    } catch { return ''; }
  }
  function loopIdentity(url) {
    try {
      if (['loop.cloud.microsoft', 'loop.microsoft.com'].includes(url.hostname)) {
        const route = url.pathname.match(/^\/p\/([^/]+)\/?$/);
        const target = route && JSON.parse(decodeLink(route[1])).p?.u;
        if (!target) return '';
        url = urlFor({url: target});
      }
      if (!url || !/(^|\.)sharepoint\.com$/.test(url.hostname)) return '';
      const nav = new URLSearchParams(decodeLink(url.searchParams.get('nav')));
      // Drive + item identify the document. UI host/context flags do not.
      if (nav.get('d') && nav.get('f'))
        return JSON.stringify(['loop', url.hostname, nav.get('d'), nav.get('f')]);
    } catch { /* Malformed/unknown wrappers retain their full URL identity. */ }
    return '';
  }
  function figmaSurface(source) {
    const text = `${metadata(source).surface || ''} ${source.label || ''}`;
    const desktop = /\bdesktop\b|桌面端/i.test(text), mobile = /\bmobile\b|移动端/i.test(text);
    return desktop !== mobile ? (desktop ? 'Desktop' : 'Mobile') : 'Feature';
  }
  function displayPageName(value) {
    // Display-only cleanup of page status/owner annotations. Keep meaningful
    // in-title dashes (e.g. "Create — Desktop") and all original source evidence.
    const name = value.trim();
    const clean = name
      .replace(/^[\s\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0E\uFE0F\u200D•·▪▫●○◦‣∙↪↳→]+/u, '')
      .replace(/^(?:WIP|work(?:ing)?\s+(?:in\s+)?progress|in\s+progress|(?:design\s+)?done|in\s+review|ready\s+for\s+review|shipped|not\s+started)\s*[-–—]\s*/i, '')
      .replace(/^[\s\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0E\uFE0F\u200D•·▪▫●○◦‣∙↪↳→]+/u, '')
      .replace(/\s+[@＠]\s*\p{L}[\p{L}\p{M}\p{N}\s._'’\-]*(?:[@＠]\s*\p{L}[\p{L}\p{M}\p{N}\s._'’\-]*)*$/u, '')
      .trim();
    return clean || name;
  }
  function figmaPageName(source) {
    // Saved names are bound to an exact file/branch/node, never just a source ID.
    const name = metadata(source).pageName ||
      catalog.figmaPages?.nodes?.[identity(source)]?.pageName;
    if (typeof name === 'string' && name.trim()) return displayPageName(name);
    // For an unread/new page, retain the source's real label rather than guessing
    // a page name from its file slug or restoring the generic "Feature" label.
    return typeof source.label === 'string' && source.label.trim() &&
      !/^feature$/i.test(source.label.trim()) ? displayPageName(source.label) : 'Figma';
  }
  function figmaEntries(source, url) {
    const saved = catalog.figmaPages?.nodes?.[identity(source)] || {};
    if (saved.available === false) return [];
    const file = url.pathname.split('/')[2];
    const branch = url.pathname.match(/\/branch\/([^/]+)/)?.[1] || '';
    const base = `https://www.figma.com/design/${file}${branch ? `/branch/${branch}` : ''}`;
    if (url.pathname.startsWith('/proto/')) {
      // A playable prototype is not interchangeable with its design canvas.
      // Keep its starting point and playback options; remove only link tracking.
      for (const name of ['t', 'utm_source', 'utm_medium', 'utm_campaign']) url.searchParams.delete(name);
      for (const name of ['node-id', 'page-id', 'starting-point-node-id']) {
        if (url.searchParams.has(name))
          url.searchParams.set(name, url.searchParams.get(name).replace(/-/g, ':'));
      }
      url.hostname = 'www.figma.com';
      url.searchParams.sort();
      const options = url.searchParams.toString();
      return [{href:url.href, key:`prototype:${file}:${branch}:${options}`,
        label:figmaPageName(source), surface:figmaSurface(source)}];
    }
    // Known parent pages collapse repeated frame citations. Only explicitly
    // verified configuration entry points stay separate within the same page.
    // Unknown nodes remain exact links; never merge by title or platform alone.
    const targets = saved.configurations || [{
      nodeId:saved.pageId || url.searchParams.get('node-id') || '',
      label:''
    }];
    return targets.map(target => {
      const node = target.nodeId.replace(/:/g, '-');
      const href = base + (node ? `?node-id=${encodeURIComponent(node)}` : '');
      return {href, key:href, label:figmaPageName(source) + (target.label ? ` · ${target.label}` : ''),
        surface:target.label === 'Desktop' || target.label === 'Mobile' ? target.label : figmaSurface(source)};
    });
  }
  function entryPoints(sources) {
    const groups = new Map();
    for (const source of [...sources].sort((a,b) => time(b) - time(a))) {
      const url = urlFor(source);
      if (!url) continue;
      const kind = resourceKind(source) || 'link';
      // Do not turn excluded Figma evidence back into generic resource links.
      if (isFigma(url) && kind !== 'figma') continue;
      let entries;
      if (kind === 'figma') {
        entries = figmaEntries(source, url);
      } else {
        entries = [{href:url.href, key:(kind === 'loop' && loopIdentity(url)) || identity(source), surface:''}];
      }
      for (const entry of entries)
        if (!groups.has(entry.key)) groups.set(entry.key, {source, kind, ...entry});
    }
    return [...groups.values()];
  }
  function curatedFigmaSources(project, data) {
    const entries = catalog.projectFigmaEntries?.[project?.id];
    if (!Array.isArray(entries) || !entries.length) return null;
    const attached = new Set(project.sources || []);
    const sources = entries.map(entry => data.sources.find(source =>
      source.id === entry.sourceId && attached.has(source.id) &&
      identity(source) === entry.identity && resourceKind(source) === 'figma'));
    // Apply this project's explicit entry selection only when every anchor is
    // present and still targets the saved destination. Old snapshots and changed
    // links retain their own materials, never today's missing/future entries.
    return sources.every(Boolean) ? sources : null;
  }
  function resources(project, data) {
    const sources = new Map(data.sources.map(s => [s.id, s]));
    const curated = curatedFigmaSources(project, data);
    const figmaIds = curated && new Set(curated.map(s => s.id));
    const candidates = (project.sources || []).map(id => sources.get(id)).filter(Boolean)
      .filter(s => resourceKind(s) &&
        (!figmaIds || appFor(s) !== 'figma' || figmaIds.has(s.id)))
      .sort((a,b) => time(b) - time(a));
    const slots = new Set(), selected = [];
    for (const source of candidates) {
      const kind = resourceKind(source), meta = metadata(source);
      // Bug bash, priorities and tracking documents may share a presentation
      // slot. Only document identity can deduplicate Loop entry points.
      const slot = kind === 'spec' && meta.slot ? `${kind}:${meta.surface || ''}:${meta.slot}` : null;
      if (slot && slots.has(slot)) continue;
      if (slot) slots.add(slot);
      selected.push(source);
    }
    const order = {figma:0, spec:1, loop:2};
    return entryPoints(selected).sort((a,b) => order[a.kind] - order[b.kind] ||
      a.surface.localeCompare(b.surface, 'en'));
  }
  function progressSources(project, data) {
    const evidence = project.presentation?.progressEvidence || catalog.progress[project.id];
    // Do not silently carry today's citations onto an older or newly changed summary.
    if (!evidence || evidence.summary !== project.summary) return [];
    const attached = new Set(project.sources || []), seen = new Set();
    return (evidence.sourceIds || []).map(id => data.sources.find(s => s.id === id))
      .filter(source => {
        if (!source || !attached.has(source.id) || !urlFor(source) ||
            isRecording(source) || resourceKind(source)) return false;
        const key = identity(source);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }
  function render(project, data) {
    const items = resources(project, data);
    if (!items.length) return '<p class="help">暂无已确认的资料入口。</p>';
    return renderEntries(items);
  }
  function renderEntries(items, {memory = false} = {}) {
    return items.map(({source, kind, href, label:entryLabel}) => {
      const label = kind === 'figma' ? entryLabel || figmaPageName(source)
        : kind === 'link' ? source.label : `${kind === 'spec' ? 'Spec' : 'Loop'} · ${source.label}`;
      // Keep the known Loop-week uncertainty without displaying collection logs.
      const note = kind === 'loop' && /Week Sept/.test([source.locator, source.description].join(' '))
        ? '<small>表头周次待确认</small>' : '';
      const tag = memory ? 'p' : 'div', className = memory ? 'memory-source' : 'source resource-link';
      return `<${tag} class="${className}" data-source-id="${esc(source.id)}" data-resource-kind="${kind}">
        <a href="${esc(href)}" target="_blank" rel="noopener noreferrer"${kind === 'figma' ? ' data-i18n-original' : ''}>${appIcon(source)}${esc(label)}</a>${memory ? '' : note}</${tag}>`;
    }).join('');
  }
  function renderProgress(project, data) {
    const sources = progressSources(project, data);
    if (!sources.length) return '';
    return `<p class="help project-progress-sources">讨论原文：${sources.map(source =>
      `<a data-source-id="${esc(source.id)}" href="${esc(urlFor(source).href)}" target="_blank" rel="noopener noreferrer">${appIcon(source)}${esc(source.label)}</a>`
    ).join(' · ')}</p>`;
  }
  function validate(data) {
    for (const source of data.sources) {
      if (source.resource && (!['figma', 'spec', 'loop'].includes(source.resource.kind) ||
          ['surface', 'slot', 'pageName'].some(k => source.resource[k] !== undefined &&
            (typeof source.resource[k] !== 'string' || !source.resource[k].trim())) ||
          (source.resource.current !== undefined && typeof source.resource.current !== 'boolean')))
        throw new Error('Resource presentation needs a kind and valid surface/slot/pageName');
    }
    for (const project of data.projects) {
      const evidence = project.presentation?.progressEvidence;
      if (evidence && (evidence.summary !== project.summary || !Array.isArray(evidence.sourceIds) ||
          evidence.sourceIds.some(id => !project.sources.includes(id) || !data.sources.some(s => s.id === id))))
        throw new Error('Progress citations must match the current summary and project sources');
    }
    return data;
  }
  const api = {resources, curatedFigmaSources, entryPoints, renderEntries, progressSources, resourceKind, identity, appFor, appIcon, render, renderProgress, validate};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardResources = api;
})(globalThis);
