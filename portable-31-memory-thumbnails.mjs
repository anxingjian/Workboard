// Presentation-only assets. Never add these to board data or source history.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export function loadMemoryThumbnails(root) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/memory-thumbnails.json'), 'utf8'));
  assert.equal(manifest.schemaVersion, 1, 'Unsupported memory thumbnail manifest');
  assert.ok(Array.isArray(manifest.entries) && manifest.entries.length <= 100, 'Bounded thumbnails required');
  const result = {}, ids = new Set();
  for (const entry of manifest.entries) {
    const {projectId, file, sha256, width, height, alt, source, presentationCrop} = entry;
    assert.ok(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,179}$/.test(projectId) &&
      !['__proto__', 'constructor', 'prototype'].includes(projectId) && !ids.has(projectId),
    'Unique stable project IDs required');
    ids.add(projectId);
    assert.ok(typeof file === 'string' && /^[a-z0-9-]+\.webp$/.test(file), 'Local WebP filename required');
    assert.ok([width, height].every(n => Number.isInteger(n) && n > 0 && n <= 1600), 'Bounded image dimensions required');
    if (presentationCrop !== undefined) {
      const {x, y, width: cropWidth, height: cropHeight, reason} = presentationCrop || {};
      assert.ok([x, y, cropWidth, cropHeight].every(Number.isInteger) &&
        x >= 0 && y >= 0 && cropWidth > 0 && cropHeight > 0 &&
        x + cropWidth <= width && y + cropHeight <= height &&
        typeof reason === 'string' && reason.trim(), 'Presentation crop must fit the original thumbnail and explain the framing');
    }
    assert.ok(typeof alt === 'string' && alt.trim() && alt.length <= 500, 'Thumbnail alternative text required');
    assert.ok(source && /^[a-zA-Z0-9]+$/.test(source.fileKey) &&
      /^\d+:\d+$/.test(source.nodeId) && source.frameName?.trim() &&
      /^\d{4}-\d{2}-\d{2}$/.test(source.capturedOn) &&
      Number.isFinite(Date.parse(source.retrievedAt)) && entry.scope?.trim(), 'Actual capture provenance required');
    const url = new URL(source.url);
    assert.ok(url.protocol === 'https:' && url.hostname === 'www.figma.com' &&
      !url.username && !url.password &&
      url.pathname.startsWith(`/design/${source.fileKey}/`) &&
      url.searchParams.get('node-id') === source.nodeId.replace(':', '-'), 'Exact Figma node link required');
    const bytes = fs.readFileSync(path.join(root, 'assets/memory-thumbnails', file));
    assert.ok(bytes.length > 12 && bytes.length <= 500_000 &&
      bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
    'Bounded, real WebP image required');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, 'Thumbnail bytes must match provenance');
    result[projectId] = {image: `data:image/webp;base64,${bytes.toString('base64')}`, width, height, alt,
      ...(presentationCrop ? {crop: {
        x: presentationCrop.x, y: presentationCrop.y,
        width: presentationCrop.width, height: presentationCrop.height
      }} : {})};
  }
  return result;
}
