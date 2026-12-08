/* Read-only source evidence. Review follow-ups never modify personal task state. */
(function (root) {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const safeURL = value => {
    try {
      const url = new URL(value);
      return ['https:', 'file:'].includes(url.protocol) ? esc(url.href) : '#';
    } catch { return '#'; }
  };
  function validate(data) {
    const meetings = data.meetings || [];
    const ids = new Set();
    const projects = new Set(data.projects.map(p => p.id));
    const sources = new Set(data.sources.map(s => s.id));
    const evidenceIds = new Set();
    for (const m of meetings) {
      if (!m.id || ids.has(m.id)) throw new Error('Duplicate or missing meeting ID');
      ids.add(m.id);
      if (!sources.has(m.sourceId) || !m.date || !m.coverage)
        throw new Error('Meeting source, date and coverage required');
      for (const item of [...m.discussion, ...m.feedback, ...m.followups]) {
        if (!item.id || evidenceIds.has(item.id)) throw new Error('Duplicate evidence ID');
        evidenceIds.add(item.id);
        if (!item.projectIds.length || item.projectIds.some(id => !projects.has(id)))
          throw new Error('Unknown evidence project');
        if (!item.at || !item.provenance || !item.text)
          throw new Error('Evidence needs a time, provenance and content');
      }
      for (const f of m.followups) {
        if (!['explicit', 'requested', 'unassigned'].includes(f.ownership) ||
            (f.ownership === 'explicit' && !f.owner) || !f.state)
          throw new Error('Follow-up attribution/status required');
        if (f.dueDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(f.dueDate))
          throw new Error('Unknown deadlines must be null');
      }
      // Curated UI summaries point to unchanged evidence, never replace it.
      if (m.presentation) {
        const evidence = [...m.discussion, ...m.feedback, ...m.followups];
        if (!Array.isArray(m.presentation.conclusions) || !Array.isArray(m.presentation.feedback))
          throw new Error('Review presentation needs conclusions and feedback lists');
        for (const item of [...m.presentation.conclusions, ...m.presentation.feedback]) {
          if (!item.text?.trim() || !item.projectIds?.length || !item.evidenceIds?.length ||
              item.projectIds.some(id => !projects.has(id)) ||
              item.evidenceIds.some(id => {
                const source = evidence.find(e => e.id === id);
                return !source || item.projectIds.some(p => !source.projectIds.includes(p));
              }))
            throw new Error('Review presentation must reference scoped meeting evidence');
        }
      }
    }
    for (const p of data.projects) {
      for (const id of p.reviewIds || []) {
        const m = meetings.find(m => m.id === id);
        if (!m || ![...m.discussion, ...m.feedback, ...m.followups]
          .some(item => item.projectIds.includes(p.id)))
          throw new Error('Project review must have scoped evidence');
      }
      if (p.presentation?.progress !== undefined) {
        const entries = p.presentation.progress, ids = new Set(), used = new Set();
        if (!Array.isArray(entries)) throw new Error('Progress must be a list');
        for (const entry of entries) {
          const reviewIds = entry.reviewIds || [], sourceIds = entry.sourceIds || [];
          if (!entry.id || ids.has(entry.id) || !entry.title?.trim() ||
              !Array.isArray(reviewIds) || !Array.isArray(sourceIds) ||
              !(reviewIds.length || sourceIds.length) || reviewIds.some(id =>
                !(p.reviewIds || []).includes(id) || used.has(id)))
            throw new Error('Progress needs unique, project-scoped review references');
          if (new Set(sourceIds).size !== sourceIds.length || sourceIds.some(id =>
            !(p.sources || []).includes(id) || !sources.has(id)))
            throw new Error('Progress sources must be unique and project-scoped');
          if (entry.summary !== undefined && !entry.summary?.trim())
            throw new Error('Progress summary must not be empty');
          if (sourceIds.length) {
            const evidence = sourceIds.map(id => data.sources.find(s => s.id === id));
            if (!entry.summary?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date || '') ||
                evidence.some(s => !s.date || safeURL(s.url) === '#' ||
                  !(s.excerpt || s.quote)?.trim()) ||
                entry.date !== [...evidence.map(s => s.date),
                  ...reviewIds.map(id => meetings.find(m => m.id === id).date)].sort().at(-1))
              throw new Error('Progress needs a dated summary and readable source evidence');
          } else if (entry.date !== undefined) {
            throw new Error('Progress date overrides require dated source evidence');
          }
          ids.add(entry.id);
          for (const id of reviewIds) {
            if (used.has(id)) throw new Error('Progress must not repeat review evidence');
            used.add(id);
          }
        }
        const excluded = p.presentation.progressExcludedReviewIds || [];
        if (!Array.isArray(excluded) || new Set(excluded).size !== excluded.length ||
            excluded.some(id => !(p.reviewIds || []).includes(id) || used.has(id)))
          throw new Error('Progress exclusions must be separate, scoped review references');
      }
    }
    return data;
  }
  // Presentation only: keep wording, attribution and punctuation intact. Split
  // clear clause boundaries, not commas, decimals or ambiguous English periods.
  function progressPoints(value) {
    const text = String(value ?? '').trim(), points = [], stack = [];
    const pairs = {'(':')', '[':']', '{':'}', '（':'）', '【':'】', '“':'”', '「':'」', '『':'』'};
    const urls = [...text.matchAll(/(?:https?:\/\/|www\.)[^\s<>“”「」『』。；]+/g)];
    let start = 0, urlIndex = 0;
    const flush = end => {
      const point = text.slice(start, end).trim();
      if (point) points.push(point);
      start = end;
    };
    for (let i = 0; i < text.length; i++) {
      if (urls[urlIndex]?.index === i) {
        i += urls[urlIndex++][0].length - 1;
        continue;
      }
      const char = text[i];
      if (stack.at(-1) === char) stack.pop();
      else if (pairs[char]) stack.push(pairs[char]);
      else if (char === '"') stack.push('"');
      else if (!stack.length && /[。；;\n]/.test(char)) flush(i + 1);
    }
    flush(text.length);
    return points;
  }
  function renderProgress(project) {
    const summary = String(project.summary ?? '').trim();
    if (!summary) return '';
    // Translate the complete saved string before formatting. Splitting first
    // would lose existing exact-match translations. Locale-only lists also
    // avoid rerendering controls or personal input on a language switch.
    const english = project.personal ? summary : root.WorkboardI18n?.english(summary) || summary;
    const chinese = project.personal ? summary : root.WorkboardI18n?.chinese(summary) || summary;
    const list = (text, locale = '') => `<ul${locale ? ` data-progress-language="${locale}" lang="${locale}" data-i18n-preserve` : project.personal ? ' data-i18n-preserve' : ''} data-i18n-original>${progressPoints(text).map(point => `<li>${esc(point)}</li>`).join('')}</ul>`;
    return `<div class="project-progress"><h3 data-i18n-original>Current focus</h3>${
      english === chinese ? list(summary) : list(chinese, 'zh-CN') + list(english, 'en')
    }</div>`;
  }
  // Progress is a reading projection, not an evidence browser. Keep source
  // records intact, but never render chat excerpts, cleanup requests or local
  // audit notes as product highlights. Two direct citations are enough here.
  function renderCitations(data, sourceIds) {
    const seen = new Set(), links = [];
    for (const id of sourceIds) {
      const source = data.sources.find(s => s.id === id);
      if (!source || /user|用户|本地|project record|saved.*record|项目.*记录/i.test(source.kind || '')) continue;
      let url;
      try { url = new URL(source.url); } catch { continue; }
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      const teams = /(^|\.)teams\.microsoft\.com$/.test(url.hostname);
      // Deduplicate repeated messages in one chat, or replies in one channel
      // thread, without changing the saved deep link of the selected citation.
      const parts = url.pathname.split('/');
      const thread = teams && parts[1] === 'l' && parts[2] === 'message'
        ? `${url.origin}/${parts[3]}/${parts[3].includes('thread.tacv2')
          ? url.searchParams.get('parentMessageId') || parts[4] : ''}` : url.href;
      if (seen.has(thread)) continue;
      seen.add(thread);
      const kind = teams ? 'Teams' : /(^|\.)figma\.com$/.test(url.hostname) ? 'Figma' :
        /outlook|email/i.test(source.kind || '') ? 'Email' :
        /spec|document/i.test(source.kind || '') ? 'Spec' :
        /review|recording|transcript|录屏|转录/i.test(source.kind || '') ? 'Review' : 'Source';
      const label = `${kind}${source.date ? ` · ${source.date}` : ''}`;
      const icons = typeof module !== 'undefined' && module.exports
        ? require('./resources.js') : root.WorkboardResources;
      links.push(`<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer" data-i18n-original>${icons?.appIcon(source) || ''}${esc(label)}</a>`);
      if (links.length === 2) break;
    }
    return links.length ? `<div class="progress-sources" aria-label="Sources">${links.join('')}</div>` : '';
  }
  function render(project, data, {summaryShown = false, compact = false} = {}) {
    const meetings = (project.reviewIds || []).map(id => data.meetings.find(m => m.id === id))
      .filter(Boolean).sort((a,b) => b.date.localeCompare(a.date));
    const note = project.reviewStatusNote ?? project.reviewGap;
    // Suppress only the identical intro already visible above. Distinct review
    // limitations remain visible, and standalone renders retain their context.
    const gap = summaryShown && note?.trim() === project.summary?.trim() ? '' : note;
    if (!meetings.length && !gap && !project.presentation?.progress?.length) return '';
    // One consequential change per issue. Raw discussions and outdated
    // follow-ups remain saved evidence, not a second expanded reading layer.
    const curated = project.presentation?.progress || [];
    const covered = new Set([...curated.flatMap(entry => entry.reviewIds || []),
      ...(project.presentation?.progressExcludedReviewIds || [])]);
    const fallback = meetings.filter(m => !covered.has(m.id)).map(m => {
      const label = root.WorkboardI18n?.english(m.label) || m.label;
      return {id: m.id, title: /[\u3400-\u9fff]/.test(label) ? 'Project discussion' : label, reviewIds: [m.id]};
    });
    const entries = [...curated, ...fallback].map(entry => ({
      ...entry, meetings: (entry.reviewIds || []).map(id => meetings.find(m => m.id === id))
        .filter(Boolean).sort((a, b) => b.date.localeCompare(a.date)),
      sources: (entry.sourceIds || []).map(id => data.sources.find(s => s.id === id)).filter(Boolean)
    })).filter(entry => entry.meetings.length || entry.sources.length)
      .map(entry => ({...entry, date: entry.date || entry.meetings[0]?.date}))
      .sort((a, b) => b.date.localeCompare(a.date));
    const row = entry => {
      const latest = entry.meetings[0];
      const conclusions = latest?.presentation?.conclusions
        .filter(item => item.projectIds.includes(project.id)) || [];
      return `<article class="review-entry" data-progress-id="${esc(entry.id)}">
        <h4 class="review-title" data-i18n-original>${esc(entry.title)}</h4>
        <p class="review-progress">${esc(entry.summary || conclusions.map(c => c.text).join(' ') || latest?.projectScopes?.[project.id] || '')}</p>
        <time class="review-meta" datetime="${esc(entry.date)}">${esc(entry.date)}</time>
        ${renderCitations(data, [...entry.sources.map(s => s.id), ...entry.meetings.map(m => m.sourceId)])}
      </article>`;
    };
    return `<section class="review-history"><h3 data-i18n-original>Progress</h3>
      ${gap ? `<details class="progress-coverage"><summary data-i18n-original>Source coverage</summary><p class="review-note">${esc(gap)}</p></details>` : ''}
      ${(compact ? entries.slice(0, 3) : entries).map(row).join('')}
      ${compact && entries.length > 3 ? `<details class="progress-older"><summary data-i18n-original>Earlier progress</summary>${entries.slice(3).map(row).join('')}</details>` : ''}
    </section>`;
  }
  const api = {validate, render, safeURL, progressPoints, renderProgress, renderCitations};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardReviews = api;
})(globalThis);
