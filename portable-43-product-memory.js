/* Read-only product history. Topics are not project cards or completion state.
 * All projections reference dated events; decisions retain independent IDs.
 */
(function (root) {
  'use strict';
  const catalog = typeof module !== 'undefined' && module.exports
    ? require('./resource-catalog.json') : root.WorkboardResourceCatalog;
  const resources = typeof module !== 'undefined' && module.exports
    ? require('./resources.js') : root.WorkboardResources;
  const stateModel = typeof module !== 'undefined' && module.exports
    ? require('./state.js') : root.WorkboardState;
  const reviews = typeof module !== 'undefined' && module.exports
    ? require('./reviews.js') : root.WorkboardReviews;
  const statuses = {
    confirmed: '已确认 · 限定范围', proposed: '提议', preference: '设计偏好',
    conditional: '有条件偏好', superseded: '已被后续方向取代',
    feedback: '正向反馈 · 非最终批准'
  };
  const evidenceCategories = {
    discussion: '原始讨论', 'user-confirmation': '用户确认',
    'external-approval': '外部审批', 'artifact-record': '设计产物记录'
  };
  // These remain scoped source records, including historical releases/metrics.
  // Current badges use the shared project status when the snapshot opts in.
  const lifecycleLabels = stateModel.statusLabels;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const text = v => typeof v === 'string' && v.trim().length > 0;
  const key = v => text(v) && /^[a-zA-Z0-9_.-]{1,180}$/.test(v) &&
    !['__proto__', 'constructor', 'prototype'].includes(v);
  const date = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') &&
    Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  function safeURL(value) {
    try {
      const u = new URL(value);
      if (u.username || u.password) return '';
      // Local notes are supplemental evidence, never runtime imports.
      if (u.protocol === 'https:' || (u.protocol === 'file:' && !u.host &&
          u.pathname.endsWith('.md')))
        return u.href;
    } catch {}
    return '';
  }
  function assert(ok, message) {
    if (!ok) throw new Error(`Product memory: ${message}`);
  }
  function records(items, name) {
    assert(Array.isArray(items) && items.length <= 1000, `${name} must be a bounded list`);
    const seen = new Set();
    for (const item of items) {
      assert(item && key(item.id) && !seen.has(item.id), `${name} need unique stable IDs`);
      seen.add(item.id);
    }
    return seen;
  }
  function refs(values, keys, name, optional = false) {
    assert(Array.isArray(values) && (optional || values.length > 0) &&
      new Set(values).size === values.length && values.every(v => keys.has(v)),
    `${name} references are missing, duplicated or unknown`);
  }
  function validate(data) {
    if (data.projectStatusSchemaVersion !== undefined) {
      assert(data.projectStatusSchemaVersion === 1, 'unsupported project status schema');
      assert(data.projects.every(p => p.status === 'unknown' || Object.hasOwn(lifecycleLabels, p.status)),
        'current project statuses must use the shared vocabulary');
    }
    if (data.productMemory === undefined) return; // Real historical snapshots.
    const memory = data.productMemory;
    assert(memory && memory.schemaVersion === 1, 'unsupported schema');
    records(memory.topics, 'topics');
    const projectIds = new Set(data.projects.map(p => p.id));
    const sourceIds = new Set(data.sources.map(s => s.id));
    if (memory.excludedProjectIds !== undefined)
      refs(memory.excludedProjectIds, projectIds, 'excluded projects', true);
    if (memory.projectPeople !== undefined) {
      records(memory.projectPeople, 'project people');
      for (const people of memory.projectPeople) {
        const project = data.projects.find(p => p.id === people.id);
        assert(project, 'people project required');
        const evidence = person => {
          assert(text(person?.name) && person.name.length <= 80 && !/[|\r\n]/.test(person.name) &&
            text(person.scope), 'person name and role scope required');
          refs(person.sourceIds, new Set(project.sources), 'project people evidence');
          assert(person.sourceIds.every(id => sourceIds.has(id) &&
            safeURL(data.sources.find(s => s.id === id)?.url)), 'people evidence needs safe links');
        };
        for (const role of ['designers', 'pms', ...(people.engineers !== undefined ? ['engineers'] : [])]) {
          assert(Array.isArray(people[role]) && people[role].length <= 8, 'bounded people required');
          const names = people[role].map(p => p?.name?.trim().toLowerCase());
          assert(new Set(names).size === names.length, 'duplicate person within role');
          people[role].forEach(evidence);
        }
        assert(Array.isArray(people.gaps) && people.gaps.every(text), 'ownership gaps required');
        if (people.driver != null) {
          evidence(people.driver);
          assert(people.designers.some(p => p.name === people.driver.name), 'driver must be a listed designer');
        }
        if (!people.driver || !people.pms.length || !people.designers.length)
          assert(people.gaps.length > 0, 'unknown ownership needs an explicit gap');
      }
    }
    if (memory.projectSummaries !== undefined) {
      records(memory.projectSummaries, 'project summaries');
      for (const summary of memory.projectSummaries) {
        assert(projectIds.has(summary.id), 'summary project required');
        const project = data.projects.find(p => p.id === summary.id);
        const evidence = ids => {
          refs(ids, new Set(project.sources), 'project lifecycle/metric evidence');
          assert(ids.every(id => sourceIds.has(id) && safeURL(data.sources.find(s => s.id === id)?.url)),
            'project lifecycle/metric evidence needs safe links');
        };
        const life = summary.lifecycle;
        assert(life && Object.hasOwn(lifecycleLabels, life.status) && text(life.scope),
          'known lifecycle and scope required');
        evidence(life.sourceIds);
        if (summary.metrics !== undefined) {
          const metrics = summary.metrics;
          assert(life.status === 'shipped' && metrics && text(metrics.note),
            'metrics require shipped scope and attribution');
          records(metrics.items, 'metrics');
          assert(metrics.items.length > 0 && metrics.items.length <= 8, 'bounded metrics required');
          for (const item of metrics.items) {
            assert(text(item.label) && text(item.value), 'metric label and reported value required');
            evidence(item.sourceIds);
          }
        }
      }
    }
    for (const t of memory.topics) {
      assert(text(t.title) && text(t.scope) && text(t.groupingNote), 'topic description required');
      refs(t.relatedProjectIds, projectIds, 'projects');
      assert(t.coverage && date(t.coverage.through) && text(t.coverage.note) &&
        Array.isArray(t.coverage.gaps) && t.coverage.gaps.every(text), 'honest coverage required');
      const stages = records(t.stages || [], 'stages'), milestones = records(t.milestones, 'milestones');
      const events = records(t.events, 'events'), decisions = records(t.decisions, 'decisions');
      const artifacts = records(t.artifacts, 'artifacts');
      if (t.resources !== undefined) refs(t.resources, artifacts, 'resource artifact', true);
      const allIds = [...stages, ...milestones, ...events, ...decisions, ...artifacts];
      assert(new Set(allIds).size === allIds.length, 'record IDs must be unique within a topic');
      for (const e of t.events) {
        assert(date(e.date) && e.date <= t.coverage.through && text(e.dateLabel) &&
          text(e.author) && text(e.text) && text(e.locator) &&
          ['saved-original', 'saved-project-record'].includes(e.evidence), 'dated, attributed event required');
        refs(e.sourceIds, sourceIds, 'event source');
        if (e.category !== undefined)
          assert(Object.hasOwn(evidenceCategories, e.category), 'unknown evidence category');
        assert(e.sourceIds.every(id => safeURL(data.sources.find(s => s.id === id).url)),
          'event source must have a safe, known link');
      }
      for (const a of t.artifacts) {
        assert(sourceIds.has(a.sourceId) && text(a.label) && text(a.versionNote) &&
          ['mutable', 'pinned'].includes(a.versionStatus) &&
          safeURL(data.sources.find(s => s.id === a.sourceId).url), 'artifact provenance required');
      }
      for (const m of t.milestones) {
        assert((m.stageId == null || stages.has(m.stageId)) && text(m.title) && text(m.period) && date(m.date) &&
          m.date <= t.coverage.through && text(m.status) && text(m.summary) &&
          text(m.goal) && text(m.output) && text(m.next) &&
          Array.isArray(m.openItems) && m.openItems.every(text), 'milestone content required');
        refs(m.eventIds, events, 'milestone event');
        refs(m.artifactIds, artifacts, 'milestone artifact', true);
        if (m.outputEventIds !== undefined) refs(m.outputEventIds, new Set(m.eventIds), 'output evidence');
        if (m.alternatives !== undefined) assert(text(m.alternatives), 'alternatives must describe actual discussion');
        if (m.openQuestions !== undefined) {
          records(m.openQuestions, 'open questions');
          for (const q of m.openQuestions) {
            assert(text(q.text) && text(q.missingEvidence), 'open question and specific evidence gap required');
            refs(q.eventIds, new Set(m.eventIds), 'open question evidence');
          }
        }
      }
      for (const s of t.stages || [])
        assert(text(s.title) && t.milestones.some(m => m.stageId === s.id), 'stage must group milestones');
      for (const e of t.events)
        assert(t.milestones.filter(m => m.eventIds.includes(e.id)).length === 1,
          'event must have one canonical milestone; decisions may link multiple milestones');
      for (const d of t.decisions) {
        assert(Object.hasOwn(statuses, d.status) && text(d.summary) && text(d.rationale),
          'decision status, summary and rationale required');
        refs(d.eventIds, events, 'decision event');
        refs(d.milestoneIds, milestones, 'decision milestone');
        assert(d.eventIds.every(id => t.milestones.some(m =>
          d.milestoneIds.includes(m.id) && m.eventIds.includes(id))), 'decision must derive from its milestone events');
        if (d.status === 'superseded') {
          assert(decisions.has(d.supersededBy) && d.supersededBy !== d.id, 'supersession target required');
          const seen = new Set([d.id]);
          let cursor = d;
          while (cursor.supersededBy) {
            assert(!seen.has(cursor.supersededBy), 'supersession cycle');
            seen.add(cursor.supersededBy);
            cursor = t.decisions.find(x => x.id === cursor.supersededBy);
            assert(cursor, 'unknown supersession target');
          }
        } else assert(!d.supersededBy, 'only superseded decisions have a replacement');
      }
      for (const field of ['purpose', 'current', 'next']) {
        const claim = t.overview?.[field];
        assert(claim && text(claim.text), 'overview content required');
        refs(claim.eventIds, events, 'overview evidence');
        refs(claim.decisionIds, decisions, 'overview decision', true);
      }
    }
  }
  function topics(data) {
    try { validate(data); return data.productMemory?.topics || []; }
    catch { return []; } // Malformed imports must not break the working board.
  }
  function forProject(data, projectId) {
    return topics(data).filter(t => t.relatedProjectIds.includes(projectId));
  }
  function projectSummary(data, projectId) {
    try { validate(data); }
    catch { return null; }
    return data.productMemory?.projectSummaries?.find(s => s.id === projectId) || null;
  }
  function renderStatus(data, projectId, elementId = '', state = {}, project) {
    const life = projectSummary(data, projectId)?.lifecycle;
    if (data.projectStatusSchemaVersion === 1) {
      const p = project || data.projects.find(p => p.id === projectId);
      if (!p) return '';
      const status = stateModel.projectStatus(p, state);
      const basis = state.projects?.[projectId]?.status ? 'Personal project status' :
        `${p.statusUnverified ? 'Source status not confirmed. ' : ''}${life?.status === status ? life.scope : p.statusBasis || 'Project status'}`;
      return `<span class="memory-status" data-lifecycle="${esc(status)}" data-shared-status="${esc(status)}" data-i18n-original${elementId ? ` id="${esc(elementId)}"` : ''} title="${esc(basis)}">${esc(lifecycleLabels[status] || '—')}</span>`;
    }
    if (!life) return '';
    return `<span class="memory-status" data-lifecycle="${esc(life.status)}"${elementId ? ` id="${esc(elementId)}"` : ''} title="${esc(life.scope)}">${esc(lifecycleLabels[life.status])}</span>`;
  }
  function personAvatar(person, role, projectId, avatars) {
    const entries = Object.hasOwn(avatars, projectId) && Array.isArray(avatars[projectId]) ? avatars[projectId] : [];
    // Bind the photo to this project's exact saved attribution, not a global
    // first-name guess. Older or changed assignments get safe initials.
    const matches = entries.filter(a => a?.name === person.name &&
      Array.isArray(a.sourceIds) && a.sourceIds.length === person.sourceIds.length &&
      person.sourceIds.every(id => a.sourceIds.includes(id)));
    const asset = matches.length === 1 ? matches[0] : null;
    const name = text(asset?.displayName) && asset.displayName.length <= 160 ? asset.displayName : person.name;
    const words = name.trim().split(/\s+/);
    const initials = (words.length > 1 ? words[0][0] + words.at(-1)[0] : [...words[0]].slice(0, 2).join('')).toUpperCase();
    const image = typeof asset?.image === 'string' && asset.image.length <= 340_000 &&
      /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(asset.image) ? asset.image : '';
    return `<span class="memory-person-avatar" title="${esc(`${name} · ${role}`)}" aria-label="${esc(`${name} · ${role}`)}" role="img" data-i18n-original${image ? '' : ' data-initials-only'}>${
      image ? `<img class="memory-person-photo" src="${esc(image)}" width="28" height="28" alt="" aria-hidden="true" loading="lazy" decoding="async">` :
        `<span aria-hidden="true">${esc(initials)}</span>`}</span>`;
  }
  const sortedDesigners = people => [...people.designers].sort((a, b) =>
    Number(b.name === people.driver?.name) - Number(a.name === people.driver?.name));
  const designRole = (people, person) => person.name === people.driver?.name ? 'Design driver' : 'Designer';
  function renderPeople(data, projectId, elementId = '', avatars = {}) {
    try { validate(data); } catch { return ''; }
    const people = data.productMemory?.projectPeople?.find(p => p.id === projectId);
    if (!people) return ''; // Never inject present-day assignments into older history.
    const designers = sortedDesigners(people);
    const designNames = designers.map(p => p.name).join(', ');
    const pmNames = people.pms.map(p => p.name).join(', ');
    const description = `Designers: ${designNames || 'not confirmed'}. ${
      people.driver ? `Design driver: ${people.driver.name}. ` : ''
    }PM: ${pmNames || 'not confirmed'}.`;
    const group = (members, role) => members.length ? members.map(person =>
      personAvatar(person, role === 'Design' ? designRole(people, person) : role, projectId, avatars)).join('') :
      `<span class="memory-people-unknown" title="${role} not confirmed" aria-hidden="true">${role} —</span>`;
    return `<span class="memory-card-people"${elementId ? ` id="${esc(elementId)}"` : ''}>${group(designers, 'Design')}${group(people.pms, 'PM')}<span class="sr-only">${esc(description)}</span></span>`;
  }
  function renderOverviewPeople(data, projectId, avatars = root.WorkboardPeopleAvatars || {}) {
    if (!projectId) return ''; // A multi-project topic cannot imply shared owners.
    try { validate(data); } catch { return ''; }
    const people = data.productMemory?.projectPeople?.find(p => p.id === projectId);
    const groups = [
      ['PM', people?.pms || []],
      ['Design', people ? sortedDesigners(people) : []],
      ...(people?.engineers?.length ? [['Eng', people.engineers]] : [])
    ];
    const crew = groups.flatMap(([role, members]) => members.map(person => personAvatar(person,
      role === 'Design' ? designRole(people, person) : role === 'Eng' ? 'Engineer' : role,
      projectId, avatars))).join('');
    return `<dl class="memory-overview-people" aria-label="Feature crew"><div class="memory-overview-person-row"><dt data-i18n-original>Feature crew:</dt><dd>${
      crew || '<span class="help">Not confirmed</span>'
    }</dd></div></dl>`;
  }
  function renderMetrics(data, projectId) {
    const summary = projectSummary(data, projectId);
    if (summary?.lifecycle.status !== 'shipped') return '';
    const metrics = summary.metrics;
    return `<section class="memory-metrics" aria-label="Metrics"><h3>Metrics</h3>
      ${metrics ? `<dl class="memory-metric-grid">${metrics.items.map(item => `<div class="memory-metric">
        <dt>${esc(item.label)}</dt><dd>${esc(item.value)}</dd></div>`).join('')}</dl>
        <p class="memory-metric-note help">${esc(metrics.note)}</p>` : '<p class="help">Metrics not yet available.</p>'}
      </section>`;
  }
  function renderHeader(title, personal = false) {
    // Reuse the board's Microsoft Fluent Arrow Left / 20 Regular (MIT).
    const backIcon = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M9.15898 16.8666C9.36292 17.0528 9.67918 17.0384 9.86536 16.8345C10.0515 16.6305 10.0371 16.3143 9.8332 16.1281L3.66535 10.4974H17.4961C17.7722 10.4974 17.9961 10.2735 17.9961 9.99736C17.9961 9.72122 17.7722 9.49736 17.4961 9.49736H3.66824L9.8332 3.86927C10.0371 3.68309 10.0515 3.36684 9.86536 3.16289C9.67918 2.95895 9.36292 2.94456 9.15898 3.13074L2.24263 9.44478C2.10268 9.57254 2.02285 9.74008 2.00314 9.91323C1.99851 9.94058 1.99609 9.96869 1.99609 9.99736C1.99609 10.0242 1.99821 10.0506 2.00229 10.0763C2.02047 10.2522 2.10058 10.4229 2.24263 10.5526L9.15898 16.8666Z"/></svg>';
    return `<div class="memory-heading-row"><button class="memory-back" type="button" data-memory-index="true" aria-label="Back to all projects" title="Back to all projects">${backIcon}</button><h1 class="memory-title" id="memory-heading" tabindex="-1" data-i18n-preserve>${esc(title)}</h1></div>`;
  }
  function cycleIndex(data, projects = data.projects, state = {}, selected = '') {
    const excluded = new Set(data.productMemory?.excludedProjectIds || []);
    const eligible = projects.filter(p => !excluded.has(p.id));
    const cycles = p => (stateModel.projectCycle(p, {projects: state.projects || {}}) || '')
      .split(/\s*[/,，、;；]\s*/).map(value => value.trim()).filter(Boolean);
    const options = stateModel.orderedCycles(eligible.flatMap(cycles));
    // A removed/cleared label or an older source snapshot falls back to All.
    const active = options.includes(selected) ? selected : '';
    return {options, active, projects: active
      ? eligible.filter(p => cycles(p).includes(active)) : eligible};
  }
  function renderIndex(data, archivedProjectIds = [], projects = data.projects, thumbnails = {}, avatars = root.WorkboardPeopleAvatars || {}, state = {}, selectedCycle = '') {
    try { validate(data); } catch {
      return '<p class="help">记忆资料校验未通过；现有任务和个人记录不受影响。</p>';
    }
    // A project entry opens the detail rail, not a new one-to-one memory topic.
    const list = topics(data);
    const filtered = cycleIndex(data, projects, state, selectedCycle);
    const filters = `<div class="memory-cycle-filter" role="group" aria-label="Filter projects by cycle">${['', ...filtered.options].map(value =>
      `<button class="memory-cycle-pill" type="button" data-memory-cycle="${esc(value)}" aria-pressed="${value === filtered.active}">${esc(value || 'All')}</button>`
    ).join('')}</div>`;
    return filters + (filtered.projects.length ? `<div class="memory-index">${filtered.projects.map(p => {
      const related = list.filter(t => t.relatedProjectIds.includes(p.id));
      const t = related.length === 1 ? related[0] : null;
      const description = p.presentation?.description || p.description || '';
      // Translate only matching scope. Richer copy also needs its saved evidence
      // in this snapshot/project, so older history cannot inherit later scope.
      // Personal copy remains authoritative; progress belongs in L2.
      const translation = catalog?.memoryDescriptions?.[p.id];
      const translated = description && translation?.original === description;
      const expanded = translated && text(translation.expandedEnglish) &&
        Array.isArray(translation.sourceIds) && translation.sourceIds.length > 0 &&
        translation.sourceIds.every(id => p.sources?.includes(id) && data.sources.some(s => s.id === id));
      const summary = expanded ? translation.expandedEnglish : translated ? translation.english : description;
      const titleId = `memory-card-title-${p.id}`, descriptionId = `memory-card-description-${p.id}`;
      const statusId = `memory-card-status-${p.id}`;
      const status = renderStatus(data, p.id, statusId, state, p);
      const peopleId = `memory-card-people-${p.id}`;
      const people = renderPeople(data, p.id, peopleId, avatars);
      const describedBy = [people ? peopleId : '', summary ? descriptionId : '', status ? statusId : ''].filter(Boolean).join(' ');
      // Only explicitly supplied, local assets for known source projects.
      // History and personal projects stay image-free rather than inheriting
      // today's screenshots or borrowing another project's design.
      const candidate = Object.hasOwn(thumbnails, p.id) && data.projects.some(item => item.id === p.id)
        ? thumbnails[p.id] : null;
      const thumbnail = candidate && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(candidate.image) &&
        [candidate.width, candidate.height].every(n => Number.isInteger(n) && n > 0 && n <= 1600) &&
        text(candidate.alt) ? candidate : null;
      // Framing is presentation-only: preserve original bytes and provenance.
      // Untrusted/old exports with invalid rectangles fall back to the full image.
      const rect = thumbnail?.crop;
      const crop = rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isInteger) &&
        rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0 &&
        rect.x + rect.width <= thumbnail.width && rect.y + rect.height <= thumbnail.height ? rect : null;
      const image = thumbnail ? `<img class="memory-card-thumbnail" src="${esc(thumbnail.image)}" alt="${esc(thumbnail.alt)}" width="${thumbnail.width}" height="${thumbnail.height}" loading="lazy" decoding="async">` : '';
      const framedImage = crop ? `<span class="memory-thumbnail-crop" style="--memory-crop-ratio:${crop.width / crop.height};--memory-image-width:${thumbnail.width / crop.width * 100}%;--memory-image-left:${-crop.x / crop.width * 100}%;--memory-image-top:${-crop.y / crop.height * 100}%">${image}</span>` : image;
      return `<button class="memory-topic-card memory-project-card${thumbnail ? ' has-thumbnail' : ''}" type="button" data-memory-entry="${esc(p.id)}"${t ? ` data-memory-topic="${esc(t.id)}"` : ''} aria-controls="detail" aria-expanded="false" aria-labelledby="${esc(titleId)}"${describedBy ? ` aria-describedby="${esc(describedBy)}"` : ''}>
          ${thumbnail ? `<span class="memory-card-media">${framedImage}</span>` : ''}
          <span class="memory-card-copy">
            <span class="memory-card-title" id="${esc(titleId)}" data-i18n-preserve>${esc(p.name)}</span>
            ${people}
            ${summary ? `<span class="memory-card-description" id="${esc(descriptionId)}"${p.personal ? ' data-i18n-preserve' : ''}>${esc(summary)}</span>` : ''}
            ${status}
          </span>
        </button>`;
    }).join('')}</div>` : '<p class="help">暂无项目。</p>');
  }
  // The same consequential changes feed Ongoing and Product memory. Legacy
  // stage links remain valid evidence metadata, never a required reading layer.
  function renderProgress(data, topicId, {compact = false} = {}) {
    const t = topics(data).find(topic => topic.id === topicId);
    if (!t || !t.milestones.length) return '';
    const prefix = compact ? 'project-progress-' : 'memory-';
    const milestones = [...t.milestones].reverse().sort((a, b) => b.date.localeCompare(a.date));
    const row = m => `<article class="memory-milestone" id="${prefix}milestone-${esc(m.id)}">
                <h4 data-i18n-original>${esc(m.title)}</h4>
                <p class="memory-takeaway">${esc(m.summary)}</p>
                <time class="memory-meta" datetime="${esc(m.date)}">${esc(m.date)}</time>
                ${reviews.renderCitations(data, t.events.filter(e => m.eventIds.includes(e.id))
                  .sort((a, b) => b.date.localeCompare(a.date)).flatMap(e => e.sourceIds))}
              </article>`;
    return `<section class="memory-evolution${compact ? ' project-progress-history' : ''}" aria-label="Progress">
      <h3 data-i18n-original>Progress</h3>
      ${(compact ? milestones.slice(0, 3) : milestones).map(row).join('')}
      ${compact && milestones.length > 3 ? `<details class="progress-older"><summary data-i18n-original>Earlier progress</summary>${milestones.slice(3).map(row).join('')}</details>` : ''}
    </section>`;
  }
  function renderCurrentStatus(value) {
    // Format the saved English overview, not a rewritten project summary.
    // Sentence segmentation preserves decimals/URLs; older browsers keep the
    // existing clause boundaries rather than guessing at English periods.
    const segments = typeof Intl.Segmenter === 'function'
      ? [...new Intl.Segmenter('en', {granularity: 'sentence'}).segment(value)].map(item => item.segment)
      : [value];
    const points = segments.flatMap(segment => reviews.progressPoints(segment));
    return `<ul class="memory-current-status">${points.map(point => `<li>${esc(point)}</li>`).join('')}</ul>`;
  }
  function renderTopic(data, topicId, projectId, {showHeader = true, nextHTML} = {}) {
    const t = topics(data).find(x => x.id === topicId);
    if (!t) return renderIndex(data);
    // Never blend releases/metrics across projects in a multi-project topic.
    const selectedProjectId = t.relatedProjectIds.includes(projectId) ? projectId :
      t.relatedProjectIds.length === 1 ? t.relatedProjectIds[0] : null;
    const labels = {purpose:'Context & scope', current:'Current status', next:'Next steps'};
    // Project entry points live once in Related materials. Milestones explain
    // outcomes; verbatim attribution and provenance stay in saved data.
    const resourceIds = t.resources || [...new Set(t.milestones.flatMap(m => m.artifactIds))];
    const artifacts = resourceIds.map(id => t.artifacts.find(a => a.id === id))
      .filter(a => a && safeURL(data.sources.find(s => s.id === a.sourceId)?.url));
    const project = data.projects.find(p => p.id === selectedProjectId);
    // Include attached project Loop materials beyond the milestone artifact
    // shortlist. Use this snapshot only, and never guess a multi-project scope.
    const projectLoops = project ? resources.resources(project, data)
      .filter(entry => entry.kind === 'loop').map(entry => entry.source) : [];
    const curatedFigma = resources.curatedFigmaSources(project, data);
    const artifactSources = artifacts.map(a => data.sources.find(s => s.id === a.sourceId));
    const materialEntries = resources.entryPoints([
      // Share the project's curated design entrances, not every observed frame.
      // Keep independent documents and all original artifact/version records.
      ...artifactSources.filter(source => !curatedFigma || resources.appFor(source) !== 'figma'),
      ...(curatedFigma || []),
      ...projectLoops
    ]);
    return `<article class="memory-topic">
        ${showHeader ? renderHeader(t.title) : ''}
        ${renderMetrics(data, selectedProjectId)}
        <section class="memory-overview" aria-label="Overview">
          <h3>Overview</h3>
          ${Object.entries(labels).map(([field,label]) => `<div class="memory-overview-row"><h4>${esc(label)}</h4>
            ${field === 'next' && nextHTML !== undefined ? nextHTML :
              field === 'current' ? renderCurrentStatus(t.overview[field].text) : `<p>${esc(t.overview[field].text)}</p>`}</div>`).join('')}
        </section>
        ${renderProgress(data, topicId)}
        ${materialEntries.length ? `<section class="memory-resources"><h3 data-i18n-original>Related materials</h3>${resources.renderEntries(materialEntries, {memory:true})}</section>` : ''}
        <details class="memory-coverage"><summary data-i18n-original>Source coverage</summary><p class="memory-meta">内容截至 ${esc(t.coverage.through)}</p><p>${esc(t.coverage.note)}</p><p>${esc(t.groupingNote)}</p>
          <ul>${t.coverage.gaps.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
          ${artifacts.length ? `<h4 data-i18n-original>Source versions</h4><ul>${artifacts.map(a =>
            `<li>${esc(a.label)}：${a.versionStatus === 'mutable' ? '可变入口，非历史版本快照。' : ''}${esc(a.versionNote)}</li>`
          ).join('')}</ul>` : ''}
        </details>
      </article>`;
  }
  const api = {validate, topics, forProject, cycleIndex, renderIndex, renderTopic, safeURL, projectSummary, renderStatus, renderMetrics, renderHeader, renderOverviewPeople, renderProgress};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardProductMemory = api;
})(globalThis);
