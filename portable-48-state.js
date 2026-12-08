/* Shared, dependency-free state model. Human state never changes source evidence. */
(function (root) {
  'use strict';
  const config = typeof module !== 'undefined' && module.exports
    ? require('../data/board.json') : root.WorkboardConfig;
  const BOARD_ID = config.boardId;
  const statusLabels = Object.freeze({
    planned: 'Planned', 'in-design': 'In design', 'design-done': 'Design done',
    'in-development': 'In development', 'in-flight': 'In flight',
    shipped: 'Shipped', 'on-hold': 'On hold'
  });
  // Accept old backups verbatim. Normalize only for current presentation; do
  // not timestamp a migration or rewrite archived personal/source records.
  const statuses = ['unknown', 'in-progress', ...Object.keys(statusLabels)];
  const normalizeStatus = status => status === 'in-progress' ? 'in-design' :
    Object.hasOwn(statusLabels, status) ? status : 'unknown';
  const projectStatus = (project, state = {}) =>
    normalizeStatus(state.projects?.[project.id]?.status || project.status);
  const statusTone = status => ({
    planned: 'planned', 'in-design': 'progress', 'design-done': 'success',
    'in-development': 'development', 'in-flight': 'flight',
    shipped: 'success', 'on-hold': 'warning'
  })[status] || '';
  const replies = ['unknown', 'needed', 'drafted', 'replied', 'not-needed'];
  const invalidKeys = new Set(['__proto__', 'prototype', 'constructor']);
  const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const date = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
    Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;
  const id = x => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(x) && !invalidKeys.has(x);
  const timestamp = x => typeof x === 'string' && Number.isFinite(Date.parse(x));
  const text = (x, max) => typeof x === 'string' && x.length <= max;
  // Cycle is a project iteration label, not a calendar-derived quarter.
  const cycle = x => x === null || (text(x, 40) && x.trim() === x && x.length > 0);
  function empty() {
    return {schemaVersion: 1, boardId: BOARD_ID, tasks: {}, projects: {}, drafts: {}, customTasks: {}, customProjects: {}, projectOrder: null, taskOrder: null};
  }
  function validate(input) {
    if (!plain(input) || input.schemaVersion !== 1 || input.boardId !== BOARD_ID)
      throw new Error('这不是此看板支持的备份文件。');
    const out = empty();
    const allowed = new Set(Object.keys(out));
    if (Object.keys(input).some(k => !allowed.has(k))) throw new Error('备份包含未知字段。');
    // One timestamped ordering record; older v1 backups may omit it.
    for (const field of ['projectOrder', 'taskOrder']) {
      if (input[field] == null) continue;
      const order = input[field];
      if (!plain(order) || Object.keys(order).some(k => !['ids', 'updatedAt'].includes(k)) ||
          !timestamp(order.updatedAt) || !Array.isArray(order.ids) || order.ids.length > 6000 ||
          order.ids.some(value => !id(value)) || new Set(order.ids).size !== order.ids.length)
        throw new Error(`${field === 'taskOrder' ? '待办' : '项目'}排序记录无效。`);
      out[field] = {ids: [...order.ids], updatedAt: order.updatedAt};
    }
    for (const group of ['tasks', 'projects', 'drafts', 'customTasks', 'customProjects']) {
      const value = input[group] || {};
      if (!plain(value) || Object.keys(value).length > 3000) throw new Error('备份格式或数量不正确。');
      for (const [key, record] of Object.entries(value)) {
        if (!id(key) || !plain(record) || !timestamp(record.updatedAt)) throw new Error('记录 ID 或时间无效。');
        const fields = {
          tasks: ['done', 'completedOn', 'completionDateBasis', 'plannedDate', 'hidden', 'accepted', 'updatedAt'],
          projects: ['status', 'reply', 'startDate', 'cycle', 'archived', 'note', 'updatedAt'],
          drafts: ['body', 'title', 'archived', 'posted', 'updatedAt'],
          customTasks: ['id', 'title', 'projectId', 'plannedDate', 'updatedAt'],
          customProjects: ['id', 'name', 'description', 'startDate', 'cycle', 'updatedAt']
        }[group];
        if (Object.keys(record).some(k => !fields.includes(k))) throw new Error('记录包含未知字段。');
        for (const k of ['done', 'hidden', 'accepted', 'archived', 'posted']) {
          if (k in record && typeof record[k] !== 'boolean') throw new Error('勾选状态无效。');
        }
        for (const k of ['plannedDate', 'startDate']) {
          if (k in record && !(k === 'startDate' && record[k] === null) && !date(record[k])) throw new Error('日期无效。');
        }
        if ('cycle' in record && !cycle(record.cycle)) throw new Error('Cycle 需为 1–40 字的标签，或留空。');
        if ('completedOn' in record && record.completedOn !== null && !date(record.completedOn))
          throw new Error('完成日期无效。');
        if ('completionDateBasis' in record && !['checked', 'first-observed'].includes(record.completionDateBasis))
          throw new Error('完成日期依据无效。');
        if ('status' in record && !statuses.includes(record.status)) throw new Error('执行状态无效。');
        if ('reply' in record && !replies.includes(record.reply)) throw new Error('回复状态无效。');
        if ('note' in record && !text(record.note, 12000)) throw new Error('备注过长。');
        if (group === 'drafts' && !text(record.body, 60000)) throw new Error('草稿无效或过长。');
        if (group === 'drafts' && 'title' in record && !text(record.title, 240))
          throw new Error('草稿标题无效或过长。');
        if (group === 'customTasks' && (record.id !== key || !text(record.title, 240) ||
            !record.title.trim() || !date(record.plannedDate) ||
            (record.projectId !== null && !id(record.projectId)))) throw new Error('自建任务无效。');
        // Optional group for older v1 backups. Source-backed projects remain separate.
        if (group === 'customProjects' && (record.id !== key || !key.startsWith('manual-project-') ||
            !text(record.name, 240) || !record.name.trim() ||
            ('description' in record && !text(record.description, 1200))))
          throw new Error('自建项目无效或过长。');
        out[group][key] = {...record};
      }
    }
    return out;
  }
  function merge(...states) {
    const out = empty();
    for (const state of states) {
      const valid = validate(state);
      for (const field of ['projectOrder', 'taskOrder'])
        if (valid[field] && (!out[field] ||
            Date.parse(valid[field].updatedAt) >= Date.parse(out[field].updatedAt)))
          out[field] = {...valid[field], ids: [...valid[field].ids]};
      for (const group of ['tasks', 'projects', 'drafts', 'customTasks', 'customProjects']) {
        for (const [key, record] of Object.entries(valid[group])) {
          // Legacy editors/backups lack optional draft lifecycle fields. Keep
          // them when merging newer text; explicit false still restores a draft.
          if (group === 'drafts') {
            const previous = out[group][key];
            out[group][key] = !previous || Date.parse(record.updatedAt) >= Date.parse(previous.updatedAt)
              ? {...previous, ...record} : {...record, ...previous};
          } else if (!out[group][key] || Date.parse(record.updatedAt) >= Date.parse(out[group][key].updatedAt))
            out[group][key] = {...record};
        }
      }
    }
    return out;
  }
  function projectDate(project, state) {
    const override = state.projects[project.id];
    return override && 'startDate' in override ? override.startDate : project.startDate;
  }
  function projectCycle(project, state) {
    const override = state.projects[project.id];
    // Explicit null means the user cleared it; do not revive a source default.
    return override && 'cycle' in override ? override.cycle : project.cycle || null;
  }
  function orderedCycles(values) {
    // Display newest numbered cycles first; keep custom labels intact and stable.
    // Sort a copy: rendering must never rewrite source or personal cycle records.
    return [...new Set(values)].sort((a, b) => {
      const numberedA = /^C\d+$/i.test(a), numberedB = /^C\d+$/i.test(b);
      if (numberedA && numberedB) return b.localeCompare(a, 'en', {numeric: true, sensitivity: 'base'});
      return Number(numberedB) - Number(numberedA);
    });
  }
  const isArchivedProject = (project, state) => state.projects[project.id]?.archived === true;
  function sortProjects(projects, state) {
    const ranks = new Map((state.projectOrder?.ids || []).map((id, index) => [id, index]));
    return [...projects].sort((a, b) => {
      // New projects follow the saved order; missing IDs remain in state for later refreshes.
      if (ranks.has(a.id) || ranks.has(b.id))
        return (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity);
      const ad = projectDate(a, state), bd = projectDate(b, state);
      if (!ad && !bd) return 0; // Preserve source order; never invent a start date.
      if (!ad) return 1;
      if (!bd) return -1;
      return ad.localeCompare(bd);
    });
  }
  function sortTasks(tasks, state, fallback = () => 0) {
    const ranks = new Map((state.taskOrder?.ids || []).map((id, index) => [id, index]));
    return [...tasks].sort((a, b) => {
      if (ranks.has(a.id) || ranks.has(b.id))
        return (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity);
      return fallback(a, b);
    });
  }
  function localDate(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(now);
  }
  function observeCompleted(state, day) {
    if (!date(day)) throw new Error('观察日期无效。');
    const out = validate(state);
    for (const record of Object.values(out.tasks))
      if (record.done && !record.completedOn) {
        // Legacy updatedAt can be a note/date edit, not a completion time.
        record.completedOn = day;
        record.completionDateBasis = 'first-observed';
      }
    return out;
  }
  const isArchivedTask = (task, day) => Boolean(task.done && task.completedOn && task.completedOn < day);
  const api = {BOARD_ID, statusLabels, normalizeStatus, projectStatus, statusTone,
    empty, validate, merge, date, cycle, sortProjects, sortTasks, projectDate, projectCycle, orderedCycles,
    isArchivedProject, localDate, observeCompleted, isArchivedTask};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardState = api;
})(globalThis);
