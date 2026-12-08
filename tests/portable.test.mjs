import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync, spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'workboard-portable-test-')));
const board = path.join(temp,'board');
const run = (...args) => execFileSync(process.execPath,args,{encoding:'utf8'});
const read = f => fs.readFileSync(f,'utf8');
const json = f => JSON.parse(read(f));
const write = (f,v) => fs.writeFileSync(f,JSON.stringify(v,null,2));
const embedded = (html,id) => JSON.parse(html.match(new RegExp(`<script[^>]*id="${id}"[^>]*>(.*?)</script>`,'s'))[1]);

test('new private instances build offline with empty data and distinct identities', () => {
  run(path.join(root,'scripts/init.mjs'),'--dest',board,'--timezone','UTC','--language','en');
  const b=json(path.join(board,'data/board.json')), html=read(path.join(board,'index.html'));
  assert.match(b.boardId,/^workboard-[a-f0-9-]{36}$/);
  assert.ok(fs.existsSync(path.join(board,'agent-guidance/workboard-maintenance/references/safe-changes.md')));
  for(const key of ['projects','tasks','sources','drafts','meetings','updates']) assert.deepEqual(b[key],[]);
  assert.equal(b.snapshotDate,'1970-01-01');
  assert.equal(b.updatesCoverage.status,'unavailable');
  const {images,...actual}=embedded(html,'board-data'); assert.deepEqual(actual,b);
  assert.deepEqual(images,{});
  assert.match(html,/data-action="coverage"[^>]*>Data \/ backup<\/button>/);
  assert.equal(embedded(html,'initial-state').boardId,b.boardId);
  assert.equal(embedded(html,'initial-history').boardId,b.boardId);
  assert.deepEqual(embedded(html,'initial-history').days,{});
  assert.match(html,/connect-src 'none'/); assert.doesNotMatch(html,/<script[^>]+\bsrc\s*=/);
  assert.doesNotMatch(html,/\/\*__[A-Z_]+__\*\//);
  const second=path.join(temp,'second');
  run(path.join(root,'scripts/init.mjs'),'--dest',second,'--timezone','America/New_York','--language','zh-CN');
  assert.notEqual(json(path.join(second,'data/board.json')).boardId,b.boardId);
  assert.match(read(path.join(second,'.gitignore')),/\/data\//);
});

test('initializer refuses overwrite, internal destinations and invalid options',()=>{
  const before=read(path.join(board,'index.html'));
  for(const args of [ ['--dest',board],['--dest',path.join(root,'should-not-create')],
    ['--dest',path.join(temp,'bad-zone'),'--timezone','Invalid/Timezone'],
    ['--dest',path.join(temp,'bad-language'),'--language','invalid'],['--dest','relative']]) {
    assert.notEqual(spawnSync(process.execPath,[path.join(root,'scripts/init.mjs'),...args]).status,0);
  }
  assert.equal(read(path.join(board,'index.html')),before);
  assert.equal(fs.existsSync(path.join(temp,'bad-zone')),false);
});

test('synthetic content, state and full history survive a stateful rebuild and daily check',()=>{
  // Fictional test data only. No claims of actual source reads.
  const b=json(path.join(board,'data/board.json'));
  b.snapshotDate='2000-01-02'; b.snapshotLabel='Synthetic test only — no original source read';
  b.sources=[{id:'sample-source',kind:'Document',label:'Fictional test brief',url:'https://example.com/fictional-brief',date:'2000-01-02',excerpt:'Synthetic fixture, not collected evidence.'}];
  b.projects=[{id:'sample-project',name:'Sample workspace',summary:'Fictional onboarding experiment.',
    next:'Compare two navigation sketches.',waiting:[],sources:['sample-source'],updated:'2000-01-02',
    status:'in-design',reply:'unknown',signoff:'Not confirmed',shipment:'Not confirmed',statusBasis:'Synthetic fixture',replyBasis:''}];
  b.tasks=[{id:'sample-task',projectId:'sample-project',title:'Compare two sketches',kind:'design',
    plannedDate:'2000-01-02',sources:['sample-source'],context:'Synthetic action for testing only.',
    urgency:{level:'unknown',reason:'No actual request.',assessedOn:'2000-01-02',sources:['sample-source']}}];
  b.drafts=['Project highlights','Celebrate Wins'].map((kind,i)=>({id:`sample-draft-${i}`,projectId:'sample-project',kind,
    title:`Fictional ${kind}`,body:'Example text, not an actual accomplishment.',why:'Synthetic fixture',gaps:'No actual publication',sources:['sample-source']}));
  b.updates=[{id:'sample-update',kind:'email',title:'Fictional update note',summary:'Synthetic test record; not a source finding.',
    occurredAt:'2000-01-02T10:00:00Z',sources:['sample-source'],projectIds:['sample-project'],relatedTaskIds:['sample-task'],evidence:'previously-verified'}];
  write(path.join(board,'data/board.json'),b);
  write(path.join(board,'data/product-radar.json'),{schemaVersion:1,issues:[{
    id:'sample-issue',asOf:'2000-01-02',title:'Fictional research',summary:'Synthetic implication, not a project decision.',
    evidenceNote:'Test only; no source read occurred.',questions:[],
    sources:[{id:'sample-public',label:'Fictional announcement',url:'https://example.com/fictional-news',scope:'Synthetic; no product availability claim.',checkedOn:'2000-01-02',publishedOn:null}],
    items:[{id:'sample-theme',title:'Fictional reusable workflow',summary:'Synthetic research card.',why:'Verify renderer only.',
      happened:['No real announcement.'],implications:['Test only.'],sourceIds:['sample-public'],sourceBullets:[{sourceId:'sample-public',text:'Fictional product statement for testing.'}]}]
  }]});
  const require=createRequire(path.join(board,'scripts/build.mjs'));
  const M=require('../src/state.js'), H=require('../src/history.js');
  const s=M.empty(); const now='2000-01-03T10:00:00Z';
  s.tasks['sample-task']={done:true,completedOn:'2000-01-03',completionDateBasis:'checked',updatedAt:now};
  s.projects['sample-project']={note:'Private sample note',status:'in-design',updatedAt:now};
  s.drafts['sample-draft-0']={title:'My edited example',body:'Personal synthetic edit',updatedAt:now};
  s.projectOrder={ids:['sample-project'],updatedAt:now};
  const stateFile=path.join(board,'private/test-backup.json');
  write(stateFile,{schemaVersion:1,type:'workboard-backup',state:M.validate(s),history:H.empty()});
  run(path.join(board,'scripts/build.mjs'),'--state',stateFile);
  const first=read(path.join(board,'index.html')), full=embedded(first,'initial-history');
  assert.deepEqual(embedded(first,'initial-state'),s);
  write(stateFile,{schemaVersion:1,type:'workboard-backup',state:s,history:full});
  run(path.join(board,'scripts/build.mjs'),'--state',stateFile);
  const second=read(path.join(board,'index.html'));
  assert.deepEqual(embedded(second,'initial-state'),s);
  assert.deepEqual(embedded(second,'initial-history'),full);
  const receipt=path.join(board,'private/check');
  run(path.join(board,'scripts/daily-check.mjs'),'--prepare',receipt);
  run(path.join(board,'scripts/daily-check.mjs'),'--verify',receipt);
  assert.equal(json(path.join(receipt,'daily-check.json')).passed,true);
  assert.notEqual(spawnSync(process.execPath,[path.join(board,'scripts/build.mjs')]).status,0);
  console.log(`Synthetic browser fixture: ${board}`);
});
