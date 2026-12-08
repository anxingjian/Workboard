// Approved Figma SVGs travel with the offline UI, never in source/history data.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

export function loadNavigationIcons(root) {
  return Object.fromEntries(['work', 'updates', 'memory', 'drafts', 'radar'].map(name => {
    const bytes = fs.readFileSync(path.join(root, 'assets/icons/navigation', `${name}.svg`));
    const svg = bytes.toString('utf8');
    const tag = svg.match(/<svg\b[^>]*>/)?.[0] || '';
    assert.ok(bytes.length > 100 && bytes.length < 20_000, 'Bounded navigation SVG required');
    for (const [attribute, value] of Object.entries({width: '20', height: '20', viewBox: '0 0 20 20'}))
      assert.ok(tag.includes(`${attribute}="${value}"`), `Keep the approved 20px ${name} geometry`);
    assert.ok(!/<(?:script|foreignObject|image|style)\b|\bon\w+\s*=|<!DOCTYPE|<!ENTITY/i.test(svg),
      'Navigation SVGs must contain static vector artwork only');
    assert.ok(!/\b(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!#)[^)]*\)/i.test(svg),
      'Navigation SVG references must stay inside the asset');
    return [name, `data:image/svg+xml;base64,${bytes.toString('base64')}`];
  }));
}
