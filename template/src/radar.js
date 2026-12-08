/* Public research is independent of work-source data and personal history. */
(function (root) {
  'use strict';
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const id = value => typeof value === 'string' && /^[a-zA-Z0-9_.-]{1,180}$/.test(value);
  const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  const esc = value => String(value ?? '').replace(/[&<>"']/g,
    c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  function publicURL(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch { return ''; }
  }
  function validate(library) {
    const fail = () => { throw new Error('Product radar requires dated, attributed research with safe original links'); };
    if (!library || library.schemaVersion !== 1 || !Array.isArray(library.issues)) fail();
    const issueIds = new Set();
    for (const issue of library.issues) {
      if (!id(issue.id) || issueIds.has(issue.id) || !date(issue.asOf) ||
          ![issue.title, issue.summary, issue.evidenceNote].every(text) ||
          !Array.isArray(issue.questions) || issue.questions.length > 2 ||
          !issue.questions.every(text) || !Array.isArray(issue.sources) ||
          !Array.isArray(issue.items)) fail();
      issueIds.add(issue.id);
      const sources = new Set(), items = new Set();
      for (const source of issue.sources) {
        if (!id(source.id) || sources.has(source.id) || !text(source.label) || !text(source.scope) ||
            !publicURL(source.url) || !date(source.checkedOn) || source.checkedOn > issue.asOf ||
            (source.publishedOn !== null && (!date(source.publishedOn) ||
              source.publishedOn > source.checkedOn))) fail();
        sources.add(source.id);
      }
      for (const item of issue.items) {
        if (!id(item.id) || items.has(item.id) || ![item.title, item.summary, item.why].every(text) ||
            !Array.isArray(item.happened) || !item.happened.length || !item.happened.every(text) ||
            !Array.isArray(item.implications) || !item.implications.length || !item.implications.every(text) ||
            !Array.isArray(item.sourceIds) || !item.sourceIds.length ||
            new Set(item.sourceIds).size !== item.sourceIds.length ||
            item.sourceIds.some(key => !sources.has(key))) fail();
        // Older saved issues have no per-bullet attribution. Keep them readable,
        // but never guess which original source supports an individual fact.
        if (item.sourceBullets !== undefined &&
            (!Array.isArray(item.sourceBullets) || !item.sourceBullets.length ||
              item.sourceBullets.some(bullet => !bullet || !text(bullet.text) ||
                !item.sourceIds.includes(bullet.sourceId)) ||
              item.sourceIds.some(key => !item.sourceBullets.some(bullet => bullet.sourceId === key)))) fail();
        items.add(item.id);
      }
    }
    return library;
  }
  function issuesForDate(library, day) {
    // Never present a later research issue as evidence available on a past day.
    return library.issues.filter(issue => issue.asOf <= day)
      .sort((a, b) => b.asOf.localeCompare(a.asOf) || b.id.localeCompare(a.id));
  }
  const bullets = values => `<ul>${values.map(value => `<li>${esc(value)}</li>`).join('')}</ul>`;
  function sourceLink(source) {
    const url = publicURL(source.url);
    // Keep the reading view compact. Dates and availability remain in the
    // unchanged source data and detail pane, with attribution on each link.
    return url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Link: ${esc(source.label)}" title="${esc(source.label)}"><span aria-hidden="true">🔗</span>Link</a>` : '';
  }
  function renderIssue(issue) {
    return `<section class="radar-sheet" aria-label="精选主题与来源">
      <ul class="radar-list" role="list">${issue.items.map(item => `<li class="radar-item">
        <h3><button class="radar-title" data-radar="${esc(item.id)}" aria-controls="detail" aria-expanded="false">${esc(item.title)}</button></h3>
        <p class="radar-description">${esc(item.summary)}</p>
        ${item.sourceBullets ? `<ul class="radar-evidence">${item.sourceBullets.map(bullet => `<li>
          <span class="radar-evidence-text">${esc(bullet.text)}</span>
          <span class="help radar-meta">${sourceLink(issue.sources.find(source => source.id === bullet.sourceId))}</span>
        </li>`).join('')}</ul>` : `<p class="help radar-meta">${sourceLink(issue.sources.find(source => source.id === item.sourceIds[0]))}</p>
          <p class="radar-takeaway"><strong>值得看：</strong>${esc(item.why)}</p>`}
      </li>`).join('') || '<li class="help">本期没有需要调整设计判断的新变化，不补旧闻凑数。</li>'}</ul>
    </section>
    <section class="radar-summary"><h3><span aria-hidden="true">💡</span>对当前工作的启发</h3><p>${esc(issue.summary)}</p><p class="help">研究建议，不代表项目决策或新增待办。</p></section>`;
  }
  function renderDetail(issue, item) {
    return `<section><h3>发生了什么</h3>${bullets(item.happened)}</section>
      <section><h3>为什么值得关注</h3><p>${esc(item.why)}</p></section>
      <section><h3>对当前工作的潜在启发</h3>${bullets(item.implications)}<p class="help">研究建议，不代表项目决策或新增待办。</p></section>
      <section class="radar-sources"><h3>原文与可用范围</h3>${item.sourceIds.map(id => {
        const source = issue.sources.find(s => s.id === id), url = publicURL(source.url);
        return `<div class="radar-source">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(source.label)}</a>` : esc(source.label)}
          <p class="help">${source.publishedOn ? `发布／更新 ${esc(source.publishedOn)}` : '未标发布日期'} · 核查 ${esc(source.checkedOn)}</p>
          <p>${esc(source.scope)}</p></div>`;
      }).join('')}</section>`;
  }
  const api = {validate, issuesForDate, renderIssue, renderDetail};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardRadar = api;
})(globalThis);
