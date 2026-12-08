import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {loadMemoryThumbnails} from './memory-thumbnails.mjs';
import {loadNavigationIcons} from './navigation-icons.mjs';
import {loadPeopleAvatars} from './people-avatars.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const Model = createRequire(import.meta.url)('../src/state.js');
const History = createRequire(import.meta.url)('../src/history.js');
const sourceJSON = read('data/board.json');
const data = JSON.parse(sourceJSON);
const radarJSON = read('data/product-radar.json');
const registryJSON = read('data/source-registry.json');
const registry = JSON.parse(registryJSON);
// Only names and exact channel IDs enter the offline UI, not collection audits.
const selectedUpdateChannels = Object.fromEntries(
  (registry.dailyUpdatesChannelScope?.channels || []).map(entry => [entry.channelId, entry.name])
);
const updateChannels = Object.fromEntries([
  ...Object.entries(registry.verifiedChannelLocators || {}).map(([id, entry]) => [id, entry.channelName]),
  ...Object.entries(selectedUpdateChannels)
]);
const radar = createRequire(import.meta.url)('../src/radar.js').validate(JSON.parse(radarJSON));
const memoryThumbnails = loadMemoryThumbnails(root);
const peopleAvatars = loadPeopleAvatars(root);
const navigationIcons = loadNavigationIcons(root);
createRequire(import.meta.url)('../src/reviews.js').validate(data);
createRequire(import.meta.url)('../src/updates.js').validate(data);
createRequire(import.meta.url)('../src/resources.js').validate(data);
createRequire(import.meta.url)('../src/product-memory.js').validate(data);
const scriptJSON = x => JSON.stringify(x).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
for (const collection of ['projects', 'tasks', 'drafts', 'sources']) {
  const ids = data[collection].map(x => x.id);
  if (new Set(ids).size !== ids.length) throw new Error(`Duplicate IDs: ${collection}`);
}
for (const item of [...data.projects, ...data.tasks, ...data.drafts]) {
  if (item.projectId && !data.projects.some(p => p.id === item.projectId)) throw new Error('Unknown project');
  if (item.sources.some(id => !data.sources.some(s => s.id === id))) throw new Error('Unknown source');
}
if (!Model.date(data.snapshotDate)) throw new Error('Snapshot date required');
for (const project of data.projects) {
  if (project.cycle !== undefined && !Model.cycle(project.cycle))
    throw new Error('Project cycle must be a bounded iteration label or null');
  if (project.cycle && (!project.sources.includes(project.cycleSourceId) || !project.cycleBasis?.trim()))
    throw new Error('Source project cycle needs an attributed source and basis');
  const view = project.presentation;
  if (!view) continue;
  if (!view.description?.trim() || !view.next?.trim() || !Array.isArray(view.dependencies) ||
      view.dependencies.some(item => !item.text?.trim() || !item.waitingIndexes?.length ||
        item.waitingIndexes.some(i => !Number.isInteger(i) || !project.waiting[i])))
    throw new Error('Project presentation needs concise copy and attributed dependencies');
  if (project.image && (!view.previewCaption?.trim() || !view.previewAlt?.trim()))
    throw new Error('Project previews need provenance captions and alternative text');
}
for (const task of data.tasks) {
  if (task.context !== undefined && (typeof task.context !== 'string' || !task.context.trim()))
    throw new Error('Task context must be nonempty text');
  if (task.sourceDescriptions !== undefined &&
      (!task.sourceDescriptions || typeof task.sourceDescriptions !== 'object' ||
        Array.isArray(task.sourceDescriptions) ||
        Object.entries(task.sourceDescriptions).some(([id, text]) =>
          !task.sources.includes(id) || typeof text !== 'string' || !text.trim())))
    throw new Error('Task source descriptions must describe attributed sources');
  if (task.detailPoints !== undefined &&
      (!Array.isArray(task.detailPoints) || !task.detailPoints.length ||
        task.detailPoints.some(point => typeof point !== 'string' || !point.trim())))
    throw new Error('Task detail points must be a nonempty list of text');
  if (!['reply', 'action', 'awareness', 'design'].includes(task.kind))
    throw new Error('Task kind required');
  if (!Model.date(task.plannedDate)) throw new Error('Task planning date required');
  if (!task.urgency || !['high', 'medium', 'low', 'unknown'].includes(task.urgency.level) ||
      !task.urgency.reason?.trim() || !Model.date(task.urgency.assessedOn) ||
      !Array.isArray(task.urgency.sources) || !task.urgency.sources.length ||
      task.urgency.sources.some(id => !task.sources.includes(id)))
    throw new Error('Urgency requires a dated explanation and attributed sources');
  if (task.urgency.level === 'high' &&
      !['imminent-deadline', 'current-blocker', 'explicit-urgent-request'].includes(task.urgency.driver))
    throw new Error('High urgency requires a specific time-sensitive driver');
  if (task.deadline && (!Model.date(task.deadline.date) || !task.sources.includes(task.deadline.sourceId)))
    throw new Error('Deadline requires its own date and source, separate from plannedDate');
  if (task.primarySources && (!Array.isArray(task.primarySources) ||
      task.primarySources.some(id => !task.sources.includes(id))))
    throw new Error('Primary links must reference task evidence');
  const projects = [task.projectId, ...(task.relatedProjectIds || [])].filter(Boolean);
  if (new Set(projects).size !== projects.length || projects.some(id => !data.projects.some(p => p.id === id)))
    throw new Error('Invalid related task projects');
  for (const ref of task.reviewRefs || []) {
    const meeting = data.meetings.find(m => m.id === ref.meetingId);
    if (!meeting || !task.sources.includes(meeting.sourceId) || !ref.followupIds.length ||
        new Set(ref.followupIds).size !== ref.followupIds.length ||
        ref.followupIds.some(id => !meeting.followups.some(f => f.id === id && f.projectIds.some(id => projects.includes(id)))))
      throw new Error('Task review reference must point to attributed project evidence');
  }
}
data.images = {};
for (const draft of data.drafts) {
  if (draft.kind === 'Aperture') {
    const source = data.sources.find(s => s.id === draft.figmaSourceId);
    if (!source || !draft.sources.includes(source.id))
      throw new Error('Aperture draft requires an attributed Figma link');
    const url = new URL(source.url);
    if (url.protocol !== 'https:' || !['figma.com', 'www.figma.com'].includes(url.hostname) ||
        !/^\/(design|file|proto)\//.test(url.pathname) || url.username || url.password)
      throw new Error('Aperture Figma link must point to a Figma design or prototype');
    if (!draft.title?.trim() || !draft.body?.trim())
      throw new Error('Aperture project title and description required');
  }
}
// Evidence screenshots travel with saved HTML; no private file link is needed at runtime.
const images = new Set([...data.drafts.map(d => d.image), ...data.sources.map(s => s.image), ...data.projects.map(p => p.image)].filter(Boolean));
for (const image of images) {
  if (path.basename(image) !== image || !image.endsWith('.png')) throw new Error('Invalid embedded image');
  const bytes = fs.readFileSync(path.join(root, 'assets/previews', image));
  data.images[image] = 'data:image/png;base64,' + bytes.toString('base64');
}
let initial = Model.empty();
const stateFlag = process.argv.indexOf('--state');
if (stateFlag < 0 || !process.argv[stateFlag + 1])
  throw new Error('Pass --state with validated current personal state; stateless builds are disabled.');
let history = History.empty();
const existing = fs.existsSync(path.join(root, 'index.html')) ? read('index.html') : '';
const embeddedState = existing.match(/<script[^>]*id="initial-state"[^>]*>(.*?)<\/script>/s);
if (existing && !embeddedState) throw new Error('Existing personal state is missing; output not replaced.');
if (embeddedState) initial = Model.validate(JSON.parse(embeddedState[1]));
const embeddedHistory = existing.match(/<script[^>]*id="initial-history"[^>]*>(.*?)<\/script>/s);
if (embeddedHistory) history = History.validate(JSON.parse(embeddedHistory[1]));
if (stateFlag >= 0) {
  const input = JSON.parse(fs.readFileSync(process.argv[stateFlag + 1], 'utf8'));
  initial = Model.merge(initial, input.type === 'workboard-backup' ? input.state : input);
  if (input.type === 'workboard-backup') history = History.merge(history, input.history);
}
const builtAt = new Date().toISOString();
// Persist source-only history even if nobody opens the page that day. These
// records use the source date, never a fabricated personal-activity timestamp.
if (existing) {
  const previousData = existing.match(/<script[^>]*id="board-data"[^>]*>(.*?)<\/script>/s);
  const previousBuild = existing.match(/<script[^>]*id="build-info"[^>]*>(.*?)<\/script>/s);
  if (!previousData || !previousBuild) throw new Error('Existing source/build metadata is missing; output not replaced.');
  history = History.captureSource(history, JSON.parse(previousData[1]),
    JSON.parse(previousBuild[1]).builtAt, builtAt);
}
history = History.captureSource(history, data, builtAt, builtAt);
const replacements = {
  CONFIG_CODE: `globalThis.WorkboardConfig = ${scriptJSON({boardId:data.boardId, timezone:data.timezone, language:data.language || 'en'})};`,
  TOKENS: read('assets/tokens/default.light.css'),
  THEME_CODE: `${read('src/theme.js')}\nWorkboardTheme.init(document, ${scriptJSON(data.boardId)});`,
  STYLES: `/* Fluent System Icons\n${read('assets/icons/LICENSE-MIT.txt')}*/\n` + read('src/styles.css')
    .replace('/*__CHECKMARK__*/', 'data:image/svg+xml,' + encodeURIComponent(read('assets/icons/checkmark-16-filled.svg')))
    ,
  DATA: scriptJSON(data),
  RADAR_DATA: scriptJSON(radar),
  STATE: scriptJSON(initial),
  HISTORY: scriptJSON(history),
  BUILD_INFO: scriptJSON({builtAt}),
  STATE_CODE: read('src/state.js'),
  WORK_CODE: read('src/work.js'),
  REVIEWS_CODE: read('src/reviews.js'),
  RESOURCES_CODE: `globalThis.WorkboardResourceCatalog = ${scriptJSON(JSON.parse(read('src/resource-catalog.json')))};\nglobalThis.WorkboardAppIcons = ${scriptJSON(JSON.parse(read('assets/icons/apps.json')))};\n${read('src/resources.js')}`,
  UPDATES_CODE: `globalThis.WorkboardUpdateChannels = ${scriptJSON(updateChannels)};\nglobalThis.WorkboardSelectedUpdateChannels = ${scriptJSON(selectedUpdateChannels)};\n${read('src/updates.js')}`,
  RADAR_CODE: read('src/radar.js'),
  MEMORY_CODE: `globalThis.WorkboardMemoryThumbnails = ${scriptJSON(memoryThumbnails)};\nglobalThis.WorkboardPeopleAvatars = ${scriptJSON(peopleAvatars)};\n${read('src/product-memory.js')}`,
  HISTORY_CODE: read('src/history.js'),
  I18N_CODE: `globalThis.WorkboardEnglish = ${scriptJSON(JSON.parse(read('src/locales/en.json')))};\nglobalThis.WorkboardChinese = ${scriptJSON(JSON.parse(read('src/locales/zh-CN.json')))};\n${read('src/i18n.js')}`,
  CLOCK_CODE: read('src/clock.js'),
  APP_CODE: `globalThis.WorkboardNavigationIcons = ${scriptJSON(navigationIcons)};\n${read('src/app.js')}`
};
let html = read('src/index.html');
for (const [key, value] of Object.entries(replacements)) html = html.replace(`/*__${key}__*/`, () => value);
if (/\/\*__[A-Z_]+__\*\//.test(html)) throw new Error('Unresolved build placeholder');
function assertUnchanged() {
  if (read('data/board.json') !== sourceJSON || read('data/product-radar.json') !== radarJSON ||
      read('data/source-registry.json') !== registryJSON ||
      (fs.existsSync(path.join(root, 'index.html')) ? read('index.html') : '') !== existing)
    throw new Error('Workboard changed during build; output not replaced. Re-read and merge first.');
}
assertUnchanged();
// A private recovery copy also protects against manual replacement of index.html.
const backupRoot = path.join(root, 'private/build-backups');
fs.mkdirSync(backupRoot, {recursive: true, mode: 0o700});
const backup = fs.mkdtempSync(path.join(backupRoot, 'build-'));
fs.chmodSync(backup, 0o700);
if (existing) fs.writeFileSync(path.join(backup, 'index.html'), existing, {mode: 0o600});
fs.writeFileSync(path.join(backup, 'board.json'), sourceJSON, {mode: 0o600});
fs.writeFileSync(path.join(backup, 'state.json'), scriptJSON({
  schemaVersion: 1, type: 'workboard-backup', state: initial, history
}), {mode: 0o600});
const output = path.join(root, 'index.html');
const candidate = `${output}.candidate-${process.pid}`;
fs.writeFileSync(candidate, html, {mode: 0o600});
assertUnchanged();
fs.renameSync(candidate, output);
console.log(`Built standalone index.html (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB).`);
