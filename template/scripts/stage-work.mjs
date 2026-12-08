// Apply evidence-reviewed handoffs to a candidate, never to the live board.
// This does not read providers or infer ownership/decisions from message text.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const Work=createRequire(import.meta.url)('../src/work.js');
export function stageWork(input, updates) {
  const data=structuredClone(input);
  const seen=new Set();
  for (const update of updates) {
    assert.ok(!seen.has(update.taskId),'One reviewed transition per task');
    seen.add(update.taskId);
    const task=data.tasks.find(t=>t.id===update.taskId);
    assert.ok(task,'A new request must first receive a stable source-backed task ID');
    assert.ok(update.basis===Work.basis(task),'Review the current task/source version first');
    assert.ok(['new-request','context','draft-ready','waiting','answered','completed','superseded','fyi'].includes(update.signal),'Unknown signal');
    const prior=task.work;
    assert.ok(update.work,'A reviewed complete handoff is required; no inferred ownership');
    const next={...update.work,basis:update.basis};
    assert.equal(next.evidenceBasis,Work.evidenceBasis(next,data),'Review current source text, including same-ID edits');
    if(prior)assert.equal(next.issueKey,prior.issueKey,'Supplemental context/drafts keep the same issue');
    if(update.signal==='draft-ready') {
      assert.ok(next.preparation && next.readiness==='draft','No fake ready state');
      assert.equal(next.disposition,prior?.disposition||'actionable','Preparation alone does not change whose turn it is');
    }
    if(next.readiness==='preparing' && prior?.disposition==='actionable')
      assert.equal(next.disposition,'actionable','AI preparation must not remove the current task');
    if(update.signal==='waiting')assert.equal(next.disposition,'waiting');
    if(update.signal==='fyi') {
      assert.ok(prior,'An FYI cannot create a task');
      assert.equal(next.disposition,prior.disposition,'FYI context does not change the existing action');
    }
    if(['answered','completed','superseded'].includes(update.signal))
      assert.equal(next.disposition,'retired','Only the resolved request leaves the current projection');
    task.work=next;
  }
  Work.validate(data);
  return data;
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [input,updates,output]=process.argv.slice(2);
  assert.ok(input && updates && output,'Usage: stage-work.mjs candidate.json reviewed-work.json new-candidate.json');
  assert.ok(path.resolve(output)!==path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../data/board.json'),'Never stage onto live board.json');
  const candidate=stageWork(JSON.parse(fs.readFileSync(input)),JSON.parse(fs.readFileSync(updates)));
  fs.writeFileSync(output,JSON.stringify(candidate,null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({staged:output,passed:false,next:'Run candidate, content and state-preserving save gates.'}));
}
