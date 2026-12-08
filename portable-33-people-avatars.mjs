// Private, presentation-only assets. No credentials, account IDs or source
// checkpoints enter the runtime catalog; missing photos fall back to initials.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export function loadPeopleAvatars(root) {
  const directory = path.join(root, 'private/people-avatars');
  const manifestPath = path.join(directory, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return {};
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.schemaVersion, 1, 'Unsupported people avatar manifest');
  assert.ok(Array.isArray(manifest.entries) && manifest.entries.length <= 64, 'Bounded people catalog required');
  const catalog = {}, ids = new Set(), bindings = new Set();
  for (const entry of manifest.entries) {
    assert.ok(/^[a-f0-9-]{36}$/.test(entry.id) && !ids.has(entry.id), 'Unique account identity required');
    ids.add(entry.id);
    // Failed identity reads never supply an image or full name.
    if (!entry.displayName) continue;
    assert.ok(typeof entry.displayName === 'string' && entry.displayName.length <= 160 &&
      Array.isArray(entry.identityEvidence) && entry.identityEvidence.some(e =>
        e.id === entry.id && typeof e.displayName === 'string' &&
        (entry.displayName === e.displayName || entry.displayName.startsWith(e.displayName + ' ('))),
    'Photo identity must match saved author evidence');
    let image;
    if (entry.status === 'saved') {
      assert.ok(Number.isFinite(Date.parse(entry.retrievedAt)), 'Photo read time required');
      assert.equal(entry.endpoint, `https://graph.microsoft.com/v1.0/users/${entry.id}/photos/96x96/$value`,
        'Exact authenticated photo endpoint required');
      assert.ok(entry.file === `${entry.id}.jpg` || entry.file === `${entry.id}.png`, 'Bounded local photo filename required');
      const file = path.join(directory, entry.file);
      assert.equal(path.dirname(fs.realpathSync(file)), fs.realpathSync(directory), 'Photo must remain in private asset directory');
      const bytes = fs.readFileSync(file);
      assert.ok(bytes.length > 12 && bytes.length <= 250_000, 'Bounded photo bytes required');
      const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 &&
        bytes.at(-2) === 255 && bytes.at(-1) === 217;
      const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      assert.ok(jpeg || png, 'Only raster profile photos are allowed');
      assert.equal(entry.mime, jpeg ? 'image/jpeg' : 'image/png', 'Photo MIME must match bytes');
      assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256, 'Photo hash must match receipt');
      image = `data:${entry.mime};base64,${bytes.toString('base64')}`;
    }
    assert.ok(Array.isArray(entry.bindings) && entry.bindings.length <= 64, 'Bounded project identity bindings required');
    for (const binding of entry.bindings) {
      assert.ok(/^[a-zA-Z0-9_.-]{1,180}$/.test(binding.projectId) &&
        !['__proto__', 'constructor', 'prototype'].includes(binding.projectId) &&
        typeof binding.name === 'string' && binding.name.trim() && binding.name.length <= 80 &&
        Array.isArray(binding.sourceIds) && binding.sourceIds.length > 0 &&
        binding.sourceIds.every(id => typeof id === 'string' && id.trim()),
      'Photo needs a project-local name and assignment evidence');
      const key = JSON.stringify([binding.projectId, binding.name]);
      assert.ok(!bindings.has(key), 'Ambiguous project person identity');
      bindings.add(key);
      (catalog[binding.projectId] ||= []).push({
        name: binding.name, sourceIds: binding.sourceIds,
        displayName: entry.displayName.replace(/\s+\([^)]*\)$/, ''), ...(image ? {image} : {})
      });
    }
  }
  return catalog;
}
