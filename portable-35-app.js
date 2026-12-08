(() => {
  'use strict';
  const Model = window.WorkboardState;
  const Work = window.WorkboardWork;
  const History = window.WorkboardHistory;
  const liveData = JSON.parse(document.getElementById('board-data').textContent);
  const Radar = window.WorkboardRadar;
  const Memory = window.WorkboardProductMemory;
  const Updates = window.WorkboardUpdates;
  let memoryTopicId = null;
  let memoryProjectId = null;
  let memoryCycleFilter = ''; // View-only; never part of personal state or history.
  let radarData = {schemaVersion: 1, issues: []}, radarFailure = '', radarIssueId = null;
  try { radarData = Radar.validate(JSON.parse(document.getElementById('product-radar-data').textContent)); }
  catch { radarFailure = '研究资料未能读取；工作数据和个人记录不受影响。'; }
  let data = liveData;
  const builtAt = JSON.parse(document.getElementById('build-info').textContent).builtAt;
  const key = `workboard:${data.boardId}:v1`;
  const app = document.getElementById('app');
  const panel = document.getElementById('detail');
  const layout = document.getElementById('page-layout');
  const toast = document.getElementById('toast');
  const labels = Model.statusLabels;
  const taskKinds = {
    reply: {label: '需回复', done: '已回复'},
    action: {label: '需行动', done: '已完成动作'},
    awareness: {label: '需了解', done: '已了解'},
    design: {label: '设计跟进', done: '已完成动作'}
  };
  const urgencyLevels = {
    high: {label: '紧急', rank: 0, tone: 'danger'},
    medium: {label: '优先', rank: 1, tone: 'warning'},
    low: {label: '常规', rank: 2, tone: ''},
    unknown: {label: '待判断', rank: 3, tone: ''}
  };
  const urgencyFor = task => urgencyLevels[task.urgency?.level] || urgencyLevels.unknown;
  const byUrgency = (a, b) => urgencyFor(a).rank - urgencyFor(b).rank;
  const taskKind = task => taskKinds[task.kind] || taskKinds.action;
  const taskProjectIds = task => [task.projectId, ...(task.relatedProjectIds || [])].filter(Boolean);
  // User-approved Figma masters, embedded byte-for-byte as offline SVG images.
  const navIcon = page => `<img class="nav-icon" src="${window.WorkboardNavigationIcons[page]}" width="20" height="20" alt="" aria-hidden="true" draggable="false">`;
  // Microsoft Fluent Add / 20 Regular (MIT), unchanged path from assets/icons.
  const addIcon = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 2.5C10.2761 2.5 10.5 2.72386 10.5 3V9.5H17C17.2761 9.5 17.5 9.72386 17.5 10C17.5 10.2761 17.2761 10.5 17 10.5H10.5V17C10.5 17.2761 10.2761 17.5 10 17.5C9.72386 17.5 9.5 17.2761 9.5 17V10.5H3C2.72386 10.5 2.5 10.2761 2.5 10C2.5 9.72386 2.72386 9.5 3 9.5H9.5V3C9.5 2.72386 9.72386 2.5 10 2.5Z"/></svg>';
  // Reuse the existing Ongoing reorder grip; no new icon or visual language.
  const reorderIcon = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false" fill="currentColor"><circle cx="7" cy="5" r="1.5"/><circle cx="13" cy="5" r="1.5"/><circle cx="7" cy="10" r="1.5"/><circle cx="13" cy="10" r="1.5"/><circle cx="7" cy="15" r="1.5"/><circle cx="13" cy="15" r="1.5"/></svg>';
  // Archive tray with an outward arrow; a quiet 20px action, not a lifecycle badge.
  const unarchiveIcon = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 11V3m-3 3 3-3 3 3M5 8H3.5v8.5h13V8H15M3.5 12h4l1 2h3l1-2h4"/></svg>';
  // Single project pane: cool-slate archive box, distinct from warm navigation art.
  const archiveIcon = `<svg class="project-archive-icon" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none">
    <defs>
      <linearGradient id="project-archive-body" x1="4" y1="8" x2="16" y2="18" gradientUnits="userSpaceOnUse"><stop class="archive-body-light" stop-color="#dfe8ed"/><stop class="archive-body-shade" offset="1" stop-color="#b6c6d0"/></linearGradient>
      <linearGradient id="project-archive-lid" x1="3" y1="4" x2="17" y2="8" gradientUnits="userSpaceOnUse"><stop class="archive-lid-light" stop-color="#9cafb9"/><stop class="archive-lid-shade" offset="1" stop-color="#7b94a2"/></linearGradient>
    </defs>
    <rect class="archive-body" x="3.5" y="7" width="13" height="10.5" rx="1" fill="url(#project-archive-body)" stroke="#526b7a" stroke-width="1"/>
    <rect class="archive-lid" x="2.5" y="3.5" width="15" height="4" rx="1" fill="url(#project-archive-lid)" stroke="#526b7a" stroke-width="1"/>
    <path class="archive-arrow" d="M10 10v4.5m-2.25-2.25L10 14.5l2.25-2.25" stroke="#3e5969" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  // Status-adjustment sliders, not a writing tool; match the cool-slate archive art.
  const projectEditIcon = `<svg class="project-edit-icon" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false" fill="none">
    <defs><linearGradient id="project-status-control" x1="6" y1="4" x2="15" y2="17" gradientUnits="userSpaceOnUse"><stop class="status-control-light" stop-color="#dfe8ed"/><stop class="status-control-shade" offset="1" stop-color="#9cafb9"/></linearGradient></defs>
    <path class="status-track" d="M3 6.5h14M3 13.5h14" stroke="#526b7a" stroke-width="1.5" stroke-linecap="round"/>
    <rect class="status-control" x="5.5" y="3.5" width="4" height="6" rx="1.25" fill="url(#project-status-control)" stroke="#526b7a"/>
    <rect class="status-control" x="11" y="10.5" width="4" height="6" rx="1.25" fill="url(#project-status-control)" stroke="#526b7a"/>
    <path class="status-highlight" d="M6.75 5v3M12.25 12v3" stroke="#edf3f6" stroke-linecap="round"/>
  </svg>`;
  // Microsoft Fluent System Icons: Arrow Left / Dismiss, 20 Regular (MIT).
  // Exact paths from microsoft/fluentui-system-icons; currentColor follows MAI tokens.
  const panelIcons = {
    back: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M9.15898 16.8666C9.36292 17.0528 9.67918 17.0384 9.86536 16.8345C10.0515 16.6305 10.0371 16.3143 9.8332 16.1281L3.66535 10.4974H17.4961C17.7722 10.4974 17.9961 10.2735 17.9961 9.99736C17.9961 9.72122 17.7722 9.49736 17.4961 9.49736H3.66824L9.8332 3.86927C10.0371 3.68309 10.0515 3.36684 9.86536 3.16289C9.67918 2.95895 9.36292 2.94456 9.15898 3.13074L2.24263 9.44478C2.10268 9.57254 2.02285 9.74008 2.00314 9.91323C1.99851 9.94058 1.99609 9.96869 1.99609 9.99736C1.99609 10.0242 1.99821 10.0506 2.00229 10.0763C2.02047 10.2522 2.10058 10.4229 2.24263 10.5526L9.15898 16.8666Z"/></svg>',
    close: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4.08859 4.21569L4.14645 4.14645C4.32001 3.97288 4.58944 3.9536 4.78431 4.08859L4.85355 4.14645L10 9.293L15.1464 4.14645C15.32 3.97288 15.5894 3.9536 15.7843 4.08859L15.8536 4.14645C16.0271 4.32001 16.0464 4.58944 15.9114 4.78431L15.8536 4.85355L10.707 10L15.8536 15.1464C16.0271 15.32 16.0464 15.5894 15.9114 15.7843L15.8536 15.8536C15.68 16.0271 15.4106 16.0464 15.2157 15.9114L15.1464 15.8536L10 10.707L4.85355 15.8536C4.67999 16.0271 4.41056 16.0464 4.21569 15.9114L4.14645 15.8536C3.97288 15.68 3.9536 15.4106 4.08859 15.2157L4.14645 15.1464L9.293 10L4.14645 4.85355C3.97288 4.67999 3.9536 4.41056 4.08859 4.21569L4.14645 4.14645L4.08859 4.21569Z"/></svg>'
  };
  // Only explicit, dated user corrections may supersede an older local status.
  // Merge the user's full record first; never seed a partial project override
  // that could discard unknown notes, dates, cycle or archive preferences.
  function mergePersonalState(...states) {
    const merged = Model.merge(...states);
    for (const p of liveData.projects) {
      const correction = p.statusCorrection, saved = merged.projects[p.id];
      if (!correction || !saved?.status || correction.status !== p.status ||
          !Object.hasOwn(labels, correction.status) || !p.sources.includes(correction.sourceId) ||
          !liveData.sources.some(s => s.id === correction.sourceId && s.kind === 'User confirmation')) continue;
      const confirmedAt = Date.parse(correction.confirmedAt);
      if (!Number.isFinite(confirmedAt) || confirmedAt > Date.now() ||
          Date.parse(saved.updatedAt) >= confirmedAt || saved.status === correction.status) continue;
      merged.projects[p.id] = {...saved, status: correction.status, updatedAt: correction.confirmedAt};
    }
    return merged;
  }
  let state = Model.empty(), storageFailure = '', toastTimer;
  let panelView = null, panelHistory = [], panelOrigin = null, panelTrigger = null;
  let activePage = 'work';
  let draggingProject = null;
  let draggingTask = null;
  try {
    state = mergePersonalState(state, JSON.parse(document.getElementById('initial-state').textContent));
  } catch { storageFailure = '随页状态无效；请导入有效备份。'; }
  try {
    const cached = localStorage.getItem(key);
    if (cached) state = mergePersonalState(state, JSON.parse(cached));
  } catch { storageFailure = '浏览器存储不可用或已损坏；请保存 HTML 副本备份。'; }
  state = Model.observeCompleted(state, Model.localDate());
  let liveState = state, viewingDate = null, viewingSource = false, activeDay = Model.localDate(), dayTimer;
  let archive = History.empty(), historyFailure = '', historyLoaded = false, historyWrite = Promise.resolve();
  try { archive = History.validate(JSON.parse(document.getElementById('initial-history').textContent)); }
  catch { historyFailure = '随页历史无效；原数据未覆盖，请恢复有效备份。'; }
  const historyStore = History.store(window.indexedDB);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const original = preserve => preserve ? ' data-i18n-original data-i18n-preserve' : '';
  const json = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  function allProjects() {
    const sourceIds = new Set(data.projects.map(p => p.id));
    return [...data.projects, ...Object.values(state.customProjects)
      .filter(p => !sourceIds.has(p.id)).map(p => ({
        ...p, personal: true, startDate: p.startDate || null,
        status: 'unknown', reply: 'unknown', summary: '', next: p.description || '',
        updated: Model.localDate(new Date(p.updatedAt)),
        signoff: '未确认', shipment: '未确认',
        statusBasis: '个人项目；执行 / 回复记录不代表外部确认。',
        replyBasis: '', sources: [], waiting: [], reviewIds: [],
        presentation: {description: p.description || ''}
      }))];
  }
  const project = id => allProjects().find(p => p.id === id);
  const activeProjects = () => allProjects().filter(p => !Model.isArchivedProject(p, state));
  const dateLabel = value => value ? value.slice(5).replace('-', '/') : '开始时间待补';
  const localToday = () => viewingDate || Model.localDate();
  // Greeting follows the configured calendar, not the source snapshot or a network clock.
  const greetings = [
    'A little room to dream!',
    'Fresh week, fresh ideas!',
    'Let’s make something good!',
    'Halfway there!',
    'Good ideas ahead!',
    'Happy Friday!',
    'Take it slow!'
  ];
  function updateGreeting() {
    const today = localToday();
    const date = document.getElementById('greeting-date');
    if (!date) return;
    const isUpdates = activePage === 'updates';
    // Share the home header hierarchy, but never substitute today for a source date.
    const headerDate = isUpdates ? data.snapshotDate : today;
    date.setAttribute('datetime', headerDate);
    date.innerHTML = `<time datetime="${esc(headerDate)}">${esc(headerDate.replaceAll('-', '.'))}</time>` +
      (isUpdates ? '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '');
    date.dataset.action = isUpdates ? 'updates-history' : 'history';
    date.classList.toggle('updates-date-toggle', isUpdates);
    date.setAttribute('aria-controls', isUpdates ? 'updates-date-menu' : 'detail');
    date.setAttribute('aria-label', `${headerDate}，${isUpdates ? '切换动态日期' : '查看历史'}`);
    if (isUpdates) date.setAttribute('data-i18n-en-aria-label', `${headerDate}, choose an updates date`);
    else date.removeAttribute('data-i18n-en-aria-label');
    date.hidden = activePage === 'memory' || activePage === 'drafts';
    date.closest('.dateline-row').hidden = date.hidden;
    document.getElementById('memory-intro').hidden = activePage !== 'memory';
    app.querySelector('.topbar').classList.toggle('updates-topbar', activePage === 'updates');
    app.querySelector('.topbar').classList.toggle('memory-topbar', activePage === 'memory');
    app.querySelector('.topbar').classList.toggle('drafts-topbar', activePage === 'drafts');
    // Source/issue dates belong to the displayed content, not this calendar.
    const titles = {memory:'Product memory', updates:'Daily updates', drafts:'Ready to share', radar:'Product radar'};
    const title = titles[activePage] || greetings[new Date(`${today}T12:00:00Z`).getUTCDay()];
    const contentDate = activePage === 'radar' ? currentRadarIssue()?.asOf : null;
    document.getElementById('greeting').innerHTML = esc(title) +
      (contentDate ? ` · <time datetime="${esc(contentDate)}">${esc(dateLabel(contentDate))}</time>` : '');
    closeUpdatesHistory();
  }
  function queueHistorySave() {
    if (!historyLoaded || historyFailure) return;
    historyWrite = historyWrite.then(async () => {
      const saved = await historyStore.save(archive);
      archive = History.merge(saved, archive);
    }).catch(() => {
      historyFailure = '历史未能保存到本机；请保存 HTML 副本或导出 JSON，已有历史不会被删除。';
      updateSaveLabel();
    });
    window.WorkboardHistorySaved = historyWrite;
  }
  function captureHistory() {
    if (viewingDate) return;
    liveState = state;
    const next = History.capture(archive, liveData, liveState, new Date().toISOString(), builtAt);
    if (next !== archive) {
      archive = next;
      queueHistorySave();
    }
  }
  function applyReferenceTheme() {
    // Preserve the Cowork visual identity. Color mode is an independent display
    // preference managed before paint; midnight must not reset a manual choice.
    document.documentElement.dataset.theme = 'cowork';
  }
  function checkDay() {
    clearTimeout(dayTimer);
    const today = Model.localDate();
    applyReferenceTheme(); // Attribute only: leave open editors and personal state alone.
    if (today !== activeDay) {
      activeDay = today;
      if (!viewingDate) {
        updateGreeting();
        renderTasks(); // Do not replace an open note/draft editor at midnight.
        captureHistory();
      }
    }
    const nextMidnight = Date.parse(`${today}T00:00:00+08:00`) + 86400000;
    dayTimer = setTimeout(checkDay, Math.max(1000, nextMidnight - Date.now() + 100));
  }
  function lockHistoryControls() {
    if (!viewingDate) return;
    for (const root of [app, panel]) {
      root.querySelectorAll('input, select, textarea, [data-reorder-project], .task-reorder').forEach(el => {
        el.disabled = true;
        el.removeAttribute('draggable');
      });
      root.querySelectorAll('button').forEach(button => {
        if (!historyNavigation(button)) button.disabled = true;
      });
    }
  }
  function historyNavigation(button) {
    const ds = button.dataset;
    return ds.project || ds.plan || ds.draft || ds.update || ds.radar || ds.radarIssue ||
      ds.memoryTopic || ds.memoryEvent || ds.memoryIndex || ds.memoryProject || ds.memoryEntry || Object.hasOwn(ds, 'memoryCycle') || ds.page || ds.historyDay || ds.locale || ds.themeToggle ||
      ['history', 'updates-history', 'return-live', 'close', 'back', 'drafts', 'coverage'].includes(ds.action);
  }
  function historyDates() {
    const days = History.dates(archive);
    return days.map(day => {
        const personal = archive.days[day], source = archive.sourceDays?.[day];
        const separateSource = personal && source && personal.sourceId !== source.sourceId;
        return `<button class="history-date" data-history-day="${day}" aria-pressed="${viewingDate === day && viewingSource === !personal}">
          <span>${day.replaceAll('-', '.')}</span><small>${personal ? `个人记录 · ${new Intl.DateTimeFormat('zh-CN', {timeZone:data.timezone, hour:'2-digit', minute:'2-digit'}).format(new Date(personal.capturedAt))}` : '资料快照 · 不含当天勾选记录'}</small>
        </button>${separateSource ? `<button class="text history-date" data-history-day="${day}" data-history-kind="source" aria-pressed="${viewingDate === day && viewingSource}"><span>${day.replaceAll('-', '.')} · 资料快照</span><small>不含当天勾选记录</small></button>` : ''}`;
      }).join('') || '<p class="help">还没有历史记录。</p>';
  }
  function showHistory() {
    openPanel('历史记录', `<section class="history-dates">
      <p class="help">${historyFailure || (historyLoaded ? '资料快照随文件保存；个人记录保留当天实际保存的勾选与修改。' : '正在读取本地个人记录…')}</p>
      ${historyDates()}
      </section>`, {kind:'history'});
  }
  function closeUpdatesHistory(restoreFocus = false) {
    const menu = app.querySelector('#updates-date-menu');
    if (menu) menu.hidden = true;
    const trigger = app.querySelector('[data-action="updates-history"]');
    trigger?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger?.focus({preventScroll:true});
  }
  function renderUpdatesHistory() {
    const menu = app.querySelector('#updates-date-menu');
    if (!menu || menu.hidden) return;
    const focused = menu.contains(document.activeElement) ? document.activeElement.dataset : null;
    menu.innerHTML = `${historyFailure || !historyLoaded ? `<p class="help">${esc(historyFailure || '正在读取本地个人记录…')}</p>` : ''}
      ${viewingDate ? '<button class="text history-date" data-action="return-live">返回今天</button>' : ''}
      <div class="history-dates">${historyDates()}</div>`;
    lockHistoryControls();
    if (focused) {
      const selector = focused.historyDay
        ? `[data-history-day="${focused.historyDay}"]${focused.historyKind ? '[data-history-kind="source"]' : ':not([data-history-kind])'}`
        : '[data-action="return-live"]';
      menu.querySelector(selector)?.focus({preventScroll:true});
    }
  }
  function toggleUpdatesHistory() {
    const menu = app.querySelector('#updates-date-menu');
    if (!menu) return;
    if (!menu.hidden) { closeUpdatesHistory(true); return; }
    closePanel();
    if (!viewingDate) captureHistory();
    menu.hidden = false;
    app.querySelector('[data-action="updates-history"]').setAttribute('aria-expanded', 'true');
    renderUpdatesHistory();
    (menu.querySelector('[aria-pressed="true"]') || menu.querySelector('button'))?.focus({preventScroll:true});
  }
  function viewHistory(day, kind) {
    if (!archive.days[day] && !archive.sourceDays?.[day]) return;
    if (!viewingDate) { captureHistory(); liveState = state; }
    const snapshot = History.restore(archive, day, kind);
    closePanel();
    data = snapshot.data;
    state = snapshot.state;
    viewingDate = day;
    viewingSource = snapshot.sourceOnly;
    render();
    app.querySelector('[data-action="return-live"]').focus({preventScroll: true});
  }
  function returnLive() {
    closePanel();
    viewingDate = null;
    viewingSource = false;
    data = liveData;
    state = liveState;
    try {
      const cached = localStorage.getItem(key);
      if (cached) state = mergePersonalState(state, JSON.parse(cached));
    } catch { /* Keep the in-memory live state; do not merge history into it. */ }
    state = Model.observeCompleted(state, Model.localDate());
    activeDay = Model.localDate();
    captureHistory();
    render();
    app.querySelector(activePage === 'updates' ? '[data-action="updates-history"]' : '#greeting-date')?.focus({preventScroll: true});
  }
  const sourceLink = source => {
    try {
      const url = new URL(source.url);
      return ['https:', 'file:'].includes(url.protocol) ? esc(url.href) : '';
    } catch { return ''; }
  };
  function notify(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    window.WorkboardI18n?.apply(toast);
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 3600);
  }
  function persist() {
    if (viewingDate) return false;
    liveState = state;
    captureHistory();
    if (storageFailure) return false; // Never overwrite a damaged previous cache.
    try {
      // Merge other tabs before saving. Imports use per-record timestamps as well.
      const cached = localStorage.getItem(key);
      if (cached) state = mergePersonalState(JSON.parse(cached), state);
      localStorage.setItem(key, JSON.stringify(Model.validate(state)));
      captureHistory();
      return true;
    } catch {
      storageFailure = '本次修改只在内存中；请保存 HTML 副本或导出 JSON。';
      notify(storageFailure);
      return false;
    }
  }
  function patch(group, id, change) {
    if (viewingDate) return;
    checkDay();
    if (!storageFailure) {
      try {
        const cached = localStorage.getItem(key);
        if (cached) state = mergePersonalState(state, JSON.parse(cached));
      } catch { storageFailure = '浏览器状态无法读取；请保存 HTML 副本。'; }
    }
    const previous = state[group][id] || (group === 'drafts' ? {body: data.drafts.find(d => d.id === id)?.body || ''} : {});
    // Resolve a partial choice against the latest merged state, not stale controls.
    const resolved = typeof change === 'function' ? change(previous) : change;
    if (!resolved) return false;
    const revisionTime = Math.max(Date.now(), (Date.parse(previous.updatedAt) || 0) + 1);
    state[group][id] = {...previous, ...resolved, updatedAt: new Date(revisionTime).toISOString()};
    persist();
    updateSaveLabel();
    return true;
  }
  function updateSaveLabel() {
    const el = document.getElementById('save-status');
    if (el) {
      el.textContent = storageFailure ? '未持久保存 · 请导出副本' : historyFailure ? '历史未持久保存 · 请导出副本' : '本机保存';
      el.title = storageFailure || historyFailure || '保存在当前浏览器；换浏览器/设备请导出、导入备份。';
      el.classList.toggle('stale', Boolean(storageFailure || historyFailure));
      el.hidden = !storageFailure && !historyFailure;
    }
  }
  function allTasks() {
    return [...data.tasks, ...Object.values(state.customTasks).map(t => ({
      ...t, personal: true, reason: '你添加的个人事项。', basis: '个人计划', suggested: false, sources: []
    }))].map(t => ({...t, ...state.tasks[t.id]})).map(t => ({...t, title: Work.title(t, data)}));
  }
  function taskFeature(task) {
    const p = project(task.projectId);
    if (p) return {key: `project:${p.id}`, name: p.taskLabel || p.name, personal: p.personal};
    if (task.featureKey && task.featureName) return {key: `feature:${task.featureKey}`, name: task.featureName};
    return null;
  }
  function taskReorderHandle(kind, id, label, personal = false) {
    if (viewingDate) return '';
    return `<button class="task-reorder" type="button" draggable="true" data-reorder-${kind}="${esc(id)}" aria-label="调整 ${esc(label)} 的顺序"${personal ? ` data-i18n-en-aria-label="Reorder ${esc(label)}"` : ''} aria-describedby="task-sort-help" title="${kind === 'task' ? '组内拖动排序' : '拖动卡片排序'}，或聚焦后按 ↑ / ↓">${reorderIcon}</button>`;
  }
  function taskCard(task, {nested = false, label = task.title, reorder = false, groupKey = ''} = {}) {
    const isSuggested = task.suggested && !task.accepted && !task.done;
    const meta = taskMeta(task);
    const tag = nested ? 'li' : 'article', heading = nested ? 'h4' : 'h3';
    return `<${tag} class="${nested ? 'task task-point' : 'card task'} ${task.done ? 'done' : ''}" data-task-id="${esc(task.id)}"${groupKey ? ` data-sort-task-group="${esc(groupKey)}"` : ''}>
      <div class="task-heading">
        ${viewingSource ? '' : `<input class="task-check" type="checkbox" data-check="${esc(task.id)}" ${task.done ? 'checked' : ''} aria-label="${esc(taskKind(task).done)}：${esc(task.title)}"${task.personal ? ` data-i18n-en-aria-label="${esc(window.WorkboardI18n.english(taskKind(task).done))}: ${esc(task.title)}"` : ''}>`}
        <${heading}><button class="card-open"${original(task.personal)} data-plan="${esc(task.id)}" aria-label="${esc(task.title)}" aria-controls="detail" aria-expanded="false">${esc(label)}</button></${heading}>
        ${reorder ? taskReorderHandle(nested ? 'task' : 'task-group', nested ? task.id : groupKey, label, task.personal) : ''}
      </div>
      ${meta || isSuggested ? `<div class="task-body" ${task.done ? 'hidden' : ''}>
        ${meta ? `<p class="task-meta">${meta}</p>` : ''}
        ${isSuggested ? `<div class="task-actions"><button class="small" data-accept="${esc(task.id)}">加入今天</button></div>` : ''}
      </div>` : ''}
    </${tag}>`;
  }
  function taskGroups(tasks) {
    const groups = new Map();
    for (const task of tasks) {
      // Shared tasks live once, under the primary project; related projects stay in detail.
      const feature = taskFeature(task);
      const key = feature?.key || `task:${task.id}`;
      if (!groups.has(key)) groups.set(key, {key, feature, tasks: []});
      groups.get(key).tasks.push(task);
    }
    return [...groups.values()];
  }
  function taskActionLabel(task, feature) {
    const p = project(task.projectId);
    const names = [...new Set([feature.name, p?.name, p?.taskLabel].filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    // Shorten only the list projection, including personal tasks. Keep the full
    // saved title and detail/accessible label; never strip a different feature.
    for (const name of names) {
      const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const match = task.title.match(new RegExp(`^${escaped}(?:\\s+[-—–]\\s*|\\s*[:：]\\s*)(\\S[\\s\\S]*)$`, 'i'));
      if (match) return match[1];
    }
    return task.title;
  }
  function groupedTasks(tasks, reorder = false) {
    return taskGroups(tasks).map(group => {
      // An unassigned action has no project heading; never invent a project for it.
      if (!group.feature) return taskCard(group.tasks[0], {reorder, groupKey: reorder ? group.key : ''});
      return `<article class="card project-tasks" data-task-group="${esc(group.feature.key)}"${reorder ? ` data-sort-task-group="${esc(group.key)}"` : ''}>
        <h3 class="task-group-heading"><span data-i18n-preserve>${esc(group.feature.name)}</span>${reorder ? taskReorderHandle('task-group', group.key, group.feature.name, group.feature.personal) : ''}</h3>
        <ul class="task-points-list">${group.tasks.map(t => {
          return taskCard(t, {nested: true, reorder, label: taskActionLabel(t, group.feature)});
        }).join('')}</ul></article>`;
    }).join('<div class="task-divider" aria-hidden="true"></div>');
  }
  function activeTasks() {
    const today = localToday();
    return Model.sortTasks(Work.current(allTasks(), data, state, today), state, byUrgency);
  }
  function taskMeta(task) {
    if (task.done) return '';
    const waiting = task.presentation?.waiting;
    // A reply request, name mention or historical note is not a waiting status.
    const currentWaiting = waiting?.label && task.sourceDisposition?.status === 'waiting' &&
      waiting.basis === task.sourceDisposition.reason &&
      task.sourceDisposition.sourceIds?.includes(waiting.sourceId) && task.sources?.includes(waiting.sourceId);
    const followUp = task.presentation?.followUp;
    // Collaboration is not "waiting for a reply". Only show a curated counterpart
    // whose exact task/disposition basis and saved original evidence still match.
    const currentFollowUp = followUp?.label &&
      ['open', 'waiting'].includes(task.sourceDisposition?.status) &&
      followUp.basis === task.reason && followUp.dispositionBasis === task.sourceDisposition.reason &&
      task.sources?.includes(followUp.sourceId) && Boolean(followUp.evidenceBasis) &&
      data.sources.some(s => s.id === followUp.sourceId && s.excerpt === followUp.evidenceBasis);
    const deadline = task.deadline;
    const due = deadline?.date && Model.date(deadline.date) ? dateLabel(deadline.date) : '';
    const dueTime = due && /^([01]\d|2[0-3]):[0-5]\d$/.test(deadline.time || '') ? ` ${deadline.time}` : '';
    const dueZone = dueTime && deadline.timezone && deadline.timezone !== data.timezone ? ` (${deadline.timezone})` : '';
    return [
      currentWaiting ? `<span class="task-waiting">${esc(waiting.label)}</span>` : '',
      currentFollowUp && (!currentWaiting || followUp.label !== waiting.label) ? `<span class="task-follow-up">${esc(followUp.label)}</span>` : '',
      due ? `<span class="task-due">截止 ${esc(due + dueTime + dueZone)}</span>` : ''
    ].filter(Boolean).join('');
  }
  function renderTasks() {
    endTaskDrag();
    const today = localToday();
    const tasks = allTasks().filter(t => Work.actionable(t, data, state) && !Model.isArchivedTask(t, today));
    // Completion never changes a task's lane or position. Scheduling is explicit.
    const active = activeTasks();
    const suggestions = tasks.filter(t => t.suggested && !t.accepted && t.plannedDate <= today);
    const future = tasks.filter(t => t.plannedDate > today).sort((a,b) => a.plannedDate.localeCompare(b.plannedDate));
    // Source-retired tasks stay in history; only personal deferrals belong here.
    const hidden = allTasks().filter(t => t.hidden && state.tasks[t.id]?.hidden === true);
    const waiting = allTasks().filter(t => !taskProjectIds(t).length && !t.done && !t.hidden &&
      Work.record(t, data)?.disposition === 'waiting' && !Work.actionable(t, data, state));
    document.getElementById('tasks').innerHTML = `
      <div class="active-tasks">${active.length ? groupedTasks(active, true) : !suggestions.length ? '<div class="empty">今天暂无待办</div>' : ''}</div>
      ${suggestions.length ? `<section class="suggested-tasks" aria-label="建议跟进"><div class="group-label">建议跟进 <span>${suggestions.filter(t => !t.done).length}</span></div>${groupedTasks(suggestions)}</section>` : ''}
      ${future.length ? `<details class="future"><summary>接下来几天 · ${future.filter(t => !t.done).length}</summary>${groupedTasks(future)}</details>` : ''}
      ${waiting.length ? `<details class="future"><summary>等待他人</summary>${waiting.map(t =>
        `<div class="source"><button class="text" data-plan="${esc(t.id)}">${esc(t.title)}</button><p class="help">${esc(Work.record(t,data).rationale)}</p></div>`).join('')}</details>` : ''}
      ${hidden.length ? `<details class="future"><summary>暂不处理 · ${hidden.length}</summary>${hidden.map(t => `<div class="source"><span${original(t.personal)}>${esc(t.title)}</span> <button class="small" data-restore="${esc(t.id)}">恢复</button></div>`).join('')}</details>` : ''}`;
    syncSelection();
    lockHistoryControls();
  }
  function projectStatus(p) {
    const override = state.projects[p.id] || {};
    const status = Model.projectStatus(p, state);
    const basis = override.status ? 'Personal project status' :
      `${p.statusUnverified ? 'Source status not confirmed. ' : ''}${p.statusBasis || 'Project status'}`;
    return `<span class="badge project-status ${Model.statusTone(status)}" data-lifecycle="${esc(status)}" data-i18n-original title="${esc(basis)}">${esc(labels[status] || '—')}</span>`;
  }
  const standardCycles = ['C6', 'C5', 'C4', 'C3', 'C2', 'C1'];
  const cycleValues = value => [...new Set((value || '').split(/\s*[/,，、;；]\s*/).map(v => v.trim()).filter(Boolean))];
  const orderedCycles = Model.orderedCycles;
  function cycleChoice(value, selected) {
    return `<label class="cycle-choice"><input type="checkbox" data-cycle-option value="${esc(value)}"${selected ? ' checked' : ''}><span data-i18n-original>${esc(value)}</span></label>`;
  }
  function cyclePicker(value, projectId = '') {
    const selected = cycleValues(value);
    return `<fieldset class="field full cycle-picker" data-cycle-picker data-id="${esc(projectId)}">
      <legend><span data-i18n-original>Cycle</span> <span class="help">可多选</span></legend>
      <div class="cycle-choices">${orderedCycles([...standardCycles, ...selected]).map(v => cycleChoice(v, selected.includes(v))).join('')}</div>
    </fieldset>`;
  }
  function syncCyclePicker(picker, value) {
    const selected = cycleValues(value);
    const existing = new Set([...picker.querySelectorAll('[data-cycle-option]')].map(input => input.value));
    const order = orderedCycles([...existing, ...selected]);
    for (const v of selected) {
      if (existing.has(v)) continue;
      const next = [...picker.querySelectorAll('[data-cycle-option]')]
        .find(input => order.indexOf(input.value) > order.indexOf(v));
      // Insert new labels in order without replacing/moving the focused input.
      if (next) next.closest('.cycle-choice').insertAdjacentHTML('beforebegin', cycleChoice(v, true));
      else picker.querySelector('.cycle-choices').insertAdjacentHTML('beforeend', cycleChoice(v, true));
    }
    picker.querySelectorAll('[data-cycle-option]').forEach(input => { input.checked = selected.includes(input.value); });
  }
  function projectCycles(p) {
    const cycle = Model.projectCycle(p, state);
    const cycleBasis = state.projects[p.id] && 'cycle' in state.projects[p.id] ? '你设置的 Cycle' :
      p.personal ? '你填写的 Cycle' : p.cycleBasis || '所属迭代周期，不等同于上线或批准';
    // Separate presentation only; keep the saved cycle label and overrides intact.
    const cycles = orderedCycles(cycleValues(cycle));
    return cycles.map(value => `<span class="badge project-cycle" data-i18n-original title="${esc(cycleBasis)}">${esc(value)}</span>`).join('');
  }
  function projectLifecycle(p, {editorOpen = false} = {}) {
    const archived = Model.isArchivedProject(p, state);
    const cycles = projectCycles(p);
    return `${cycles || archived ? `<div class="card-date project-cycles">${cycles}${archived ? '<span class="archive-label">已归档</span>' : ''}</div>` : ''}
      <div class="project-detail-actions">
      <button class="project-edit-action" type="button" data-edit-project="${esc(p.id)}" aria-controls="project-record-editor" aria-expanded="${editorOpen}" title="更新项目状态" data-i18n-en-title="Update project status" aria-label="更新项目状态" data-i18n-en-aria-label="Update project status">${projectEditIcon}</button>
      ${archived
        ? `<button class="text" type="button" data-restore-project="${esc(p.id)}">恢复到 Ongoing</button>`
        : `<span class="project-archive-slot"><button class="project-archive-action" type="button" data-archive-project="${esc(p.id)}" data-i18n-original title="Archive" aria-label="Archive: ${esc(p.name)}">${archiveIcon}</button></span>`}</div>`;
  }
  function projectCard(p, archived = false) {
    const compact = p.presentation?.cardProgress;
    // A later source summary invalidates its old compact projection automatically.
    const progress = compact?.text && compact.basis === p.summary ? compact.text : p.summary;
    return `<article class="card project-tile" data-project-id="${esc(p.id)}"><div class="card-body">
      <div class="project-card-status">${projectStatus(p)}</div>
      <div class="project-card-meta">
        <div class="project-head"><h3><button class="card-open" data-i18n-preserve data-project="${esc(p.id)}" aria-controls="detail" aria-expanded="false">${esc(p.name)}</button></h3></div>
        ${archived ? `<button class="project-restore" type="button" data-restore-project="${esc(p.id)}" data-i18n-original title="Move to ongoing" aria-label="Move to ongoing: ${esc(p.name)}">${unarchiveIcon}</button>` : `<button class="project-reorder" type="button" draggable="true" data-reorder-project="${esc(p.id)}" aria-label="调整 ${esc(p.name)} 的顺序" aria-describedby="project-sort-help" title="拖动排序，或聚焦后按 ↑ / ↓">
          ${reorderIcon}
        </button>`}
      </div>
      ${progress ? `<p class="project-current"${original(p.personal)}>${esc(progress)}</p>` : ''}
    </div></article>`;
  }
  function renderProjects() {
    endProjectDrag();
    const ordered = Model.sortProjects(allProjects(), state);
    document.getElementById('projects').innerHTML = ordered.filter(p => !Model.isArchivedProject(p, state))
      .map(p => projectCard(p)).join('') || '<p class="help">Ongoing 暂无项目，可添加项目或从 Archive 恢复。</p>';
    const archived = ordered.filter(p => Model.isArchivedProject(p, state));
    document.getElementById('archived-projects').innerHTML = archived.map(p => projectCard(p, true)).join('') ||
      '<p class="help">暂无归档项目</p>';
    document.getElementById('archive-count').textContent = archived.length;
    const status = panel.querySelector('[data-project-status]');
    if (status) status.innerHTML = projectStatus(project(status.dataset.projectStatus));
    const lifecycle = panel.querySelector('[data-project-lifecycle]');
    if (lifecycle) lifecycle.innerHTML = projectLifecycle(project(lifecycle.dataset.projectLifecycle),
      {editorOpen: panel.querySelector('#project-record-editor')?.hidden === false});
    syncSelection();
    lockHistoryControls();
  }
  function render() {
    app.innerHTML = `<div class="app-frame">
      <nav class="side-menu" aria-label="Workboard navigation">
        <span class="nav-name">Workboard</span>
        <button class="nav-item" data-page="work" aria-controls="work-view">${navIcon('work')}<span>My work</span></button>
        <button class="nav-item" data-page="updates" aria-controls="updates-view">${navIcon('updates')}<span>Daily updates</span></button>
        <button class="nav-item" data-page="memory" aria-controls="memory-view">${navIcon('memory')}<span>Product memory</span></button>
        <button class="nav-item" data-page="drafts" data-action="drafts" aria-controls="drafts-view" aria-label="Ready to share · ${activeDrafts().length} drafts">${navIcon('drafts')}<span>Ready to share</span><span class="draft-count">${activeDrafts().length}</span></button>
        <span class="nav-divider" aria-hidden="true"></span>
        <button class="nav-item" data-page="radar" aria-controls="radar-view">${navIcon('radar')}<span>Product radar</span></button>
      <button class="text" type="button" data-action="coverage" aria-controls="detail" aria-expanded="false">Data / backup</button>
      <div class="language-switch" role="group" aria-label="显示设置" data-i18n-en-aria-label="Display preferences"><button type="button" data-locale="en" lang="en" aria-label="Switch to English" aria-pressed="false">EN</button><button type="button" data-locale="zh-CN" lang="zh-CN" aria-label="切换为中文" aria-pressed="true">CN</button>${window.WorkboardTheme?.toggleMarkup || ''}</div>
      </nav><div class="shell">
      <header>
        <div class="topbar"><div class="dateline-row"><button class="text dateline" id="greeting-date" type="button" data-action="history" aria-controls="detail" aria-expanded="false"></button><div id="updates-date-menu" class="updates-date-menu" role="group" aria-label="动态日期" data-i18n-en-aria-label="Updates dates" hidden></div></div><div class="greeting-row"><h1 id="greeting" lang="en" tabindex="-1"></h1><p class="memory-intro" id="memory-intro" lang="en" data-i18n-original hidden>Project context, progress, and decisions.</p></div>
        </div>
        ${viewingDate ? `<div class="history-mode"><span>${esc(viewingDate.replaceAll('-', '.'))} · ${viewingSource ? '资料快照（只读） · 不含当天勾选记录' : '历史只读'}</span><button class="text" data-action="return-live">返回今天</button></div>` : ''}
        <p class="saved stale" id="save-status" role="status" hidden></p>
      </header>
      <main>
      <section class="board" id="work-view" aria-label="My work">
        <section class="column" aria-labelledby="today-heading"><div class="column-head today-head"><h2 id="today-heading" data-i18n-preserve>To-do</h2><button class="text heading-add" type="button" data-action="add-task" ${viewingDate ? 'hidden' : ''} aria-label="添加 to-do" title="添加 to-do" aria-controls="detail" aria-expanded="false">${addIcon}</button></div><p class="sr-only" id="task-sort-help">拖动手柄调整卡片顺序，组内手柄调整各条待办。也可聚焦手柄后按上、下方向键。顺序保存在本机，不改变项目归属或勾选状态。</p><div id="tasks"></div></section>
        <section class="column projects-column" aria-labelledby="projects-heading"><div class="column-head projects-head"><h2 id="projects-heading" data-i18n-preserve>Ongoing</h2><button class="text heading-add" type="button" data-action="add-project" ${viewingDate ? 'hidden' : ''} aria-label="添加项目" title="添加项目" aria-controls="detail" aria-expanded="false">${addIcon}</button></div><p class="sr-only" id="project-sort-help">拖动手柄上下排序，或聚焦手柄后按上、下方向键。顺序保存在本机。</p><div id="projects"></div>
          <details class="project-archive" id="project-archive"><summary>Archive <span class="count" id="archive-count">0</span></summary><div id="archived-projects"></div></details>
        </section>
      </section>
      <section id="updates-view" aria-labelledby="greeting" hidden></section>
      <section id="memory-view" aria-labelledby="greeting" hidden></section>
      <section id="radar-view" aria-labelledby="greeting" hidden></section>
      <section id="drafts-view" aria-labelledby="greeting" hidden></section>
      </main>
    </div></div>`;
    updateGreeting();
    renderTasks();
    renderProjects();
    renderPage();
    updateSaveLabel();
    app.classList.toggle('history-readonly', Boolean(viewingDate));
    lockHistoryControls();
  }
  function renderPage() {
    updateGreeting();
    for (const name of ['work', 'memory', 'updates', 'radar', 'drafts']) {
      app.querySelector(`#${name === 'drafts' ? 'drafts' : name}-view`).hidden = name !== activePage;
      const control = app.querySelector(`[data-page="${name}"]`);
      if (name === activePage) control.setAttribute('aria-current', 'page');
      else control.removeAttribute('aria-current');
    }
    if (activePage === 'updates') renderUpdates();
    if (activePage === 'radar') renderRadar();
    if (activePage === 'drafts') renderDrafts();
    if (activePage === 'memory') renderMemory();
    app.querySelector('.topbar').hidden = false;
    syncClock();
    lockHistoryControls();
  }
  function syncClock() {
    window.WorkboardClock?.sync(app.querySelector('.shell > header'),
      ['work', 'updates', 'memory', 'radar'].includes(activePage) && !panelView && !viewingDate);
    window.WorkboardTheme?.sync();
  }
  function switchPage(name) {
    if (!['work', 'memory', 'updates', 'radar', 'drafts'].includes(name)) return;
    closePanel();
    activePage = name;
    renderPage();
    app.querySelector(`[data-page="${name}"]`)?.focus({preventScroll:true});
  }
  function renderMemory() {
    // Keep the list in place; details belong to the existing non-modal rail.
    // Always use the selected source snapshot, never inject live topics into history.
    const projects = Model.sortProjects(allProjects(), state);
    memoryCycleFilter = Memory.cycleIndex(data, projects, state, memoryCycleFilter).active;
    const archivedIds = projects.filter(p => Model.isArchivedProject(p, state)).map(p => p.id);
    document.getElementById('memory-view').innerHTML = Memory.renderIndex(data, archivedIds, projects,
        viewingDate ? {} : window.WorkboardMemoryThumbnails || {},
        window.WorkboardPeopleAvatars || {}, state, memoryCycleFilter);
    syncSelection();
  }
  function selectMemoryCycle(value) {
    const filtered = Memory.cycleIndex(data, allProjects(), state, value);
    if (filtered.active !== value || value === memoryCycleFilter) return;
    memoryCycleFilter = value;
    const openMemory = [panelView, ...panelHistory.slice().reverse()].find(view => view?.kind === 'memory');
    if (openMemory && !filtered.projects.some(p => p.id === openMemory.id)) closePanel();
    renderMemory();
    // Re-rendering the cards must not lose the clicked/keyboard-focused filter.
    [...app.querySelectorAll('[data-memory-cycle]')]
      .find(button => button.dataset.memoryCycle === memoryCycleFilter)?.focus({preventScroll:true});
  }
  function renderMemoryProject(p) {
    // Reuse saved records without inventing a topic, milestone or decision.
    const related = Memory.forProject(data, p.id);
    const dependencies = p.presentation?.dependencies?.map(item => item.text) ?? p.waiting;
    return `<article class="memory-topic">
        ${Memory.renderMetrics(data, p.id)}
        ${related.length ? `<div class="memory-index">${related.map(t => `<article class="memory-topic-card">
          <h3><button class="text" data-memory-topic="${esc(t.id)}">${esc(t.title)}</button></h3>
          <p>${esc(t.overview.current.text)}</p></article>`).join('')}</div>` : ''}
        <section class="memory-overview" aria-label="Overview">
          <h3>Overview</h3>
          <div class="memory-overview-row">
          ${p.presentation?.description ? `<p${original(p.personal)}>${esc(p.presentation.description)}</p>` : ''}
          ${p.summary ? `<p>${esc(p.summary)}</p>` : ''}
          <h4>Next steps</h4>${projectNext(p)}
          ${dependencies?.length ? `<h4 data-i18n-original>Dependencies & open questions</h4><ul>${dependencies.map(text => `<li>${esc(text)}</li>`).join('')}</ul>` : ''}
          </div>
        </section>
        ${window.WorkboardReviews.render(p, data, {summaryShown: true})}
        <section class="memory-resources"><h3 data-i18n-original>Related materials</h3>${window.WorkboardResources.render(p, data)}</section>
        ${state.projects[p.id]?.note ? `<section class="memory-note"><h3 data-i18n-original>My notes</h3><p data-i18n-preserve>${esc(state.projects[p.id].note)}</p></section>` : ''}
      </article>`;
  }
  function showMemoryIndex(restoreFocus = false) {
    const previous = memoryProjectId || Memory.topics(data).find(t => t.id === memoryTopicId)?.relatedProjectIds[0];
    memoryTopicId = null;
    memoryProjectId = null;
    switchPage('memory');
    if (restoreFocus) {
      const target = [...document.querySelectorAll('#memory-view [data-memory-entry]')]
        .find(button => button.dataset.memoryEntry === previous) || document.getElementById('greeting');
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'nearest'});
    }
  }
  function showMemoryProject(projectId) {
    const p = project(projectId);
    if (!p) return;
    prepareMemoryPanel(projectId);
    memoryProjectId = projectId;
    const related = Memory.forProject(data, projectId);
    memoryTopicId = related.length === 1 ? related[0].id : null;
    openPanel(memoryTopicId ? related[0].title : p.name,
      memoryTopicId ? Memory.renderTopic(data, memoryTopicId, projectId, {showHeader:false, nextHTML:projectNext(p)}) : renderMemoryProject(p),
      {kind:'memory', id:projectId, topicId:memoryTopicId});
  }
  function prepareMemoryPanel(projectId) {
    if (activePage === 'memory') {
      if (memoryCycleFilter && !Memory.cycleIndex(data, allProjects(), state, memoryCycleFilter).projects.some(p => p.id === projectId)) {
        memoryCycleFilter = '';
        renderMemory();
      }
      return;
    }
    // A direct source/topic link must not open details for a filtered-out card.
    memoryCycleFilter = '';
    switchPage('memory');
    // An external citation may have come from a now-closed rail. Return focus to
    // the corresponding card rather than a detached control on another page.
    panelTrigger = [...app.querySelectorAll('[data-memory-entry]')]
      .find(button => button.dataset.memoryEntry === projectId) || app.querySelector('[data-page="memory"]');
  }
  function showMemory(topicId, eventId, selectedProjectId = memoryProjectId) {
    const topic = Memory.topics(data).find(t => t.id === topicId);
    if (!topic || (eventId && !topic.events.some(e => e.id === eventId))) return;
    const projectId = topic.relatedProjectIds.includes(selectedProjectId) ? selectedProjectId :
      topic.relatedProjectIds.length === 1 ? topic.relatedProjectIds[0] : null;
    prepareMemoryPanel(projectId);
    memoryProjectId = projectId;
    memoryTopicId = topicId;
    openPanel(topic.title, Memory.renderTopic(data, topicId, projectId, {showHeader:false, nextHTML: projectId ? projectNext(project(projectId)) : undefined}),
      {kind:'memory', id:projectId, topicId});
    if (eventId) {
      // Older evidence references resolve to their concise highlight, not a
      // hidden transcript. The canonical event itself remains in source data.
      const milestone = topic.milestones.find(m => m.eventIds.includes(eventId));
      const target = milestone && document.getElementById(`memory-milestone-${milestone.id}`);
      if (target) {
        target.setAttribute('tabindex', '-1');
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'nearest'});
      }
    }
  }
  const updateDate = value => new Intl.DateTimeFormat('zh-CN', {
    timeZone:data.timezone, month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false
  }).format(new Date(value));
  const updateSourceName = source => Updates.sourceName(source);
  function currentRadarIssue() {
    const issues = Radar.issuesForDate(radarData, localToday());
    return issues.find(issue => issue.id === radarIssueId) || issues[0];
  }
  function renderRadar() {
    const issues = Radar.issuesForDate(radarData, localToday()), issue = currentRadarIssue();
    if (activePage === 'radar') updateGreeting();
    app.querySelector('#radar-view').innerHTML = `
      ${issues.length > 1 ? `<details class="radar-archive"><summary>其他期次</summary><div class="panel-actions">${issues.map(entry =>
        `<button class="text" data-radar-issue="${esc(entry.id)}" aria-pressed="${entry.id === issue.id}">${esc(entry.asOf)} · ${esc(entry.title)}</button>`).join('')}</div></details>` : ''}
      ${issue ? Radar.renderIssue(issue) : `<p class="help">${esc(radarFailure || (viewingDate ? '截至这一天尚无研究期次，不把后来的研究补进历史。' : '还没有已保存的研究期次。'))}</p>`}`;
    syncSelection();
  }
  function showRadar(id) {
    const issue = currentRadarIssue(), item = issue?.items.find(entry => entry.id === id);
    if (!item) return;
    openPanel(item.title, Radar.renderDetail(issue, item), {kind:'radar', id},
      `<span class="help">Product radar · ${esc(issue.asOf)}</span>`);
  }
  function renderUpdates() {
    const items = [...(data.updates || [])].sort((a,b) =>
      Number(b.importance === 'important') - Number(a.importance === 'important') ||
      Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
    // Presentation groups only: keep the original kind, evidence and task IDs.
    // Kind alone cannot establish channel membership; reviews may be private chats.
    // Excluded chat events stay in saved evidence, not in Email & Figma.
    const groups = [
      {id:'channel', label:'Channel updates', items:items.filter(u =>
        Updates.isChannelUpdate(u, data.sources))},
      {id:'email-figma', label:'Email & Figma', items:items.filter(u =>
        ['email','figma'].includes(u.kind))}
    ];
    app.querySelector('#updates-view').innerHTML = `
      ${groups.map(group => {
        if (!group.items.length) return '';
        return `<section class="update-group update-group-card" data-update-group="${group.id}" aria-labelledby="updates-${group.id}-heading"><h3 id="updates-${group.id}-heading">${group.label}</h3><ul class="update-list">${group.items.map(u => {
          const primary = u.sources.map(id => data.sources.find(s => s.id === id)).find(s => {
            if (group.id === 'channel' && s?.kind !== 'Teams') return false;
            try { const url = new URL(s?.url); return url.protocol === 'https:' && !url.username && !url.password; }
            catch { return false; }
          });
          const url = primary ? sourceLink(primary) : '';
          const origin = updateSourceName(primary);
          const authors = Updates.authorNames(u).join('、');
          if (group.id === 'channel') return `<li class="update-item" data-update-id="${esc(u.id)}" data-update-kind="${esc(u.kind)}">
            <div class="update-channel">${url ? `<a class="update-channel-link" href="${url}" target="_blank" rel="noopener noreferrer" data-i18n-original title="${esc(u.title)}">${esc(origin)}</a>` : `<span>${esc(origin)}</span>`}</div>
            <p class="update-summary">${authors ? `<span class="update-authors" data-i18n-original>${esc(authors)} · </span>` : ''}<span>${esc(u.title)}。${esc(u.summary)}</span>${u.evidence === 'previously-verified' ? ' <span class="update-prior">（此前核实）</span>' : ''}</p>
          </li>`;
          return `<li class="update-item" data-update-kind="${esc(u.kind)}">
            ${authors ? `<span class="update-authors">${esc(authors)} · </span>` : ''}<button class="update-title" data-update="${esc(u.id)}" aria-controls="detail" aria-expanded="false" aria-label="${esc(origin)} · ${esc(u.title)}">${esc(origin)}</button><span>：${esc(u.title)}。${esc(u.summary)}</span>
            ${url ? `<a class="update-original" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${esc(u.title)} · ${esc(primary.label)}" title="${esc(primary.label)}">${primary.kind === 'Outlook' ? '原邮件' : '原文'}</a>` : '<span class="quiet">原文链接待补</span>'}
            ${u.evidence === 'previously-verified' ? '<span class="update-prior">（此前核实）</span>' : ''}
          </li>`;
        }).join('')}</ul></section>`;
      }).join('')}
      ${groups.some(group => group.items.length) ? '' : `<p class="help">${viewingDate && !items.length ? '这份历史快照未保存 Daily updates。' : '暂无已核实的动态；未读取的来源不代表没有更新。'}</p>`}`;
    syncSelection();
  }
  function showUpdate(id) {
    const item = data.updates?.find(u => u.id === id);
    if (!item) return;
    openPanel(item.title, `<section><p class="project-description">${esc(item.summary)}</p>
      ${item.whyItMatters ? `<p class="project-progress">${esc(item.whyItMatters)}</p>` : ''}
      ${item.details?.length ? `<ul>${item.details.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</section>
      ${item.projectIds.length || item.relatedTaskIds?.length ? `<section><h3>相关工作</h3><div class="panel-actions">
        ${item.projectIds.map(id => `<button class="text" data-project="${esc(id)}">${esc(project(id)?.name)}</button>`).join('')}
        ${(item.relatedTaskIds || []).map(id => `<button class="text" data-plan="${esc(id)}">${esc(data.tasks.find(t => t.id === id)?.title)}</button>`).join('')}
      </div></section>` : ''}
      <section><h3>原文与资料</h3>${sourceList(item.sources, {compact:true, namesOnly:true, disclosure:true, showImages:false})}</section>`,
      {kind:'update', id}, `<span class="help">${esc(updateDate(item.occurredAt))}${item.label ? ` · ${esc(item.label)}` : ''}</span>`);
  }
  function syncSelection() {
    layout.classList.toggle('memory-pane-open', activePage === 'memory' && Boolean(panelView));
    const memoryView = [panelView, ...panelHistory.slice().reverse()].find(view => view?.kind === 'memory');
    for (const button of app.querySelectorAll('[data-memory-entry]')) {
      const selected = Boolean(panelView && button.dataset.memoryEntry === memoryView?.id);
      button.setAttribute('aria-expanded', String(selected));
      button.classList.toggle('is-selected', selected);
    }
    document.querySelectorAll('.card-open, .update-title, .radar-title').forEach(button => {
      const selected = panelView && (
        (panelView.kind === 'project' && button.dataset.project === panelView.id) ||
        (panelView.kind === 'task' && button.dataset.plan === panelView.id) ||
        (panelView.kind === 'draft' && button.dataset.draft === panelView.id) ||
        (panelView.kind === 'update' && button.dataset.update === panelView.id) ||
        (panelView.kind === 'radar' && button.dataset.radar === panelView.id));
      button.setAttribute('aria-expanded', String(Boolean(selected)));
      button.closest('.task, .card, .update-item, .radar-item')?.classList.toggle('is-selected', Boolean(selected));
    });
    app.querySelector('[data-action="coverage"]')?.setAttribute('aria-expanded', String(panelView?.kind === 'coverage'));
    app.querySelector('[data-action="history"]')?.setAttribute('aria-expanded', String(panelView?.kind === 'history'));
    for (const action of ['add-task', 'add-project'])
      app.querySelector(`[data-action="${action}"]`)?.setAttribute('aria-expanded', String(panelView?.kind === action));
  }
  function originFor(element) {
    for (const field of ['memoryEntry', 'memoryTopic', 'project', 'plan', 'draft', 'update', 'radar', 'page', 'action']) {
      if (element?.dataset?.[field]) return `[data-${field.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}="${element.dataset[field]}"]`;
    }
    return null;
  }
  function openPanel(title, html, view, headerMeta = '') {
    // Use the actual clicked control: some browsers do not focus buttons on click.
    const origin = panelTrigger || document.activeElement;
    panelTrigger = null;
    if (app.contains(origin)) {
      panelOrigin = originFor(origin);
      panelHistory = [];
    } else if (panelView && JSON.stringify(panelView) !== JSON.stringify(view)) {
      panelHistory.push(panelView);
    }
    panelView = view;
    panel.innerHTML = `<div class="panel-head"><div class="panel-nav">
      ${panelHistory.length ? `<button class="panel-icon" type="button" data-action="back" aria-label="返回上一级" title="返回上一级">${panelIcons.back}</button>` : ''}
      ${headerMeta}
      <button class="panel-icon" type="button" data-action="close" aria-label="关闭详情" title="关闭详情">${panelIcons.close}</button></div>
      <h2 id="panel-title" tabindex="-1"${original((view?.kind === 'task' && state.customTasks[view.id]) || ['project', 'memory'].includes(view?.kind))}>${esc(title)}</h2></div><div class="panel-content">${html}</div>`;
    panel.hidden = false;
    layout.classList.add('has-panel');
    syncClock();
    syncSelection();
    lockHistoryControls();
    panel.scrollTop = 0;
    document.getElementById('panel-title').focus({preventScroll: true});
    if (window.matchMedia('(max-width: 760px)').matches) panel.scrollIntoView({block:'start'});
  }
  function closePanel() {
    panel.hidden = true;
    layout.classList.remove('has-panel');
    panelView = null;
    syncClock();
    panelHistory = [];
    memoryProjectId = null;
    memoryTopicId = null;
    syncSelection();
    const origin = (panelOrigin && app.querySelector(panelOrigin)) || app.querySelector('[data-action="drafts"]');
    // An explicitly rescheduled task may live inside a collapsed future group.
    if (origin?.closest('details')) origin.closest('details').open = true;
    origin?.focus({preventScroll: true});
    if (window.matchMedia('(max-width: 760px)').matches) origin?.scrollIntoView({block:'nearest'});
    panel.replaceChildren();
  }
  function showView(view) {
    if (view.kind === 'memory') {
      if (view.topicId) showMemory(view.topicId, null, view.id);
      else showMemoryProject(view.id);
    }
    if (view.kind === 'project') showProject(view.id);
    if (view.kind === 'task') showTaskPlan(view.id);
    if (view.kind === 'draft') showDraft(view.id);
    if (view.kind === 'update') showUpdate(view.id);
    if (view.kind === 'radar') showRadar(view.id);
    if (view.kind === 'drafts') showDrafts();
    if (view.kind === 'coverage') showCoverage();
    if (view.kind === 'history') showHistory();
    if (view.kind === 'add-task') addTask();
    if (view.kind === 'add-project') addProject();
  }
  const isLocalSource = source => /^file:/i.test(source?.url || '');
  function sourceList(ids, {compact = false, descriptions = {}, disclosure = false, namesOnly = false, showImages = true} = {}) {
    return ids.map(id => data.sources.find(s => s.id === id)).filter(Boolean).map(s => {
      const url = sourceLink(s);
      // Task detail shows source facts and necessary caveats, not collection logs.
      const note = compact ? s.displayNote : s.scope;
      const description = descriptions[s.id] || s.description;
      const linkLabel = s.linkLabel || (isLocalSource(s) ? '打开本地记录' : '打开来源');
      const linkText = `${namesOnly ? '' : `<span data-i18n-en="${isLocalSource(s) ? 'Open local record' : 'Open source'}">${esc(linkLabel)}</span> · `}<span data-i18n-original data-i18n-preserve>${esc(s.label)}</span>`;
      return `<div class="source" data-source-id="${esc(s.id)}">${url ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${globalThis.WorkboardResources.appIcon(s)}${linkText}</a>` : `<span><span data-i18n-original data-i18n-preserve>${esc(s.label)}</span> · 原文链接待补</span>`}
        ${disclosure ? '<details class="source-more"><summary>内容与定位</summary>' : ''}
        <small class="i18n-original-note">Source record · original preserved</small>
        ${description ? `<p class="source-description" data-i18n-original>${esc(description)}</p>` : ''}
        <small data-i18n-original>${esc(s.displayKind || s.kind)} · ${esc(s.date)}</small>
        ${s.locator ? `<small class="source-locator">定位：<span data-i18n-original>${esc(s.locator)}</span></small>` : ''}
        ${s.quote ? `<blockquote data-i18n-original aria-label="原文引述" data-i18n-en-aria-label="Source quotation"><span data-i18n-preserve>${esc(s.quote)}</span></blockquote>` : ''}
        ${note ? `<small class="source-note" data-i18n-original>${esc(note)}</small>` : ''}
        ${showImages && s.image && data.images[s.image] ? `<img class="full-preview" src="${esc(data.images[s.image])}" alt="${esc(s.imageCaption || s.label)}" loading="lazy">` : ''}${disclosure ? '</details>' : ''}</div>`;
    }).join('');
  }
  const options = (values, selected) => Object.entries(values).map(([id,label]) => `<option value="${id}" ${id === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');
  function projectNext(p) {
    const tasks = activeTasks().filter(t => taskProjectIds(t).includes(p.id));
    const waiting = allTasks().filter(t => taskProjectIds(t).includes(p.id) && !t.done && !t.hidden &&
      Work.record(t, data)?.disposition === 'waiting' && !tasks.some(a => a.id === t.id));
    return `<div data-project-next="${esc(p.id)}">${tasks.length ? `<div class="project-checklist">${tasks.map(t => taskCard(t, {
      label: taskActionLabel(t, taskFeature(t) || {name:p.name})})).join('')}</div>` :
      '<p class="help">当前没有轮到你的行动</p>'}
      ${waiting.length ? `<details class="project-dependencies"><summary>等待他人</summary><ul>${waiting.map(t =>
        `<li><button class="text" data-plan="${esc(t.id)}">${esc(Work.title(t,data))}</button><p class="help">${esc(Work.record(t,data).rationale)}</p></li>`).join('')}</ul></details>` : ''}</div>`;
  }
  function showProject(id) {
    const p = project(id), user = state.projects[id] || {};
    if (!p) return;
    const view = p.presentation || {};
    const dependencies = view.dependencies?.map(item => item.text) ?? p.waiting;
    const topics = Memory.forProject(data, p.id);
    const progress = topics.length === 1
      ? Memory.renderProgress(data, topics[0].id, {compact: true})
      : window.WorkboardReviews.render(p, data, {summaryShown: true, compact: true});
    openPanel(p.name, `
      <section class="project-overview">
        <div class="project-lifecycle" data-project-lifecycle="${esc(id)}">${projectLifecycle(p)}</div>
        ${view.description ? `<p class="project-description"${original(p.personal)}>${esc(view.description)}</p>` : ''}
        ${window.WorkboardReviews.renderProgress(p)}
        <div class="project-controls" id="project-record-editor" role="region" aria-label="编辑项目记录" data-i18n-en-aria-label="Edit project record" hidden><div class="fields">
        <label class="field"><span data-i18n-original>Status</span><select data-i18n-original data-project-field="status" data-id="${id}">${Model.projectStatus(p, state) === 'unknown' ? '<option value="" disabled selected>—</option>' : ''}${options(labels, Model.projectStatus(p, state))}</select></label>
        ${cyclePicker(Model.projectCycle(p, state), id)}
        </div>
        <details class="project-optional"><summary data-i18n-original>Additional details</summary>
          <label class="field">实际开始日期（可选）<input type="date" data-project-field="startDate" data-id="${id}" value="${esc(Model.projectDate(p, state) || '')}"></label>
        </details>${p.statusBasis ? `<p class="help">${esc(p.statusBasis)}</p>` : ''}
          <div class="project-milestones">
            <details><summary>UX sign-off <span>${esc(p.signoff.split(' · ')[0])}</span></summary><p class="help">${esc(p.signoff)}</p></details>
            <div class="milestone">Shipment <span>${esc(p.shipment)}</span></div>
          </div>
        </div>
      </section>
      <section class="project-actions"><h3 data-i18n-original>Next steps</h3>
        ${projectNext(p)}
        ${dependencies.length ? `<details class="project-dependencies"><summary><span data-i18n-original>Dependencies & open questions</span> · ${dependencies.length}</summary><ul>${dependencies.map(text => `<li>${esc(text)}</li>`).join('')}</ul></details>` : ''}
      </section>
      ${progress}
      <section class="project-resources"><h3 data-i18n-original>Related materials</h3>${window.WorkboardResources.render(p, data)}
        <details class="project-note"><summary data-i18n-original>My notes</summary><label class="field"><span class="sr-only">我的备注</span><textarea maxlength="12000" data-project-field="note" data-id="${id}" placeholder="添加备注">${esc(user.note || '')}</textarea></label></details>
      </section>`, {kind:'project', id},
      `<div class="project-status-line"><div data-project-status="${esc(id)}">${projectStatus(p)}</div><span class="help">${p.personal ? '个人记录' : 'Updated:'} ${esc(p.updated)}</span></div>`);
  }
  function showDrafts() {
    switchPage('drafts');
  }
  const draftArchived = id => state.drafts[id]?.archived === true;
  const draftPosted = id => state.drafts[id]?.posted === true;
  // Published highlights stay on the board without rewriting saved lifecycle/history.
  const publishedHighlight = id => draftPosted(id) &&
    data.drafts.some(d => d.id === id && d.kind !== 'Celebrate Wins');
  const draftInArchive = id => draftArchived(id) && !publishedHighlight(id);
  function draftPublishedUrl(draft) {
    if (!state.drafts[draft.id]?.posted || typeof draft.publishedUrl !== 'string') return '';
    try {
      const url = new URL(draft.publishedUrl);
      if (draft.kind === 'Celebrate Wins' && url.origin === 'https://teams.microsoft.com' &&
          !url.username && !url.password && !url.hash &&
          /^\/l\/message\/19:[^/]+@thread\.tacv2\/\d+$/.test(decodeURIComponent(url.pathname)) &&
          draft.sources.some(id => data.sources.some(s => s.id === id && s.url === url.href)))
        return url.href;
      if (url.protocol !== 'https:' || url.username || url.password ||
          /(?:token|secret|signature|auth|sig)=/i.test(url.search) ||
          !draft.sources.some(id => data.sources.some(s => s.id === id && s.url === url.href))) return '';
      return url.href;
    } catch { return ''; }
  }
  function activeDrafts() { return data.drafts.filter(d => !draftArchived(d.id) && !draftPosted(d.id)); }
  function updateDraftSaveError() {
    const message = panel.querySelector('#draft-save-message');
    if (!message) return;
    message.textContent = storageFailure || '';
    message.hidden = !storageFailure;
  }
  function draftPublication(id) {
    return `<div class="draft-publication" role="group" aria-label="发布状态（仅本地记录）">
      ${[[false, '未发布'], [true, '已发布']].map(([posted, label]) =>
        `<button type="button" data-draft-posted="${esc(id)}" data-posted="${posted}" aria-pressed="${draftPosted(id) === posted}" title="标记为${label}，不会发布或撤回线上内容">${label}</button>`).join('')}
    </div>`;
  }
  const draftPublicationNote = id => draftPosted(id)
    ? (data.drafts.find(d => d.id === id)?.publication?.kind === 'imported-channel-post'
      ? 'Imported from the published channel thread. The text reflects the original post date, not current project status. Local edits do not change the channel post.'
      : '发布状态由本人确认；以下为原起草依据，不代表项目完成或上线。')
    : '候选，非全项目 impact 排名；月末需刷新。设计价值不等于已验证效果。';
  function draftPublishedLink(draft) {
    const url = draftPublishedUrl(draft);
    return url ? `<p><a id="draft-published-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${new URL(url).origin === 'https://teams.microsoft.com' ? 'View in Teams' : 'View published post'} ↗</a></p>` : '';
  }
  function draftLifecycle(id) {
    const label = publishedHighlight(id) ? (draftArchived(id) ? '编辑定稿' : '完成编辑')
      : (draftArchived(id) ? '恢复到 Ready to share' : '归档');
    return `<button class="text" data-${draftArchived(id) ? 'restore' : 'archive'}-draft="${esc(id)}">${label}</button>`;
  }
  function updateDraftCount() {
    const count = activeDrafts().length;
    app.querySelector('.draft-count').textContent = count;
    app.querySelector('[data-page="drafts"]').setAttribute('aria-label', `Ready to share · ${count} drafts`);
    const lifecycle = panel.querySelector('[data-draft-lifecycle]');
    if (lifecycle) {
      const id = lifecycle.dataset.draftLifecycle;
      lifecycle.innerHTML = draftLifecycle(id);
      updateDraftSaveError();
      for (const input of panel.querySelectorAll('[data-draft-edit], [data-draft-title]'))
        input.readOnly = draftArchived(id);
      panel.querySelector('[data-reset-draft]')?.toggleAttribute('hidden', draftArchived(id));
      for (const button of panel.querySelectorAll('[data-draft-posted]'))
        button.setAttribute('aria-pressed', String(draftPosted(id) === (button.dataset.posted === 'true')));
      const link = panel.querySelector('[data-draft-published-link]');
      if (link) link.innerHTML = draftPublishedLink(data.drafts.find(d => d.id === id));
      const note = panel.querySelector('[data-draft-publication-note]');
      if (note) note.textContent = draftPublicationNote(id);
    }
    lockHistoryControls();
  }
  function renderDrafts() {
    // Keep legacy Aperture IDs/kinds so existing personal edits remain attached.
    const open = app.querySelector('#draft-archive')?.open;
    const visible = data.drafts.filter(d => !draftInArchive(d.id));
    const archived = data.drafts.filter(d => draftInArchive(d.id));
    // Stable paper placement follows draft identity, not its current list position.
    // Preview only: never rewrite the complete personal description.
    const cards = drafts => drafts.map(d => {
      const layout = [...d.id].reduce((sum, char) => sum + char.codePointAt(0), 0) % 4;
      const body = (state.drafts[d.id]?.body ?? d.body ?? '').replace(/\s+/g, ' ').trim();
      const preview = [...body].slice(0, 320).join('') + ([...body].length > 320 ? '…' : '');
      return `<article class="card draft-card${draftPosted(d.id) ? ' is-published' : ''}" data-note-layout="${layout}"><div class="card-body">
      ${draftPosted(d.id) ? '<p class="draft-published-label">已发布</p>' : ''}
      <h4><button class="card-open"${original(state.drafts[d.id]?.title !== undefined)} data-draft="${esc(d.id)}" aria-controls="detail" aria-expanded="false">${esc(state.drafts[d.id]?.title ?? d.title)}</button></h4>
      ${preview ? `<p class="draft-preview"${original(state.drafts[d.id]?.body !== undefined)}>${esc(preview)}</p>` : ''}
      ${draftInArchive(d.id) ? '<p class="help">已归档</p>' : ''}
      </div></article>`;
    }).join('');
    const groups = [
      // Stable display-only sort: keep source order within each publication group.
      {id: 'highlights', title: 'Project highlights', drafts: visible.filter(d => d.kind !== 'Celebrate Wins')
        .sort((a, b) => Number(draftPosted(a.id)) - Number(draftPosted(b.id)))},
      {id: 'wins', title: 'Celebrate Wins', drafts: visible.filter(d => d.kind === 'Celebrate Wins')}
    ];
    app.querySelector('#drafts-view').innerHTML = groups.map(group => `
      <section class="draft-section" data-draft-section="${group.id}" aria-labelledby="draft-${group.id}-heading">
        <h3 id="draft-${group.id}-heading">${group.title}</h3>
        <div class="draft-list">${cards(group.drafts) || '<p class="help">暂无草稿</p>'}</div>
      </section>`).join('') + (archived.length ? `<details class="project-archive" id="draft-archive" ${open ? 'open' : ''}>
        <summary>Archive <span class="count">${archived.length}</span></summary>
        <div class="draft-list">${cards(archived)}</div></details>` : '');
    updateDraftCount();
    syncSelection();
  }
  function showDraft(id) {
    const d = data.drafts.find(x => x.id === id);
    if (!d) return;
    const linkedProject = project(d.projectId);
    const imported = d.publication?.kind === 'imported-channel-post';
    const figma = data.sources.find(s => s.id === d.figmaSourceId);
    openPanel(d.kind + ' · ' + (linkedProject?.name || d.title), `
      <section>${draftPublication(id)}${imported ? `<p class="help">Original post: ${esc(d.publication.publishedAt.slice(0, 10))} · ${esc(d.publication.author)}</p>` : ''}<label class="field">Project Title<input id="draft-title" data-draft-title="${esc(id)}" maxlength="240" ${draftArchived(id) ? 'readonly' : ''} value="${esc(state.drafts[id]?.title ?? d.title)}"></label><p class="help" id="draft-save-message" role="status" ${storageFailure ? '' : 'hidden'}>${esc(storageFailure || '')}</p></section>
      <section><label class="field">Project Description<textarea class="draft-editor" id="draft-body" data-draft-edit="${id}" maxlength="60000" spellcheck="false" ${draftArchived(id) ? 'readonly' : ''}>${esc(state.drafts[id]?.body ?? d.body)}</textarea></label>
        <div class="panel-actions"><button class="primary" data-copy="${id}">复制描述</button><button data-download-draft="${id}">下载完整草稿 .txt</button><button data-reset-draft="${id}" ${draftArchived(id) ? 'hidden' : ''}>恢复初稿</button></div>
      </section>
      <section><h3>Links</h3>${figma ? `<a id="draft-figma-link" href="${sourceLink(figma)}" target="_blank" rel="noopener noreferrer">${globalThis.WorkboardResources.appIcon(figma)}Figma · ${esc(linkedProject?.name || d.title)}</a><div class="panel-actions"><button data-copy-figma="${id}">复制 Figma link</button></div>` : (imported ? '' : '<p class="help">Figma link 待补</p>')}
        <div data-draft-published-link="${esc(id)}">${draftPublishedLink(d)}</div></section>
      <section><details class="supporting"><summary>草稿备注与来源</summary><p>${esc(d.why)}</p><p class="help">${esc(d.gaps)}</p><p class="help" data-draft-publication-note>${draftPublicationNote(id)}</p>${linkedProject ? `<button class="text" data-project="${esc(d.projectId)}">查看项目</button>` : ''}${sourceList(d.sources, {showImages:false})}</details></section>
      <section data-draft-lifecycle="${esc(id)}">${draftLifecycle(id)}</section>`, {kind:'draft', id});
  }
  function showCoverage() {
    openPanel('Data', `
      <section class="snapshot-info"><h3>数据快照</h3>
        <p><time datetime="${esc(data.snapshotDate)}">${esc(data.snapshotDate.replaceAll('-', '.'))}</time>${data.collection?.status === 'partial' ? ' · 部分来源已核查' : ''}</p>
        <p class="help">首页日期与问候随当天变化；工作资料不会自动刷新。</p>
      </section>
      <section><h3>来源覆盖 · ${esc(data.snapshotLabel)}</h3>${data.coverage.map(c => `<div class="coverage-row"><strong>${esc(c.name)}</strong><span class="badge">${esc(c.state)}</span><p>${esc(c.detail)}</p></div>`).join('')}</section>
      <section><h3>需要你补充</h3><ul>${data.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ul></section>
      <section><h3>离线保存</h3><p>自建项目、待办、勾选、安排日期、项目备注、回复 / 执行状态和草稿会保存在当前浏览器。同一份文件刷新不会丢失；换路径、浏览器或设备时，请使用副本或导入备份。</p>
        <p class="help">资料快照在每次构建时随 HTML 保存，不必当天打开页面；日期沿用资料快照日期，不代表重新核查。个人勾选与修改仍按实际使用日期保存在浏览器，无法从资料备份推断。HTML 副本和 JSON 备份包含两类历史与素材，清理浏览器数据前请导出。导入按记录时间合并。来源不会自动同步。</p>
        ${storageFailure ? `<p class="stale">${esc(storageFailure)}</p>` : ''}
        <div class="panel-actions"><button class="primary" data-action="save-html">保存 HTML 副本</button><button data-action="export-state">导出 JSON</button><button data-action="import-state">导入 JSON</button></div>
        <p class="help">文件含内部项目资料和截图，请保存在你自己的设备，不要公开发布或上传到公开仓库。</p>
      </section>
      <section><h3>边界</h3><ul>${data.notes.map(n => `<li>${esc(n)}</li>`).join('')}<li>个人执行 / 回复记录不改变来源事实、UX sign-off 或 shipment。</li><li>项目可拖动排序；未手动排序时按实际开始日期早 → 晚，未知排在后面。新增项目排在手动顺序之后。</li></ul></section>`, {kind:'coverage'});
  }
  function showTaskPlan(id) {
    const t = allTasks().find(x => x.id === id);
    if (!t) return;
    const primary = (t.primarySources || t.sources || []).filter(id =>
      !isLocalSource(data.sources.find(s => s.id === id)));
    // Local assistant/project-memory records remain stored provenance. Do not
    // replay their discussion excerpts as task content or an assigned decision.
    const supporting = (t.sources || []).filter(id => !primary.includes(id) &&
      !isLocalSource(data.sources.find(s => s.id === id)));
    const descriptions = t.sourceDescriptions || {};
    const points = t.detailPoints?.length ? t.detailPoints : [t.reason || t.title];
    const urgency = urgencyFor(t);
    const assessment = `助手建议${t.urgency?.assessedOn ? ` · ${t.urgency.assessedOn}` : ''}`;
    const badge = `<span class="badge task-urgency ${urgency.tone}" title="${esc(assessment)}" aria-label="紧急程度：${urgency.label}；${esc(assessment)}">${urgency.label}</span>`;
    openPanel(t.title, `${Work.record(t,data) ? Work.render(t,data) : `${t.context ? `<section class="task-context"><p${original(t.personal)}>${esc(t.context)}</p></section>` : ''}
      <section class="task-summary"><h3>${esc(t.kind === 'design' ? '需行动' : taskKind(t).label)}</h3>
        <ul class="task-points"${original(t.personal)}>${points.map(point => `<li>${esc(point)}</li>`).join('')}</ul>
        ${t.statusNote ? `<p class="help task-status"${original(t.personal)}>${esc(t.statusNote)}</p>` : ''}
        ${t.deadline?.date ? `<p class="task-deadline"><strong>截止 ${esc(t.deadline.date)}</strong>${t.deadline.note ? `<small class="review-meta">${esc(t.deadline.note)}</small>` : ''}</p>` : ''}
      </section>`}
      ${Work.record(t,data) && t.deadline?.date ? `<p class="task-deadline"><strong>截止 ${esc(t.deadline.date)}${t.deadline.time ? ` ${esc(t.deadline.time)}` : ''}${t.deadline.timezone ? ` (${esc(t.deadline.timezone)})` : ''}</strong>${t.deadline.note ? `<small class="review-meta">${esc(t.deadline.note)}</small>` : ''}</p>` : ''}
      <section class="task-sources"><h3>${!primary.length && supporting.length ? '参考记录' : '原文'}</h3>${sourceList(primary.length ? primary : supporting, {compact:true, descriptions}) || '<p class="help">个人事项，无外部原文。</p>'}</section>
      ${viewingSource ? '' : `<section class="task"><label class="task-heading"><input type="checkbox" data-check="${esc(id)}" ${t.done ? 'checked' : ''}>${esc(taskKind(t).done)}</label><p class="help">${esc(t.completionNote || '仅记录这个动作；不代表项目 Design done、UX sign-off 或 shipment。')}</p></section>`}
      ${taskReviewEvidence(t)}
      <section><label class="field">计划日期<input type="date" id="planned-date" value="${esc(t.plannedDate)}"></label><div class="panel-actions"><button class="primary" data-set-date="${esc(id)}">保存安排</button><button data-hide="${esc(id)}">暂不处理</button></div></section>
      ${taskProjectIds(t).map(id => project(id)).filter(Boolean).map(p => `<section><button class="text" data-project="${esc(p.id)}"><span data-i18n-preserve>${esc(p.name)}</span> · 查看项目</button></section>`).join('')}
      ${primary.length && supporting.length ? `<section><details class="supporting"><summary>补充依据</summary>${sourceList(supporting, {compact:true, descriptions})}</details></section>` : ''}`, {kind:'task', id}, badge);
  }
  function taskReviewEvidence(task) {
    return (task.reviewRefs || []).map(ref => {
      const meeting = data.meetings.find(m => m.id === ref.meetingId);
      if (!meeting) return '';
      const followups = meeting.followups.filter(f => ref.followupIds.includes(f.id));
      return `<section class="task-review"><h3>${esc(meeting.date)} · ${esc(meeting.label)}</h3><ul>${followups.map(f => `<li><span class="review-meta">${esc(f.at)} · ${esc(f.owner || '负责人未指定')}</span>${esc(f.text)}${f.dueDate ? `<small class="review-meta">截止 ${esc(f.dueDate)}</small>` : ''}</li>`).join('')}</ul></section>`;
    }).join('');
  }
  function addTask() {
    openPanel('添加 to-do', `<form id="add-task-form"><div class="fields">
      <label class="field full">具体动作<input id="new-title" maxlength="240" required placeholder="例如：整理下周 review 的两张对比图"></label>
      <label class="field">关联项目<select id="new-project"><option value="">不关联</option>${allProjects().map(p => `<option${original(p.personal)} value="${esc(p.id)}">${esc(p.name)}${Model.isArchivedProject(p, state) ? ' · 已归档' : ''}</option>`).join('')}</select></label>
      <label class="field">计划日期<input id="new-date" type="date" value="${localToday()}" required></label>
    </div><div class="panel-actions"><button class="primary" type="submit">添加事项</button></div></form>`, {kind:'add-task'});
    document.getElementById('new-title').focus();
  }
  function addProject() {
    openPanel('添加项目', `<form id="add-project-form"><div class="fields">
      <label class="field full">项目名称<input id="new-project-name" maxlength="240" required></label>
      <label class="field full">简短描述（可选）<textarea id="new-project-description" maxlength="1200" rows="3" placeholder="一两句话说明这个项目"></textarea></label>
      ${cyclePicker(null)}
    </div><details class="project-optional"><summary data-i18n-original>Additional details</summary>
      <label class="field">实际开始日期（可选）<input id="new-project-start" type="date"></label>
    </details><div class="panel-actions"><button class="primary" type="submit">添加项目</button></div></form>`, {kind:'add-project'});
    document.getElementById('new-project-name').focus();
  }
  function download(content, name, mime) {
    const url = URL.createObjectURL(new Blob([content], {type: mime}));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    notify('已请求下载，请在浏览器下载项中确认。');
  }
  function saveHTML() {
    const clone = document.documentElement.cloneNode(true);
    window.WorkboardTheme?.prepareExport(clone);
    clone.querySelector('#app').replaceChildren();
    clone.querySelector('#detail').replaceChildren();
    clone.querySelector('#detail').hidden = true;
    clone.querySelector('#page-layout').classList.remove('has-panel');
    clone.querySelector('#toast').replaceChildren();
    clone.querySelector('#initial-state').textContent = json(Model.validate(state));
    clone.querySelector('#initial-history').textContent = json(archive);
    download('<!doctype html>\n' + clone.outerHTML, `Workboard-${localToday()}.html`, 'text/html;charset=utf-8');
  }
  function updateTaskViews() {
    renderTasks();
    // Refresh only the shared projection, never an open project-note editor.
    // Scheduling, hiding and cross-tab changes must remove stale pane rows too.
    panel.querySelectorAll('[data-project-next]').forEach(region => {
      const p = project(region.dataset.projectNext);
      if (p) region.outerHTML = projectNext(p);
    });
    // The same checkbox in the side panel shares one record.
    const tasks = allTasks();
    panel.querySelectorAll('[data-check]').forEach(input => {
      const task = tasks.find(t => t.id === input.dataset.check);
      if (!task) return;
      const done = Boolean(task.done);
      input.checked = done;
      const card = input.closest('.task');
      card.classList.toggle('done', done);
      const body = card.querySelector('.task-body');
      if (body) body.hidden = done;
      const meta = card.querySelector('.task-meta');
      if (meta) meta.innerHTML = taskMeta(task);
      if (task.accepted || done) card.querySelector('.task-actions')?.remove();
      else if (task.suggested && card.querySelector('.task-body') && !card.querySelector('.task-actions'))
        card.querySelector('.task-body').insertAdjacentHTML('beforeend',
          `<div class="task-actions"><button class="small" data-accept="${esc(task.id)}">加入今天</button></div>`);
    });
  }
  function clearTaskDropMarkers() {
    app.querySelectorAll('#tasks .drop-before, #tasks .drop-after').forEach(card => card.classList.remove('drop-before', 'drop-after'));
  }
  function endTaskDrag() {
    draggingTask = null;
    clearTaskDropMarkers();
    app.querySelectorAll('#tasks .is-dragging').forEach(card => card.classList.remove('is-dragging'));
  }
  function taskSortHandle(target) {
    const handle = target.closest('[data-reorder-task], [data-reorder-task-group]');
    if (!handle || !handle.closest('#tasks .active-tasks')) return null;
    return {handle, kind: handle.hasAttribute('data-reorder-task') ? 'task' : 'task-group',
      id: handle.dataset.reorderTask || handle.dataset.reorderTaskGroup};
  }
  function moveTasks(kind, id, targetId, after) {
    if (viewingDate || id === targetId) return;
    checkDay();
    // A pending storage event must not let sorting overwrite another tab's edits.
    if (!storageFailure) {
      try {
        const cached = localStorage.getItem(key);
        if (cached) state = mergePersonalState(state, JSON.parse(cached));
      } catch { storageFailure = '浏览器状态无法读取；请保存 HTML 副本。'; }
    }
    const groups = taskGroups(activeTasks());
    const previous = groups.flatMap(group => group.tasks.map(t => t.id));
    let label, position;
    if (kind === 'task') {
      const group = groups.find(g => g.tasks.some(t => t.id === id));
      if (!group || !group.tasks.some(t => t.id === targetId)) return; // Never reassign a project.
      const task = group.tasks.find(t => t.id === id);
      group.tasks = group.tasks.filter(t => t.id !== id);
      position = group.tasks.findIndex(t => t.id === targetId) + (after ? 1 : 0);
      group.tasks.splice(position, 0, task);
      label = `${task.title} 已移至组内第 ${position + 1} 位`;
    } else {
      const index = groups.findIndex(g => g.key === id);
      if (index < 0 || !groups.some(g => g.key === targetId)) return;
      const [group] = groups.splice(index, 1);
      position = groups.findIndex(g => g.key === targetId) + (after ? 1 : 0);
      groups.splice(position, 0, group);
      label = `${group.feature?.name || group.tasks[0].title} 已移至第 ${position + 1} 张卡片`;
    }
    const visible = groups.flatMap(group => group.tasks.map(t => t.id));
    if (visible.every((value, index) => value === previous[index])) return;
    // Preserve absent, hidden, future and completed-on-earlier-day ordering slots.
    const known = new Set(previous), stored = state.taskOrder?.ids || previous;
    let index = 0;
    const ids = stored.map(value => known.has(value) ? visible[index++] : value);
    ids.push(...visible.slice(index));
    const revisionTime = Math.max(Date.now(), (Date.parse(state.taskOrder?.updatedAt) || 0) + 1);
    state.taskOrder = {ids, updatedAt: new Date(revisionTime).toISOString()};
    const saved = persist();
    updateTaskViews(); // Leave an open note/draft editor intact.
    updateSaveLabel();
    [...app.querySelectorAll(`[data-reorder-${kind}]`)]
      .find(handle => handle.getAttribute(`data-reorder-${kind}`) === id)?.focus({preventScroll: true});
    notify(`${label}${saved ? '' : '；未持久保存，请导出副本'}`);
  }
  function taskDropTarget(event) {
    if (!draggingTask || !event.target.closest('#tasks .active-tasks')) return null;
    const nested = draggingTask.kind === 'task';
    const container = nested
      ? [...app.querySelectorAll('#tasks [data-reorder-task]')]
        .find(handle => handle.dataset.reorderTask === draggingTask.id)?.closest('.task-points-list')
      : app.querySelector('#tasks .active-tasks');
    if (!container?.contains(event.target)) return null;
    const selector = nested ? '[data-task-id]' : '[data-sort-task-group]';
    let card = event.target.closest(selector), after;
    if (!card || !container.contains(card)) {
      const cards = [...container.children].filter(child => child.matches(selector));
      const next = cards.find(item => {
        const rect = item.getBoundingClientRect();
        return event.clientY < rect.top + rect.height / 2;
      });
      card = next || cards.at(-1);
      after = !next;
    } else {
      const rect = card.getBoundingClientRect();
      after = event.clientY >= rect.top + rect.height / 2;
    }
    return card ? {card, after, id: nested ? card.dataset.taskId : card.dataset.sortTaskGroup} : null;
  }
  function clearProjectDropMarkers() {
    app.querySelectorAll('#projects .drop-before, #projects .drop-after').forEach(card => card.classList.remove('drop-before', 'drop-after'));
  }
  function endProjectDrag() {
    draggingProject = null;
    clearProjectDropMarkers();
    app.querySelectorAll('#projects .is-dragging').forEach(card => card.classList.remove('is-dragging'));
  }
  function moveProject(id, targetId, after) {
    if (viewingDate) return;
    checkDay();
    if (!storageFailure) {
      try {
        const cached = localStorage.getItem(key);
        if (cached) state = mergePersonalState(state, JSON.parse(cached));
      } catch { storageFailure = '浏览器状态无法读取；请保存 HTML 副本。'; }
    }
    const previous = Model.sortProjects(activeProjects(), state).map(p => p.id);
    if (id === targetId || !previous.includes(id) || !previous.includes(targetId)) return;
    const visible = previous.filter(value => value !== id);
    visible.splice(visible.indexOf(targetId) + (after ? 1 : 0), 0, id);
    if (visible.every((value, index) => value === previous[index])) return;
    // Keep temporarily absent source IDs, rather than discarding their history.
    const known = new Set(previous);
    let index = 0;
    const stored = state.projectOrder?.ids || Model.sortProjects(allProjects(), state).map(p => p.id);
    const ids = stored.map(value => known.has(value) ? visible[index++] : value);
    ids.push(...visible.slice(index));
    const revisionTime = Math.max(Date.now(), (Date.parse(state.projectOrder?.updatedAt) || 0) + 1);
    state.projectOrder = {ids, updatedAt: new Date(revisionTime).toISOString()};
    const saved = persist();
    renderProjects();
    updateSaveLabel();
    app.querySelector(`[data-reorder-project="${id}"]`)?.focus({preventScroll: true});
    notify(`${project(id).name} 已移至第 ${visible.indexOf(id) + 1} 位${saved ? '' : '；未持久保存，请导出副本'}`);
  }
  function projectDropTarget(event) {
    if (!draggingProject || !event.target.closest('#projects')) return null;
    const card = event.target.closest('[data-project-id]');
    if (!card) {
      const cards = [...app.querySelectorAll('#projects > [data-project-id]')];
      const next = cards.find(item => {
        const rect = item.getBoundingClientRect();
        return event.clientY < rect.top + rect.height / 2;
      });
      const target = next || cards.at(-1);
      return target ? {id: target.dataset.projectId, after: !next, card: target} : null;
    }
    const rect = card.getBoundingClientRect();
    return {id: card.dataset.projectId, after: event.clientY >= rect.top + rect.height / 2, card};
  }
  document.addEventListener('dragstart', event => {
    if (viewingDate) return event.preventDefault();
    const taskHandle = taskSortHandle(event.target);
    if (taskHandle && event.dataTransfer) {
      endTaskDrag();
      endProjectDrag();
      draggingTask = {kind: taskHandle.kind, id: taskHandle.id};
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', taskHandle.id);
      const card = taskHandle.handle.closest(taskHandle.kind === 'task' ? '[data-task-id]' : '[data-sort-task-group]');
      if (event.dataTransfer.setDragImage) event.dataTransfer.setDragImage(card, 24, 24);
      card.classList.add('is-dragging');
      return;
    }
    const handle = event.target.closest('[data-reorder-project]');
    if (!handle || !app.contains(handle) || !event.dataTransfer) return;
    endTaskDrag();
    endProjectDrag();
    draggingProject = handle.dataset.reorderProject;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', draggingProject);
    const card = handle.closest('[data-project-id]');
    if (event.dataTransfer.setDragImage) event.dataTransfer.setDragImage(card, 24, 24);
    card.classList.add('is-dragging');
  });
  document.addEventListener('dragover', event => {
    if (draggingTask) {
      const target = taskDropTarget(event);
      clearTaskDropMarkers();
      if (!target) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      if (target.id !== draggingTask.id) target.card.classList.add(target.after ? 'drop-after' : 'drop-before');
      return;
    }
    const target = projectDropTarget(event);
    clearProjectDropMarkers();
    if (!target) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    if (target.id !== draggingProject) target.card.classList.add(target.after ? 'drop-after' : 'drop-before');
  });
  document.addEventListener('dragleave', event => {
    if (event.target.closest('#tasks') && !event.relatedTarget?.closest?.('#tasks')) clearTaskDropMarkers();
    if (event.target.closest('#projects') && !event.relatedTarget?.closest?.('#projects')) clearProjectDropMarkers();
  });
  document.addEventListener('drop', event => {
    if (draggingTask) {
      const target = taskDropTarget(event), {kind, id} = draggingTask;
      endTaskDrag();
      if (!target) return;
      event.preventDefault();
      moveTasks(kind, id, target.id, target.after);
      return;
    }
    const target = projectDropTarget(event), id = draggingProject;
    endProjectDrag();
    if (!target) return;
    event.preventDefault();
    moveProject(id, target.id, target.after);
  });
  document.addEventListener('dragend', () => { endTaskDrag(); endProjectDrag(); });
  function toggleProjectEditor(id) {
    if (viewingDate || panelView?.kind !== 'project' || panelView.id !== id) return;
    const editor = panel.querySelector('#project-record-editor');
    const button = panel.querySelector('[data-edit-project]');
    if (!editor || !button || button.disabled || button.dataset.editProject !== id) return;
    // Toggle the existing form in place; never re-render or overwrite personal input.
    editor.hidden = !editor.hidden;
    button.setAttribute('aria-expanded', String(!editor.hidden));
    if (editor.hidden && editor.contains(document.activeElement)) button.focus({preventScroll:true});
  }
  function setProjectArchived(id, archived, fromPanel) {
    if (viewingDate || !project(id)) return;
    // Archive is a personal visibility choice, never completion, approval or deletion.
    patch('projects', id, {archived});
    renderProjects();
    if (archived) document.getElementById('project-archive').open = true;
    if (fromPanel) panel.querySelector(`[data-${archived ? 'restore' : 'archive'}-project="${id}"]`)?.focus({preventScroll:true});
    else app.querySelector(`#projects [data-project="${id}"]`)?.focus({preventScroll:true});
    notify(`${archived ? '已移到 Archive；关联待办、资料和历史保留' : '已恢复到 Ongoing'}${storageFailure ? '；未持久保存，请导出副本' : ''}`);
  }
  function setDraftArchived(id, archived) {
    if (viewingDate || !data.drafts.some(d => d.id === id)) return;
    // Generic archives hide drafts; published highlights keep their place and lock edits.
    // Neither action changes publication or project status.
    patch('drafts', id, {archived});
    if (activePage === 'drafts') renderDrafts();
    else updateDraftCount();
    showDraft(id);
    panel.querySelector(`[data-${archived ? 'restore' : 'archive'}-draft="${id}"]`)?.focus({preventScroll:true});
    notify(storageFailure || (publishedHighlight(id)
      ? (archived ? '已保留定稿，仍显示在 Project highlights。' : '可编辑定稿；不会修改已发布的文章。')
      : (archived ? '已归档，文字与项目状态保留。' : '已恢复到 Ready to share。')));
  }
  function setDraftPosted(id, posted) {
    if (viewingDate || !data.drafts.some(d => d.id === id) || draftPosted(id) === posted) return;
    // A local confirmation, never a publish/retract request. Highlights lock their
    // final text when marked posted; marking unpublished returns an editable draft.
    // Keep ordinary Wins archive choices independent of publication.
    const highlight = data.drafts.find(d => d.id === id).kind !== 'Celebrate Wins';
    patch('drafts', id, {posted, ...(highlight ? {archived: posted} : {})});
    const scrollTop = panel.scrollTop;
    if (activePage === 'drafts') renderDrafts();
    else updateDraftCount();
    showDraft(id);
    panel.scrollTop = scrollTop;
    panel.querySelector(`[data-draft-posted="${id}"][data-posted="${posted}"]`)?.focus({preventScroll:true});
    notify(storageFailure || `已标记为${posted ? '已发布' : '未发布'}；仅本地记录，不会发布或撤回线上内容。`);
  }
  document.addEventListener('click', async event => {
    // Appearance changes must not dismiss an open history menu or editor.
    if (event.target.closest('[data-theme-toggle]')) return;
    if (!event.target.closest('.dateline-row')) closeUpdatesHistory();
    const button = event.target.closest('button');
    if (!button) return;
    if (viewingDate && !historyNavigation(button)) return;
    const ds = button.dataset;
    if (Object.hasOwn(ds, 'memoryCycle')) { selectMemoryCycle(ds.memoryCycle); return; }
    if (ds.memoryEntry) { panelTrigger = button; showMemoryProject(ds.memoryEntry); return; }
    if (ds.memoryTopic) { panelTrigger = button; showMemory(ds.memoryTopic, ds.memoryEvent); return; }
    if (ds.memoryIndex) {
      showMemoryIndex(true);
      return;
    }
    if (ds.memoryProject) {
      if (!project(ds.memoryProject)) return;
      switchPage('work');
      showProject(ds.memoryProject);
      return;
    }
    if (ds.page) {
      if (ds.page === 'memory') showMemoryIndex();
      else switchPage(ds.page);
      return;
    }
    if (ds.radarIssue) {
      if (!Radar.issuesForDate(radarData, localToday()).some(issue => issue.id === ds.radarIssue)) return;
      closePanel();
      radarIssueId = ds.radarIssue;
      renderRadar();
      lockHistoryControls();
      const control = app.querySelector(`[data-radar-issue="${radarIssueId}"]`);
      control?.closest('details')?.setAttribute('open', '');
      control?.focus({preventScroll:true});
      return;
    }
    if (ds.project || ds.draft || ds.plan || ds.update || ds.radar || ['coverage', 'history', 'add-task', 'add-project'].includes(ds.action)) panelTrigger = button;
    if (ds.action === 'history') { if (!viewingDate) captureHistory(); showHistory(); }
    if (ds.action === 'updates-history') toggleUpdatesHistory();
    if (ds.historyDay) viewHistory(ds.historyDay, ds.historyKind);
    if (ds.action === 'return-live') returnLive();
    if (ds.action === 'close') closePanel();
    if (ds.action === 'back' && panelHistory.length) {
      const previous = panelHistory.pop();
      panelView = null;
      showView(previous);
    }
    if (ds.action === 'drafts') showDrafts();
    if (ds.action === 'coverage') showCoverage();
    if (ds.action === 'add-task') addTask();
    if (ds.action === 'add-project') addProject();
    if (ds.editProject) { toggleProjectEditor(ds.editProject); return; }
    if (ds.archiveProject) setProjectArchived(ds.archiveProject, true, panel.contains(button));
    if (ds.restoreProject) setProjectArchived(ds.restoreProject, false, panel.contains(button));
    if (ds.archiveDraft) setDraftArchived(ds.archiveDraft, true);
    if (ds.restoreDraft) setDraftArchived(ds.restoreDraft, false);
    if (ds.draftPosted && ['true', 'false'].includes(ds.posted)) setDraftPosted(ds.draftPosted, ds.posted === 'true');
    if (['save-html', 'export-state'].includes(ds.action)) {
      if (!historyLoaded) await window.WorkboardHistoryReady;
      if (viewingDate) return;
      captureHistory();
      await historyWrite;
      if (viewingDate) return;
      if (ds.action === 'save-html') saveHTML();
      else download(JSON.stringify({schemaVersion:1, type:'workboard-backup', state:Model.validate(state), history:archive}),
        `Workboard-backup-${localToday()}.json`, 'application/json');
    }
    if (ds.action === 'import-state') document.getElementById('import-file').click();
    if (ds.project) showProject(ds.project);
    if (ds.draft) showDraft(ds.draft);
    if (ds.plan) showTaskPlan(ds.plan);
    if (ds.radar) showRadar(ds.radar);
    if (ds.update) showUpdate(ds.update);
    if (ds.accept) {
      const fromPanel = panel.contains(button);
      patch('tasks', ds.accept, {accepted: true, plannedDate: localToday()});
      updateTaskViews();
      (fromPanel ? panel : app).querySelector(`[data-plan="${ds.accept}"]`)?.focus({preventScroll:true});
      notify('已加入今天');
    }
    if (ds.hide) { patch('tasks', ds.hide, {hidden: true}); renderTasks(); closePanel(); }
    if (ds.restore) { patch('tasks', ds.restore, {hidden: false}); renderTasks(); }
    if (ds.setDate) {
      const value = document.getElementById('planned-date').value;
      if (!Model.date(value)) return notify('请选择有效的日期。');
      patch('tasks', ds.setDate, {plannedDate: value, accepted: true});
      renderTasks();
      closePanel();
    }
    if (ds.copy) {
      const text = document.getElementById('draft-body').value;
      try { await navigator.clipboard.writeText(text); notify('已复制草稿；未发送。'); }
      catch { document.getElementById('draft-body').select(); notify('浏览器未允许直接复制，文字已选中，请按 ⌘C / Ctrl+C。'); }
    }
    if (ds.downloadDraft) {
      const d = data.drafts.find(d => d.id === ds.downloadDraft);
      const figma = data.sources.find(s => s.id === d.figmaSourceId);
      const publishedUrl = draftPublishedUrl(d);
      const imported = d.publication?.kind === 'imported-channel-post';
      const attribution = imported ? `Original post: ${d.publication.publishedAt.slice(0, 10)} · ${d.publication.author}\n\n` : '';
      const content = `${attribution}Project Title\n${document.getElementById('draft-title').value}\n\nProject Description\n${document.getElementById('draft-body').value}\n\nLinks\n${figma || !imported ? `Figma: ${figma?.url || '待补'}\n` : ''}${publishedUrl ? `${new URL(publishedUrl).origin === 'https://teams.microsoft.com' ? 'Teams' : 'Published post'}: ${publishedUrl}\n` : ''}`;
      download(content, `${ds.downloadDraft}.txt`, 'text/plain;charset=utf-8');
    }
    if (ds.copyFigma) {
      const d = data.drafts.find(d => d.id === ds.copyFigma);
      const figma = data.sources.find(s => s.id === d.figmaSourceId);
      if (figma) {
        try { await navigator.clipboard.writeText(figma.url); notify('已复制 Figma link'); }
        catch { notify('复制未获允许；可右键 Figma 链接复制地址。'); }
      }
    }
    if (ds.resetDraft && !draftArchived(ds.resetDraft) && confirm(window.WorkboardI18n.t('恢复助手初稿的标题和描述？你的当前编辑将被替换；建议先下载 .txt。'))) {
      const d = data.drafts.find(d => d.id === ds.resetDraft);
      patch('drafts', ds.resetDraft, {body: d.body, title: d.title});
      showDraft(ds.resetDraft);
    }
  });
  document.addEventListener('change', event => {
    if (viewingDate) return;
    const el = event.target;
    if (el.dataset.check) {
      const wasInMain = app.contains(el);
      patch('tasks', el.dataset.check, {done: el.checked, completedOn: el.checked ? Model.localDate() : null, completionDateBasis:'checked'});
      updateTaskViews();
      if (wasInMain) {
        const replacement = app.querySelector(`[data-check="${el.dataset.check}"]`);
        if (replacement) {
          const details = replacement.closest('details');
          if (details) details.open = true;
          replacement.focus({preventScroll: true});
        }
      }
      const task = allTasks().find(t => t.id === el.dataset.check);
      notify(el.checked ? taskKind(task || {}).done : '已恢复为待处理');
    }
    if (el.hasAttribute('data-cycle-option')) {
      const picker = el.closest('[data-cycle-picker]');
      if (!picker?.dataset.id) return; // New project choices are saved on submit.
      const id = picker.dataset.id;
      const saved = patch('projects', id, () => {
        const selected = new Set(cycleValues(Model.projectCycle(project(id), state)));
        if (el.checked) selected.add(el.value);
        else selected.delete(el.value);
        const cycle = orderedCycles([...selected]).join(' / ') || null;
        if (!Model.cycle(cycle)) return null;
        return {cycle};
      });
      syncCyclePicker(picker, Model.projectCycle(project(id), state));
      renderProjects();
      if (activePage === 'memory') renderMemory();
      return notify(saved ? '已保存' : 'Cycle 最多 40 字，请先取消部分选项。');
    }
    if (['status', 'startDate'].includes(el.dataset.projectField)) {
      const field = el.dataset.projectField;
      const value = field === 'startDate' ? el.value || null : el.value;
      if (field === 'startDate' && value && !Model.date(value)) return notify('请选择有效的实际开始日期。');
      if (field === 'status' && !Object.hasOwn(labels, value)) return;
      patch('projects', el.dataset.id, {[field]: value});
      renderProjects();
      if (activePage === 'memory') renderMemory();
      notify('已保存');
    }
  });
  document.addEventListener('input', event => {
    if (viewingDate) return;
    const el = event.target;
    if ((el.dataset.draftEdit || el.dataset.draftTitle) && draftArchived(el.dataset.draftEdit || el.dataset.draftTitle)) return;
    if (el.dataset.draftEdit) {
      patch('drafts', el.dataset.draftEdit, {body: el.value});
      if (activePage === 'drafts') renderDrafts();
      updateDraftSaveError();
    }
    if (el.dataset.draftTitle) {
      const id = el.dataset.draftTitle;
      // Keep old body-only backups intact; title editing must never reformat user text.
      patch('drafts', id, {title: el.value});
      if (activePage === 'drafts') renderDrafts();
      updateDraftSaveError();
    }
    if (el.dataset.projectField === 'note') patch('projects', el.dataset.id, {note: el.value});
  });
  document.addEventListener('submit', event => {
    if (viewingDate) return event.preventDefault();
    if (event.target.id === 'add-project-form') {
      event.preventDefault();
      const name = document.getElementById('new-project-name').value.trim();
      const description = document.getElementById('new-project-description').value.trim();
      const startDate = document.getElementById('new-project-start').value || null;
      const cycle = [...event.target.querySelectorAll('[data-cycle-option]')].filter(input => input.checked).map(input => input.value).join(' / ') || null;
      if (!name || name.length > 240 || description.length > 1200 || (startDate && !Model.date(startDate)) || !Model.cycle(cycle))
        return notify('请填写项目名称，并检查描述、开始日期及 Cycle。');
      const id = `manual-project-${crypto.randomUUID()}`;
      patch('customProjects', id, {id, name, description, startDate, cycle});
      renderProjects();
      closePanel();
      return;
    }
    if (event.target.id !== 'add-task-form') return;
    event.preventDefault();
    const title = document.getElementById('new-title').value.trim();
    const plannedDate = document.getElementById('new-date').value;
    if (!title || !Model.date(plannedDate)) return notify('请填写动作和有效日期。');
    const id = `manual-${crypto.randomUUID()}`;
    patch('customTasks', id, {id, title, projectId: document.getElementById('new-project').value || null, plannedDate});
    renderTasks();
    closePanel();
  });
  document.getElementById('import-file').addEventListener('change', async event => {
    if (viewingDate) return;
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 100000000) throw new Error('备份超过 100 MB，未导入。');
      const parsed = JSON.parse(await file.text());
      await window.WorkboardHistoryReady;
      // The user can enter history while the file/database is still loading.
      if (viewingDate) throw new Error('历史只读；请返回今天后再导入。');
      const incoming = Model.validate(parsed.type === 'workboard-backup' ? parsed.state : parsed);
      const incomingHistory = parsed.type === 'workboard-backup' ? History.validate(parsed.history) : History.empty();
      // Validate both before changing either store.
      const mergedHistory = History.merge(archive, incomingHistory);
      if (!confirm(window.WorkboardI18n.t('按记录时间合并个人状态？较新的记录会覆盖同一项较旧记录；不会改变项目来源或对外发送。'))) return;
      state = Model.observeCompleted(mergePersonalState(state, incoming), Model.localDate());
      archive = mergedHistory;
      // A deliberate validated import can repair an unreadable cache.
      storageFailure = '';
      try { localStorage.setItem(key, JSON.stringify(state)); }
      catch { storageFailure = '导入成功，但浏览器未能保存；请保存 HTML 副本。'; }
      captureHistory();
      queueHistorySave();
      render();
      closePanel();
      notify(storageFailure || '备份已合并。原始资料没有改变。');
    } catch (error) { notify(error.message || '无法读取备份，原状态未改动。'); }
    finally { input.value = ''; }
  });
  window.addEventListener('storage', event => {
    if (event.key !== key || !event.newValue) return;
    try {
      if (viewingDate) { liveState = mergePersonalState(liveState, JSON.parse(event.newValue)); return; }
      state = Model.observeCompleted(mergePersonalState(state, JSON.parse(event.newValue)), Model.localDate());
      updateTaskViews(); renderProjects(); captureHistory(); updateSaveLabel();
      if (activePage === 'drafts') renderDrafts();
      else updateDraftCount();
    }
    catch { notify('另一窗口的状态无法读取，已保留当前状态。'); }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !app.querySelector('#updates-date-menu')?.hidden && !event.defaultPrevented) {
      event.preventDefault();
      closeUpdatesHistory(true);
      return;
    }
    if (event.key === 'Escape' && (draggingProject || draggingTask)) {
      event.preventDefault();
      endTaskDrag();
      endProjectDrag();
      return;
    }
    const taskHandle = taskSortHandle(event.target);
    if (taskHandle && !viewingDate && !event.defaultPrevented && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const {kind, id} = taskHandle, groups = taskGroups(activeTasks());
      const ids = kind === 'task' ? groups.find(g => g.tasks.some(t => t.id === id))?.tasks.map(t => t.id) || []
        : groups.map(g => g.key);
      const target = ids[ids.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)];
      if (target) moveTasks(kind, id, target, event.key === 'ArrowDown');
      return;
    }
    const handle = event.target.closest('[data-reorder-project]');
    if (handle && !viewingDate && !event.defaultPrevented && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const ids = Model.sortProjects(activeProjects(), state).map(p => p.id);
      const index = ids.indexOf(handle.dataset.reorderProject);
      const target = ids[index + (event.key === 'ArrowUp' ? -1 : 1)];
      if (target) moveProject(ids[index], target, event.key === 'ArrowDown');
      return;
    }
    if (event.key === 'Escape' && !panel.hidden && !event.defaultPrevented) {
      // Let native controls consume Escape before closing the non-modal panel.
      if (event.target.matches('select, input[type="date"]')) return;
      event.preventDefault();
      closePanel();
    }
  });
  document.addEventListener('focusin', event => {
    if (!event.target.closest('.dateline-row')) closeUpdatesHistory();
  });
  // Roll over Today without replacing an open note or draft editor.
  window.addEventListener('focus', checkDay);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkDay();
  });
  render();
  persist(); // Also persist first-observed dates for pre-history check-offs.
  updateSaveLabel();
  window.WorkboardHistoryReady = historyStore.load().then(saved => {
    if (historyFailure) return;
    archive = History.merge(saved, archive);
    historyLoaded = true;
    captureHistory();
    queueHistorySave();
    if (panelView?.kind === 'history') showHistory();
    renderUpdatesHistory();
    return historyWrite;
  }).catch(() => {
    historyFailure = '本地历史不可用；本次记录仅在内存，请保存 HTML 副本或导出 JSON。';
    updateSaveLabel();
    if (panelView?.kind === 'history') showHistory();
    renderUpdatesHistory();
  });
  checkDay();
  window.WorkboardI18n?.init(document, liveData.boardId);
  // File-only app: no fetch, service worker, remote analytics or background refresh.
})();
