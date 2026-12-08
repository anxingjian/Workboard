// Release guardrails, not a substitute for a human diff/history review.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const failures=[];
const patterns=[
  ['personal absolute path',/\/(?:Users|home)\/[a-zA-Z0-9._-]+\//],
  ['email address',/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i],
  ['Teams source locator',/19:[a-zA-Z0-9_=-]{8,}[^\s"'`]*@thread\./],
  ['tenant SharePoint URL',/https:\/\/[a-z0-9-]+\.sharepoint\.com\//i],
  ['Figma file locator',/https:\/\/(?:www\.)?figma\.com\/(?:design|file|proto)\/[a-zA-Z0-9]{10,}/],
  ['private key',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['access credential',/\b(?:ghp_|github_pat_|sk-proj-)[a-zA-Z0-9_]{20,}/],
];
let count=0;
function walk(dir) {
 for(const ent of fs.readdirSync(dir,{withFileTypes:true})) {
  if(ent.name==='.git') continue;
  const file=path.join(dir,ent.name), rel=path.relative(root,file);
  if(ent.isSymbolicLink()) {failures.push(`${rel}: symbolic link`);continue;}
  if(ent.isDirectory()) {
   if(['private','node_modules','output','desktop-buddy','avatars','previews'].includes(ent.name)) failures.push(`${rel}: private/generated directory`);
   else walk(file);
  } else {
   count++;
   if(!/\.(?:md|mjs|js|json|css|html|svg|txt|yaml)$/.test(ent.name) && ent.name!=='.gitignore') failures.push(`${rel}: unexpected file type`);
   const text=fs.readFileSync(file,'utf8');
   if(text.includes('\0')) failures.push(`${rel}: binary data`);
   for(const [name,re] of patterns) if(re.test(text)) failures.push(`${rel}: ${name}`);
   if(rel==='template/index.html') failures.push(`${rel}: generated HTML must not be published`);
  }
 }
}
walk(root);
const json=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const b=json('template/data/board.json');
assert.equal(b.boardId,'workboard-template'); assert.equal(b.timezone,'UTC'); assert.equal(b.language,'en');
assert.equal(b.snapshotDate,'1970-01-01');
for(const key of ['projects','tasks','drafts','sources','coverage','questions','meetings','updates']) assert.deepEqual(b[key],[],`Seed ${key} must remain empty`);
assert.deepEqual(json('template/data/product-radar.json'),{schemaVersion:1,issues:[]});
assert.deepEqual(json('template/data/source-registry.json'),{schemaVersion:1,sources:[],dailyUpdatesChannelScope:{channels:[]},verifiedChannelLocators:{}});
const catalog=json('template/src/resource-catalog.json');
for(const key of ['projectFigmaEntries','memoryDescriptions','sources','figmaPages','progress']) assert.deepEqual(catalog[key],{});
assert.deepEqual(json('template/assets/icons/apps.json'),{});
assert.deepEqual(json('template/src/memory-thumbnails.json').entries,[]);
assert.deepEqual(failures,[],`Privacy scan failed:\n${failures.join('\n')}`);
console.log(`Privacy guardrails passed (${count} files). Review prose, assets, diff and Git history separately.`);
