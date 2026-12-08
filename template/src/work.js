/* Work handoffs enrich stable tasks; they never own personal completion/state. */
(function (root) {
  'use strict';
  const Model = typeof module !== 'undefined' && module.exports ? require('./state.js') : root.WorkboardState;
  const text = v => typeof v === 'string' && v.trim().length > 0;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const basis = task => JSON.stringify([task.title, task.reason || '', task.sources || [],
    task.sourceDisposition || null]);
  // Read timestamps alone are not new evidence. An edited message under the same
  // source ID is: do not silently reuse the previous preparation after such edits.
  const evidenceBasis = (work, data) => JSON.stringify((work.evidenceIds || []).map(id => {
    const s = data.sources.find(s => s.id === id);
    return [id, s?.url, s?.date, s?.excerpt, s?.quote, s?.description];
  }));
  function safeURL(value) {
    try {
      const u = new URL(value);
      if (u.username || u.password || /(?:token|secret|signature|auth|sig)=/i.test(u.search)) return '';
      if (u.protocol === 'https:') return u.href;
      if (u.protocol === 'file:' && !u.host && !u.search && u.pathname.startsWith('/')) return u.href;
    } catch {}
    return '';
  }
  function record(task, data) {
    const source = data.tasks.find(t => t.id === task.id);
    const work = source?.work || data.customTaskWork?.[task.id];
    // A later signal must reconcile the preparation rather than reuse stale copy.
    return work && (!source || work.basis === basis(source)) &&
      (work.evidenceBasis === undefined || work.evidenceBasis === evidenceBasis(work, data)) ? work : null;
  }
  function projectIds(task) {
    return [task.projectId, ...(task.relatedProjectIds || [])].filter(Boolean);
  }
  function actionable(task, data, state) {
    if (task.hidden) return false;
    const personal = state.tasks?.[task.id] || {};
    // Explicit personal planning/restoration wins; don't fake a checked box.
    const kept = personal.hidden === false || personal.accepted === true ||
      personal.done === false || Boolean(personal.plannedDate);
    const w = record(task, data);
    const projects = [...data.projects, ...Object.values(state.customProjects || {})];
    const archived = projectIds(task).length && projectIds(task).every(id =>
      projects.some(p => p.id === id && Model.isArchivedProject(p, state)));
    // Archive organizes projects; it does not complete a separately reviewed
    // action. Legacy/unreviewed records still cannot revive an archived project.
    return kept || (w ? w.disposition === 'actionable' : !archived);
  }
  function current(tasks, data, state, day) {
    return tasks.filter(t => actionable(t, data, state) && !Model.isArchivedTask(t, day) &&
      (!t.suggested || t.accepted) && t.plannedDate <= day);
  }
  function title(task, data) {
    // Manual titles are never rewritten by the source-side preparation.
    return task.personal ? task.title : record(task, data)?.action || task.title;
  }
  function render(task, data) {
    const w = record(task, data);
    if (!w) return '';
    // Keep the handoff structure; curation applies to its content, not its headings.
    // Only an explicitly reviewed projection can expose preparation or decisions.
    // Raw AI drafts, discussion and audit fields never become that projection.
    const h = w.handoff?.schemaVersion === 1 && w.handoff.basis === w.basis &&
      w.handoff.evidenceBasis === w.evidenceBasis ? w.handoff : null;
    const context = task.personal ? '' : task.context;
    const points = [...new Set((task.personal ? [task.title] : task.detailPoints?.length ? task.detailPoints :
      [task.reason || task.title]).filter(text))];
    return `<section class="work-handoff" data-work-id="${esc(task.id)}">
      <h3>${task.done ? '已完成动作' : '本轮行动'}</h3>
      <ul class="task-points"${task.personal ? ' data-i18n-preserve' : ''}>${points.map(point => `<li>${esc(point)}</li>`).join('')}</ul>
      ${context && !points.includes(context) ? `<h4>发生了什么</h4><p>${esc(context)}</p>` : ''}
      ${h?.prepared ? `<h4>已准备的内容</h4><p>${esc(h.prepared.summary)}</p>
        <ul class="work-links">${h.prepared.links.filter(link => safeURL(link.url)).map(link =>
          `<li><a href="${esc(safeURL(link.url))}" target="_blank" rel="noopener noreferrer">${esc(link.label)}</a></li>`).join('')}</ul>` : ''}
      ${!task.done && h?.judgment ? `<h4>需要你的判断</h4><p>${esc(h.judgment)}</p>` : ''}
    </section>`;
  }
  function validate(data) {
    const records = data.tasks.filter(t => t.work).map(t => [t.id, t.work, t]);
    for (const [id,w] of Object.entries(data.customTaskWork || {})) records.push([id,w,null]);
    if (data.workflowVersion === 1 && data.tasks.some(t => !t.work)) throw Error('Work handoff missing');
    const ids = new Set(data.tasks.map(t => t.id));
    for (const [id,w,t] of records) {
      const fail = message => {throw Error(`Work ${id}: ${message}`);};
      if (w.schemaVersion !== 1 || (t && w.basis !== basis(t))) fail('stale basis');
      if (w.evidenceBasis !== undefined && w.evidenceBasis !== evidenceBasis(w, data)) fail('stale source evidence');
      if (!['execution','choice','fact-gap','no-action'].includes(w.kind) ||
          !['actionable','waiting','retired'].includes(w.disposition) ||
          !['unprepared','preparing','draft'].includes(w.readiness)) fail('invalid classification');
      for (const k of ['issueKey','action','owner','finish','context','judgment','rationale'])
        if (!text(w[k])) fail(`missing ${k}`);
      for (const k of ['done','checked','unknown'])
        if (!Array.isArray(w[k]) || !w[k].length || w[k].some(v => !text(v))) fail(`missing ${k}`);
      if (!Array.isArray(w.evidenceIds) || (t && !w.evidenceIds.length) ||
          w.evidenceIds.some(id => !data.sources.some(s => s.id === id) || (t && !t.sources.includes(id))))
        fail('invalid evidence');
      if (w.mergeIntoTaskId && (!ids.has(w.mergeIntoTaskId) || w.mergeIntoTaskId === id ||
          w.disposition !== 'retired')) fail('invalid merge');
      if (w.kind === 'no-action' && w.disposition === 'actionable') fail('FYI cannot be an action');
      if (w.readiness === 'draft' && !w.preparation) fail('draft has no artifact');
      if (w.preparation) {
        const p = w.preparation;
        if (w.readiness !== 'draft' || !text(p.title) || !text(p.summary) ||
            !text(p.body) || p.body.length < 100 || !safeURL(p.url) ||
            !/^[a-f0-9]{64}$/.test(p.sha256)) fail('unverified preparation');
      }
      for (const link of w.links || []) if (!text(link.label) || !safeURL(link.url)) fail('unsafe link');
      if (w.handoff) {
        const h = w.handoff;
        if (h.schemaVersion !== 1 || h.basis !== w.basis ||
            h.evidenceBasis !== w.evidenceBasis) fail('stale handoff projection');
        if (h.judgment !== undefined && !text(h.judgment)) fail('empty handoff judgment');
        if (h.prepared && (!text(h.prepared.summary) ||
            !Array.isArray(h.prepared.links) || !h.prepared.links.length ||
            h.prepared.links.some(link => !text(link.label) || !safeURL(link.url) ||
              !/^[a-f0-9]{64}$/.test(link.sha256)))) fail('unverified handoff artifact');
      }
    }
    const issueOwners = new Map();
    for (const [id,w] of records.filter(([,w]) => w.disposition === 'actionable')) {
      if (issueOwners.has(w.issueKey)) throw Error(`Duplicate work issue ${w.issueKey}`);
      issueOwners.set(w.issueKey,id);
    }
    for (const [id,w] of records) {
      const seen = new Set([id]); let next = w.mergeIntoTaskId;
      while (next) {
        if (seen.has(next)) throw Error(`Cyclic work merge ${id}`);
        seen.add(next); next = data.tasks.find(t => t.id === next)?.work?.mergeIntoTaskId;
      }
    }
    return data;
  }
  const api = {basis, evidenceBasis, record, actionable, current, title, render, validate, safeURL};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardWork = api;
})(globalThis);
