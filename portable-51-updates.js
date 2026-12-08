/* Read-only, source-backed daily information. No task completion state. */
(function (root) {
  'use strict';
  const types = {review: 'Project & review updates', channel: 'Channel updates', email: 'Email updates', figma: 'Figma updates'};
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const id = value => typeof value === 'string' && /^[a-zA-Z0-9_.-]{1,180}$/.test(value);
  function teamsThreadId(source) {
    if (source?.kind !== 'Teams') return null;
    try {
      const url = new URL(source.url);
      if (url.protocol !== 'https:' || url.hostname !== 'teams.microsoft.com' ||
          url.username || url.password) return null;
      const match = url.pathname.match(/^\/l\/message\/([^/]+)\/[^/]+$/);
      return match ? decodeURIComponent(match[1]) : null;
    } catch { return null; }
  }
  // A review is not necessarily a channel event. Match every attached Teams
  // message to the selected feed scope, not the broader known-source catalog.
  // This is a read-only projection: keep private-chat asks, evidence and history.
  function isChannelUpdate(item, sources, channels = root.WorkboardSelectedUpdateChannels || {}) {
    if (!['channel', 'review'].includes(item.kind) || !item.sources?.length) return false;
    const attached = item.sources.map(key => sources.find(source => source.id === key));
    if (attached.some(source => !source)) return false;
    const messages = attached.filter(source => source.kind === 'Teams');
    return messages.length > 0 && messages.every(source => {
      const threadId = teamsThreadId(source);
      return threadId !== null && Object.hasOwn(channels, threadId) && text(channels[threadId]);
    });
  }
  // Display-only lookup from saved, exact registry IDs. No network or changes to
  // source snapshots; never infer a channel (or sender) from a message label.
  function sourceName(source, channels = root.WorkboardUpdateChannels || {}) {
    const origin = source?.originName?.trim();
    if (origin && origin !== 'Teams') return origin;
    if (source?.kind === 'Teams') {
      const channelId = teamsThreadId(source);
      if (channelId && Object.hasOwn(channels, channelId)) return channels[channelId];
      return '频道名称待补';
    }
    return [origin, source?.displayKind, source?.kind].find(text) || '来源待补';
  }
  // Attribution belongs to the messages summarized, not the root post, owner,
  // mentions, or a guessed name parsed from a source label.
  function authorNames(item) {
    if (!['channel', 'review'].includes(item.kind)) return [];
    return [...new Set((item.authors || []).map(author => author.name.trim()))];
  }
  function validate(data) {
    if (data.updates === undefined) return; // Older source snapshots remain valid.
    if (!Array.isArray(data.updates) || data.updates.length > 3000) throw new Error('Invalid daily updates');
    const seen = new Set();
    for (const item of data.updates) {
      if (!id(item.id) || seen.has(item.id) || !Object.hasOwn(types, item.kind) ||
          !text(item.title) || !text(item.summary) || !Number.isFinite(Date.parse(item.occurredAt)) ||
          !Array.isArray(item.sources) || !item.sources.length ||
          item.sources.some(key => !data.sources.some(s => s.id === key)) ||
          !Array.isArray(item.projectIds) || item.projectIds.some(key => !data.projects.some(p => p.id === key)) ||
          (item.details !== undefined && (!Array.isArray(item.details) || item.details.some(x => !text(x)))) ||
          (item.relatedTaskIds !== undefined && (!Array.isArray(item.relatedTaskIds) ||
            item.relatedTaskIds.some(key => !data.tasks.some(t => t.id === key)))) ||
          (item.importance !== undefined && !['important', 'normal'].includes(item.importance)) ||
          !['live-read', 'previously-verified'].includes(item.evidence))
        throw new Error('Daily updates require dated, attributed source/project/task references');
      if (!item.sources.some(key => {
        const source = data.sources.find(s => s.id === key);
        try { const url = new URL(source.url); return url.protocol === 'https:' && !url.username && !url.password; }
        catch { return false; }
      })) throw new Error('Daily update needs an original HTTPS source link');
      if (item.authors !== undefined && (
        !Array.isArray(item.authors) || item.authors.length > 30 ||
        item.authors.some(author => !author || !text(author.name) || author.name.length > 160 ||
          !id(author.sourceId) || !item.sources.includes(author.sourceId) ||
          data.sources.find(source => source.id === author.sourceId)?.kind !== 'Teams')))
        throw new Error('Update authors need names verified against attached original Teams messages');
      seen.add(item.id);
    }
    if (data.updatesCoverage !== undefined) {
      const c = data.updatesCoverage;
      if (!c || !text(c.label) || !['partial', 'complete', 'unavailable'].includes(c.status) ||
          !Array.isArray(c.gaps) || c.gaps.some(x => !text(x)))
        throw new Error('Daily update coverage needs an honest status and gaps');
    }
  }
  const api = {types, validate, authorNames, sourceName, isChannelUpdate};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkboardUpdates = api;
})(globalThis);
