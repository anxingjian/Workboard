// Dependency-free daily safety gate. Full behavioral tests belong to maintenance.
// This tool never reads external sources, builds the page, or advances checkpoints.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {checkContent} from './check-content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const Model = require('../src/state.js'), History = require('../src/history.js');
const Reviews = require('../src/reviews.js');
const read = file => fs.readFileSync(file, 'utf8');
const sha = data => createHash('sha256').update(data).digest('hex');
const embeddedIds = ['board-data', 'initial-state', 'initial-history', 'build-info'];
function embedded(html, id) {
  const matches = [...html.matchAll(new RegExp(`<script[^>]*id="${id}"[^>]*>(.*?)</script>`, 'gs'))];
  assert.equal(matches.length, 1, `Exactly one ${id} is required`);
  return JSON.parse(matches[0][1]);
}
function staticPage(html) {
  for (const id of embeddedIds)
    html = html.replace(new RegExp(`(<script[^>]*id="${id}"[^>]*>).*?(</script>)`, 's'), '$1$2');
  return html;
}
function treeHashes() {
  const files = {};
  function walk(dir) {
    for (const entry of fs.readdirSync(path.join(root, dir), {withFileTypes: true})) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (entry.isFile()) files[rel] = sha(fs.readFileSync(path.join(root, rel)));
    }
  }
  for (const dir of ['src', 'scripts', 'assets']) walk(dir);
  return files;
}
const [mode, directory] = process.argv.slice(2);
assert.ok(['--prepare', '--verify'].includes(mode) && directory,
  'Usage: node scripts/daily-check.mjs --prepare|--verify /absolute/private/run-directory');
const run = path.resolve(directory);
assert.ok(run.startsWith(path.join(root, 'private') + path.sep), 'Use a private Workboard run directory');
const html = read(path.join(root, 'index.html'));
const state = Model.validate(embedded(html, 'initial-state'));
const history = History.validate(embedded(html, 'initial-history'));
const board = JSON.parse(read(path.join(root, 'data/board.json')));
const built = embedded(html, 'board-data');
const writes = (name, value) => fs.writeFileSync(path.join(run, name), value, {mode: 0o600, flag: 'wx'});

if (mode === '--prepare') {
  assert.ok(!fs.existsSync(run), 'Use a new run directory; never overwrite an earlier backup');
  fs.mkdirSync(run, {recursive: true, mode: 0o700});
  fs.chmodSync(run, 0o700);
  writes('index.before.html', html);
  writes('board.before.json', read(path.join(root, 'data/board.json')));
  if (fs.existsSync(path.join(root, 'private/refresh-state.json')))
    writes('refresh-state.before.json', read(path.join(root, 'private/refresh-state.json')));
  writes('state.json', JSON.stringify({schemaVersion: 1, type: 'workboard-backup', state, history}));
  writes('manifest.json', JSON.stringify({
    preparedAt: new Date().toISOString(), index: sha(html),
    board: sha(read(path.join(root, 'data/board.json'))), implementation: treeHashes(),
  }, null, 2));
  console.log(JSON.stringify({prepared: run, state: path.join(run, 'state.json'),
    browserStorageRead: false, next: 'Re-read/hash-check live files; review candidate with check-content.mjs before writing; build with --state; then --verify.'}));
} else {
  const started = performance.now();
  const manifest = JSON.parse(read(path.join(run, 'manifest.json')));
  const before = read(path.join(run, 'index.before.html'));
  const prior = embedded(before, 'board-data');
  assert.equal(sha(before), manifest.index, 'Baseline HTML changed');
  assert.equal(sha(read(path.join(run, 'board.before.json'))), manifest.board, 'Baseline data changed');
  assert.deepEqual(treeHashes(), manifest.implementation, 'Implementation changed: use maintenance validation, not daily gate');
  assert.equal(staticPage(html), staticPage(before), 'Daily data refresh must not change UI/runtime/CSP');
  assert.equal(board.boardId, prior.boardId, 'Stable board identity');
  assert.equal(board.timezone, prior.timezone, 'Stable timezone');
  assert.ok(Model.date(board.snapshotDate) && board.snapshotDate >= prior.snapshotDate, 'Valid source date');
  assert.deepEqual(state, Model.validate(embedded(before, 'initial-state')), 'Embedded personal edits must be preserved');
  const oldHistory = History.validate(embedded(before, 'initial-history'));
  assert.deepEqual(history.days, oldHistory.days, 'Do not rewrite personal days');
  for (const group of ['sources', 'assets'])
    for (const [id, value] of Object.entries(oldHistory[group]))
      assert.deepEqual(history[group][id], value, `Keep archived ${group}/${id}`);
  for (const [date, value] of Object.entries(oldHistory.sourceDays || {})) {
    if (date !== board.snapshotDate)
      assert.deepEqual(history.sourceDays[date], value, `Keep source day ${date}`);
  }
  assert.deepEqual(History.restore(history, board.snapshotDate, 'source').data, built, 'Archive current source snapshot');
  const {images, ...embeddedSource} = built;
  assert.deepEqual(embeddedSource, board, 'Built data must match board.json');
  assert.ok(images && typeof images === 'object', 'Embedded offline assets required');
  for (const group of ['projects', 'tasks', 'drafts', 'sources', 'meetings']) {
    const ids = (board[group] || []).map(x => x.id);
    assert.equal(new Set(ids).size, ids.length, `Unique ${group} IDs`);
    for (const record of prior[group] || [])
      assert.ok(ids.includes(record.id), `Retain stable ${group}/${record.id}; retirement belongs to explicit maintenance`);
  }
  Reviews.validate(board);
  require('../src/updates.js').validate(board);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=/i, 'No external runtime scripts');
  assert.doesNotMatch(html, /\/\*__[A-Z_]+__\*\//, 'No unresolved build placeholders');
  const reviewPath = path.join(run, 'content-review.json');
  const reviewText = fs.existsSync(reviewPath) ? read(reviewPath) : null;
  const contentReview = checkContent(board, JSON.parse(read(path.join(run, 'board.before.json'))),
    reviewText ? JSON.parse(reviewText) : undefined);
  const receipt = {checkedAt: new Date().toISOString(), mode: 'daily-data-only',
    durationMs: Math.round(performance.now() - started), passed: true,
    board: sha(read(path.join(root, 'data/board.json'))), index: sha(html),
    browserStorageRead: false, sourceCoverageVerified: false, checkpointsAdvanced: false,
    contentReview: {...contentReview, receipt: reviewText ? 'content-review.json' : null,
      sha256: reviewText ? sha(reviewText) : null}};
  writes('daily-check.json', JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt));
}
