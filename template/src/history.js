/* Offline daily snapshots. Source versions and image assets are deduplicated.
 * History is separate from live state and never merged back into live work.
 */
(function (root) {
  'use strict';
  const Model = typeof module !== 'undefined' && module.exports ? require('./state.js') : root.WorkboardState;
  const Reviews = typeof module !== 'undefined' && module.exports ? require('./reviews.js') : root.WorkboardReviews;
  const Updates = typeof module !== 'undefined' && module.exports ? require('./updates.js') : root.WorkboardUpdates;
  const clone = value => JSON.parse(JSON.stringify(value));
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const iso = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
  const safeKey = value => typeof value === 'string' && /^[a-zA-Z0-9_.-]{1,180}$/.test(value) &&
    !['__proto__', 'constructor', 'prototype'].includes(value);
  function hash(text) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 16777619);
      b = Math.imul(b, 33) ^ c;
    }
    return `v${(a >>> 0).toString(16)}-${(b >>> 0).toString(16)}-${text.length}`;
  }
  const packed = new WeakMap();
  function pack(data) {
    if (packed.has(data)) return packed.get(data);
    const source = clone(data), assets = {}, images = {};
    for (const [name, image] of Object.entries(source.images || {})) {
      const key = hash(image);
      if (assets[key] && assets[key] !== image) throw new Error('历史图片标识冲突，未覆盖。');
      assets[key] = image;
      images[name] = key;
    }
    delete source.images;
    const value = {data: source, images};
    const result = {id: hash(JSON.stringify(value)), source: value, assets};
    packed.set(data, result);
    return result;
  }
  function empty() {
    return {schemaVersion: 1, boardId: Model.BOARD_ID, days: {}, sourceDays: {}, sources: {}, assets: {}};
  }
  function validate(input) {
    if (!plain(input) || input.schemaVersion !== 1 || input.boardId !== Model.BOARD_ID ||
        Object.keys(input).some(k => !['schemaVersion', 'boardId', 'days', 'sourceDays', 'sources', 'assets'].includes(k)))
      throw new Error('历史备份格式不正确。');
    for (const group of ['days', 'sources', 'assets'])
      if (!plain(input[group]) || Object.keys(input[group]).length > 10000) throw new Error('历史记录格式或数量不正确。');
    for (const [id, asset] of Object.entries(input.assets))
      if (!safeKey(id) || typeof asset !== 'string' || !/^data:image\/png;base64,[a-zA-Z0-9+/=\s]+$/.test(asset))
        throw new Error('历史图片无效。');
    for (const [id, source] of Object.entries(input.sources)) {
      if (!safeKey(id) || !plain(source) || !plain(source.data) || !plain(source.images) ||
          Object.keys(source).some(k => !['data', 'images'].includes(k))) throw new Error('历史来源格式不正确。');
      const data = source.data;
      if (data.boardId !== Model.BOARD_ID || !Model.date(data.snapshotDate) || 'images' in data ||
          ['tasks', 'projects', 'sources', 'drafts', 'meetings', 'coverage', 'notes', 'questions'].some(k => !Array.isArray(data[k])))
        throw new Error('历史来源缺少必要字段。');
      for (const kind of ['tasks', 'projects', 'drafts', 'sources']) {
        if (new Set(data[kind].map(v => v.id)).size !== data[kind].length ||
            data[kind].some(v => !plain(v) || !safeKey(v.id))) throw new Error('历史事项 ID 无效。');
      }
      for (const item of [...data.projects, ...data.tasks, ...data.drafts])
        if (!Array.isArray(item.sources) || item.sources.some(id => !data.sources.some(s => s.id === id)))
          throw new Error('历史来源引用缺失。');
      const projectExists = id => data.projects.some(p => p.id === id);
      for (const item of [...data.tasks, ...data.drafts])
        if (item.projectId && !projectExists(item.projectId)) throw new Error('历史项目引用缺失。');
      for (const p of data.projects)
        if (typeof p.name !== 'string' || typeof p.signoff !== 'string' || !Array.isArray(p.waiting) ||
            (p.presentation?.dependencies != null && (!Array.isArray(p.presentation.dependencies) ||
              p.presentation.dependencies.some(d => !plain(d) || typeof d.text !== 'string'))))
          throw new Error('历史项目格式不正确。');
      for (const t of data.tasks) {
        if (typeof t.title !== 'string' || !Model.date(t.plannedDate) ||
            ['relatedProjectIds', 'detailPoints', 'primarySources', 'reviewRefs'].some(k => k in t && !Array.isArray(t[k])) ||
            (t.relatedProjectIds || []).some(id => !projectExists(id)) ||
            (t.primarySources || []).some(id => !t.sources.includes(id)))
          throw new Error('历史待办格式不正确。');
        for (const ref of t.reviewRefs || []) {
          const meeting = data.meetings.find(m => m.id === ref.meetingId);
          if (!meeting || !Array.isArray(ref.followupIds) ||
              ref.followupIds.some(id => !meeting.followups?.some(f => f.id === id)))
            throw new Error('历史评审引用缺失。');
        }
      }
      // Historical Wins can stand alone; do not invent an ongoing project to import a post.
      for (const d of data.drafts)
        if ((!projectExists(d.projectId) && !(d.kind === 'Celebrate Wins' && d.projectId === null)) ||
            typeof d.title !== 'string' || typeof d.body !== 'string' ||
            (d.figmaSourceId && !d.sources.includes(d.figmaSourceId))) throw new Error('历史草稿格式不正确。');
      if (data.coverage.some(c => !plain(c)) || data.questions.some(q => typeof q !== 'string') ||
          data.notes.some(n => typeof n !== 'string')) throw new Error('历史说明格式不正确。');
      if (data.meetings.some(m => !plain(m) || !plain(m.projectScopes) ||
          ['discussion', 'feedback', 'followups'].some(k => !Array.isArray(m[k]))))
        throw new Error('历史评审格式不正确。');
      Reviews.validate(data);
      (typeof module !== 'undefined' && module.exports ? require('./work.js') : root.WorkboardWork)?.validate(data);
      Updates.validate(data);
      for (const [name, asset] of Object.entries(source.images))
        if (!safeKey(name) || !safeKey(asset) || !Object.hasOwn(input.assets, asset)) throw new Error('历史图片引用缺失。');
    }
    // Optional in older backups. Source snapshots are never personal activity.
    const sourceDays = 'sourceDays' in input ? input.sourceDays : {};
    if (!plain(sourceDays) || Object.keys(sourceDays).length > 10000)
      throw new Error('资料快照格式或数量不正确。');
    for (const [day, entry] of Object.entries(sourceDays)) {
      if (!Model.date(day) || !plain(entry) || !safeKey(entry.sourceId) ||
          !Object.hasOwn(input.sources, entry.sourceId) ||
          input.sources[entry.sourceId].data.snapshotDate !== day ||
          !iso(entry.sourceBuiltAt) || !iso(entry.archivedAt) ||
          day > Model.localDate(new Date(entry.sourceBuiltAt)) ||
          Date.parse(entry.archivedAt) < Date.parse(entry.sourceBuiltAt) ||
          !['build', 'backup'].includes(entry.origin) ||
          Object.keys(entry).some(k => !['sourceId', 'sourceBuiltAt', 'archivedAt', 'origin'].includes(k)))
        throw new Error('资料快照日期或来源无效；不能包含个人勾选。');
    }
    const out = {...input, days: {}, sourceDays: clone(sourceDays)};
    for (const [day, entry] of Object.entries(input.days)) {
      if (!Model.date(day) || !plain(entry) || !iso(entry.capturedAt) || !iso(entry.sourceBuiltAt) ||
          Model.localDate(new Date(entry.capturedAt)) !== day ||
          !safeKey(entry.sourceId) || !Object.hasOwn(input.sources, entry.sourceId) ||
          Object.keys(entry).some(k => !['capturedAt', 'sourceBuiltAt', 'sourceId', 'state'].includes(k)))
        throw new Error('历史日期或快照引用无效。');
      out.days[day] = {...entry, state: Model.validate(entry.state)};
    }
    return out;
  }
  function merge(...archives) {
    const out = empty();
    for (const archive of archives) {
      const current = validate(archive);
      for (const group of ['sources', 'assets'])
        for (const [id, value] of Object.entries(current[group])) {
          if (out[group][id] && JSON.stringify(out[group][id]) !== JSON.stringify(value))
            throw new Error('历史内容标识冲突，原记录未覆盖。');
          out[group][id] = value;
        }
      for (const [day, entry] of Object.entries(current.days)) {
        const old = out.days[day];
        if (!old) out.days[day] = {...entry, state: Model.validate(entry.state)};
        else {
          const latest = Date.parse(entry.capturedAt) >= Date.parse(old.capturedAt) ? entry : old;
          const source = Date.parse(entry.sourceBuiltAt) >= Date.parse(old.sourceBuiltAt) ? entry : old;
          out.days[day] = {...latest, sourceId: source.sourceId, sourceBuiltAt: source.sourceBuiltAt,
            state: Model.merge(old.state, entry.state)};
        }
      }
      for (const [day, entry] of Object.entries(current.sourceDays)) {
        const old = out.sourceDays[day];
        const sameBuild = old && Date.parse(entry.sourceBuiltAt) === Date.parse(old.sourceBuiltAt);
        if (sameBuild && old.sourceId !== entry.sourceId)
          throw new Error('资料快照版本冲突，原记录未覆盖。');
        // Rebuilding identical content does not pretend it was freshly collected.
        const replace = !old || (old.sourceId === entry.sourceId
          ? Date.parse(entry.sourceBuiltAt) < Date.parse(old.sourceBuiltAt) ||
            (sameBuild && Date.parse(entry.archivedAt) < Date.parse(old.archivedAt))
          : Date.parse(entry.sourceBuiltAt) > Date.parse(old.sourceBuiltAt));
        if (replace) out.sourceDays[day] = {...entry};
      }
    }
    return out;
  }
  function capture(archive, data, state, now, sourceBuiltAt) {
    const bundle = pack(data), day = Model.localDate(new Date(now));
    const candidate = empty();
    candidate.assets = bundle.assets;
    candidate.sources[bundle.id] = bundle.source;
    candidate.days[day] = {capturedAt: now, sourceId: bundle.id, sourceBuiltAt, state: Model.validate(state)};
    const old = archive.days[day];
    if (old?.sourceId === bundle.id && old.sourceBuiltAt === sourceBuiltAt &&
        JSON.stringify(old.state) === JSON.stringify(candidate.days[day].state))
      return archive;
    return merge(archive, candidate);
  }
  function captureSource(archive, data, sourceBuiltAt, archivedAt, origin = 'build') {
    const bundle = pack(data), candidate = empty();
    candidate.assets = bundle.assets;
    candidate.sources[bundle.id] = bundle.source;
    candidate.sourceDays[data.snapshotDate] = {sourceId: bundle.id, sourceBuiltAt, archivedAt, origin};
    return merge(archive, candidate);
  }
  function dates(archive) {
    return [...new Set([...Object.keys(archive.days), ...Object.keys(archive.sourceDays || {})])].sort().reverse();
  }
  function restore(archive, day, kind = 'personal') {
    // Prefer an actual saved day; offer the independent source version separately.
    const sourceOnly = kind === 'source' || !archive.days[day];
    const entry = sourceOnly ? archive.sourceDays?.[day] : archive.days[day];
    if (!entry) throw new Error('这一天没有保存记录。');
    const source = archive.sources[entry.sourceId], data = clone(source.data);
    data.images = Object.fromEntries(Object.entries(source.images).map(([name, id]) => [name, archive.assets[id]]));
    return {data, state: sourceOnly ? Model.empty() : Model.validate(entry.state),
      capturedAt: sourceOnly ? null : entry.capturedAt, sourceOnly};
  }
  // IndexedDB is local browser storage, not a server. A failed transaction leaves
  // previous history intact; the caller keeps its in-memory copy for export.
  function store(indexedDB) {
    let opening;
    function open() {
      if (!indexedDB) return Promise.reject(new Error('浏览器不支持本地历史存储。'));
      return opening ||= new Promise((resolve, reject) => {
        const request = indexedDB.open(`workboard-${Model.BOARD_ID}-history-v1`, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('history');
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('历史存储被其他页面占用。'));
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => db.close();
          resolve(db);
        };
      });
    }
    async function transact(candidate) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('history', candidate ? 'readwrite' : 'readonly');
        const records = tx.objectStore('history'), read = records.get('archive');
        let result, failure;
        read.onsuccess = () => {
          try {
            result = read.result ? validate(read.result) : empty();
            if (candidate) {
              result = merge(result, candidate);
              records.put(result, 'archive');
            }
          } catch (error) { failure = error; tx.abort(); }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = tx.onerror = () => reject(failure || tx.error || new Error('历史保存失败。'));
      });
    }
    return {load: () => transact(), save: archive => transact(validate(archive))};
  }
  const api = {empty, validate, merge, capture, captureSource, dates, restore, store};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardHistory = api;
})(globalThis);
