// Read-only preflight: reject unsafe source merges before touching the live board.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const History = require('../src/history.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const safeId = id => typeof id === 'string' && /^[a-zA-Z0-9_.-]{1,180}$/.test(id) &&
  !['__proto__', 'constructor', 'prototype'].includes(id);

export function checkCandidate(data, baseline) {
  assert.equal(data.boardId, baseline.boardId, 'Keep the original board ID');
  assert.equal(data.timezone, baseline.timezone, 'Keep the original timezone');
  assert.ok(data.snapshotDate >= baseline.snapshotDate, 'Do not move source date backwards');
  for (const group of ['projects', 'tasks', 'drafts', 'sources', 'meetings']) {
    assert.ok(Array.isArray(data[group]), `Missing ${group}`);
    const ids = new Set();
    for (const item of data[group]) {
      assert.ok(item && safeId(item.id),
        `Invalid ${group} ID: ${JSON.stringify(item?.id)}. Use a bounded stable ID; retain raw provider IDs separately.`);
      assert.ok(!ids.has(item.id), `Duplicate ${group} ID: ${item.id}`);
      ids.add(item.id);
    }
    for (const item of baseline[group] || [])
      assert.ok(ids.has(item.id), `Retain published ${group} ID: ${item.id}`);
  }
  for (const project of data.projects) {
    for (const dependency of project.presentation?.dependencies || []) {
      assert.ok(dependency.waitingIndexes?.length &&
        dependency.waitingIndexes.every(i => Number.isInteger(i) && i >= 0 && project.waiting[i]),
      `Realign waiting indexes for project ${project.id}`);
    }
  }
  // Exercise the real history/reference validators without mutating files or
  // fabricating a stored history day. This temporary archive is discarded.
  const now = new Date().toISOString();
  History.captureSource(History.empty(), data, now, now);
  require('../src/resources.js').validate(data);
  // Prepared means an actual saved, reviewable artifact, not a status adjective.
  const records = [...data.tasks.map(t => t.work), ...Object.values(data.customTaskWork || {})].filter(Boolean);
  for (const work of records) {
    if (work.preparation) {
      const p = work.preparation;
      assert.ok(p.url.startsWith('file:'), 'This offline preparation gate requires a local saved artifact');
      const bytes = fs.readFileSync(fileURLToPath(p.url));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), p.sha256, 'Prepared artifact changed; re-review it');
      assert.ok(bytes.toString('utf8').includes(p.body), 'Inline preparation disagrees with the real file');
    }
    for (const link of work.links || [])
      if (link.url.startsWith('file:')) assert.ok(fs.statSync(fileURLToPath(link.url)).isFile(), 'Missing local work entry');
  }
  return {passed: true, mode: 'read-only-candidate-preflight'};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.ok(process.argv[2], 'Usage: node scripts/check-candidate.mjs /absolute/candidate.json [baseline.json]');
  const candidate = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const baseline = JSON.parse(fs.readFileSync(process.argv[3] || path.join(root, 'data/board.json'), 'utf8'));
  console.log(JSON.stringify(checkCandidate(candidate, baseline)));
}
