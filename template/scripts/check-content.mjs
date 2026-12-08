// Project content gate: mechanical consistency + an explicit, evidence-backed
// editorial review. This is not an automated fact checker or a source reader.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const Work = createRequire(import.meta.url)('../src/work.js');

export const reviewChecks = [
  'keyDecisions', 'chronologyAndScope', 'contributionAndOwners',
  'oldTasksAndWaiting', 'conclusionBeforeActions', 'readableConclusion',
];
const text = value => typeof value === 'string' && value.trim().length > 0;
const validDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const canonical = value => Array.isArray(value) ? value.map(canonical) :
  value && typeof value === 'object' ?
    Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
// A canonical JSON content hash, deliberately distinct from the daily file SHA.
export const contentHash = board => createHash('sha256')
  .update(JSON.stringify(canonical(board))).digest('hex');
const byId = rows => new Map((rows || []).map(row => [row.id, row]));
const linkedProjects = item => [
  item.projectId, ...(item.projectIds || []), ...(item.relatedProjectIds || []),
  ...Object.keys(item.projectScopes || {}),
  ...['discussion', 'feedback', 'followups'].flatMap(key =>
    (item[key] || []).flatMap(entry => entry.projectIds || [])),
].filter(Boolean);

export function affectedProjects(candidate, baseline) {
  const affected = new Set(), changedSources = new Set();
  const taskMaps = [byId(baseline.tasks), byId(candidate.tasks)];
  const beforeSources = byId(baseline.sources), afterSources = byId(candidate.sources);
  for (const id of new Set([...beforeSources.keys(), ...afterSources.keys()]))
    if (!same(beforeSources.get(id), afterSources.get(id))) changedSources.add(id);
  const beforeProjects = byId(baseline.projects), afterProjects = byId(candidate.projects);
  for (const id of new Set([...beforeProjects.keys(), ...afterProjects.keys()])) {
    const before = beforeProjects.get(id), after = afterProjects.get(id);
    if (!same(before, after) ||
        [...(before?.sources || []), ...(after?.sources || [])].some(id => changedSources.has(id)))
      affected.add(id);
  }
  for (const group of ['tasks', 'drafts', 'updates', 'meetings']) {
    const before = byId(baseline[group]), after = byId(candidate[group]);
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      const a = before.get(id), b = after.get(id);
      if (!same(a, b) || [...(a?.sources || []), ...(b?.sources || []), a?.sourceId, b?.sourceId]
        .some(id => changedSources.has(id)))
        for (const item of [a, b].filter(Boolean)) {
          for (const projectId of linkedProjects(item)) affected.add(projectId);
          for (const taskId of item.relatedTaskIds || [])
            for (const tasks of taskMaps)
              for (const projectId of linkedProjects(tasks.get(taskId) || {})) affected.add(projectId);
        }
    }
  }
  return [...affected].sort();
}

function changedTaskIds(candidate, baseline, projectId) {
  const before = byId(baseline.tasks);
  return (candidate.tasks || []).filter(task =>
    !same(task, before.get(task.id)) &&
    [task, before.get(task.id)].filter(Boolean).some(item =>
      linkedProjects(item).includes(projectId))).map(task => task.id).sort();
}

export function prepareReview(candidate, baseline) {
  const projects = byId(candidate.projects);
  return {
    schemaVersion: 1, baselineContentSha256: contentHash(baseline),
    candidateContentSha256: contentHash(candidate), reviewedAt: null,
    projects: affectedProjects(candidate, baseline).map(projectId => ({
      projectId, conclusion: projects.get(projectId)?.summary || '',
      next: projects.get(projectId)?.next || '', scope: '', contribution: '',
      retainedConclusionReason: '', evidence: [], gaps: [],
      checks: Object.fromEntries(reviewChecks.map(key => [key, {passed: false, note: ''}])),
      taskDispositions: changedTaskIds(candidate, baseline, projectId).map(taskId => ({
        taskId, disposition: '', sourceIds: [], reason: '',
      })),
    })),
  };
}

const auditBoilerplate = /不把\s*Loop\s*Done|不自动勾选|不代表.*(?:shipment|整项目正式批准)|不能据此推断|本轮未(?:读|核实)/i;
const evidenceKinds = new Set(['original-message', 'original-transcript',
  'actual-figma-comment', 'user-confirmation', 'attributed-recap', 'original-document']);
const dispositions = new Set(['open', 'waiting', 'answered', 'superseded', 'completed']);

export function checkContent(candidate, baseline, review) {
  Work.validate(candidate);
  const affected = affectedProjects(candidate, baseline);
  if (!affected.length && !review) return {
    passed: true, mode: 'project-content-review', affectedProjectIds: [],
    semanticReviewRecorded: false, sourceCoverageVerified: false,
    truthIndependentlyVerified: false,
  };
  assert.ok(review, 'Content review required for project-linked changes; prepare content-review.json');
  assert.equal(review.schemaVersion, 1, 'Content review schemaVersion');
  assert.equal(review.baselineContentSha256, contentHash(baseline), 'Stale content review baseline');
  assert.equal(review.candidateContentSha256, contentHash(candidate), 'Stale content review candidate');
  assert.ok(text(review.reviewedAt) && /(?:Z|[+-]\d\d:\d\d)$/.test(review.reviewedAt) &&
    Number.isFinite(Date.parse(review.reviewedAt)), 'Record actual editorial review time with timezone');
  assert.ok(Array.isArray(review.projects), 'Project reviews required');
  const records = byId(review.projects.map(p => ({...p, id: p.projectId})));
  assert.equal(records.size, review.projects.length, 'Duplicate project review');
  assert.deepEqual([...records.keys()].sort(), affected, 'Review every affected project, including task-only changes');
  const projects = byId(candidate.projects), oldProjects = byId(baseline.projects);
  const sources = byId(candidate.sources), tasks = byId(candidate.tasks);
  for (const id of affected) {
    const project = projects.get(id), r = records.get(id);
    assert.ok(project, `Do not remove reviewed project ${id}`);
    assert.ok(text(r.conclusion) && r.conclusion === project.summary, `${id}: review current conclusion`);
    assert.ok(text(r.next) && r.next === project.next, `${id}: review current next step`);
    assert.ok(text(r.scope) && text(r.contribution), `${id}: record scope and evidenced roles (or explicitly unknown)`);
    if (project.summary === oldProjects.get(id)?.summary)
      assert.ok(text(r.retainedConclusionReason), `${id}: explain why the existing conclusion still holds`);
    if (project.presentation?.next !== undefined)
      assert.equal(project.presentation.next, project.next, `${id}: next-step mirrors disagree`);
    if (project.reviewStatusNote !== undefined)
      assert.equal(project.reviewStatusNote, project.summary, `${id}: progress mirrors disagree`);
    assert.ok(!auditBoilerplate.test(project.summary) && !auditBoilerplate.test(project.next),
      `${id}: put verification policy in evidence/gaps, not project progress`);
    assert.ok(Array.isArray(r.gaps) && r.gaps.every(text), `${id}: gaps must be explicit text, [] if none`);
    for (const key of reviewChecks)
      assert.ok(r.checks?.[key]?.passed === true && text(r.checks[key].note),
        `${id}: unresolved editorial check ${key}; record a concrete finding, not a bare checkbox`);
    assert.ok(Array.isArray(r.evidence) && r.evidence.length, `${id}: decision evidence required`);
    const evidenceIds = new Set();
    for (const evidence of r.evidence) {
      const source = sources.get(evidence.sourceId);
      assert.ok(source && project.sources?.includes(source.id), `${id}: evidence must belong to this project`);
      assert.ok(text(source.url), `${id}: evidence needs its saved original link`);
      assert.ok(evidenceKinds.has(evidence.kind), `${id}: search hits, agendas and notices are discovery, not decision evidence`);
      for (const field of ['locator', 'excerpt', 'supports', 'attribution'])
        assert.ok(text(evidence[field]), `${id}: evidence needs ${field}`);
      assert.ok(validDate(evidence.eventDate),
      `${id}: evidence needs a valid eventDate in the configured board timezone (not collection date)`);
      evidenceIds.add(source.id);
    }
    const progress = project.presentation?.progressEvidence;
    assert.ok(progress && progress.summary === project.summary &&
      progress.sourceIds?.length &&
      progress.sourceIds.every(sourceId => evidenceIds.has(sourceId)),
    `${id}: current progress citations must be included in the reviewed evidence`);
    assert.ok(Array.isArray(r.taskDispositions), `${id}: task dispositions required`);
    const dispositionsById = new Map();
    for (const item of r.taskDispositions) {
      const task = tasks.get(item.taskId);
      assert.ok(task && [task, byId(baseline.tasks).get(item.taskId)].filter(Boolean)
        .some(t => linkedProjects(t).includes(id)), `${id}: task disposition must belong to this project`);
      assert.ok(!dispositionsById.has(item.taskId), `${id}: duplicate task disposition`);
      assert.ok(dispositions.has(item.disposition) && text(item.reason), `${id}: explain task disposition`);
      assert.ok(item.sourceIds?.length && item.sourceIds.every(sourceId =>
        task.sources?.includes(sourceId) && evidenceIds.has(sourceId)),
      `${id}: task disposition needs reviewed supporting evidence`);
      dispositionsById.set(item.taskId, item);
    }
    for (const taskId of changedTaskIds(candidate, baseline, id))
      assert.ok(dispositionsById.has(taskId), `${id}: reconcile changed task ${taskId}`);
  }
  return {passed: true, mode: 'project-content-review', affectedProjectIds: affected,
    semanticReviewRecorded: true, sourceCoverageVerified: false, truthIndependentlyVerified: false};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), prepare = args[0] === '--prepare';
  if (prepare) args.shift();
  const [candidatePath, baselinePath, reviewPath] = args;
  assert.ok(candidatePath && baselinePath && (!prepare || reviewPath),
    'Usage: node scripts/check-content.mjs [--prepare] candidate.json baseline.json [content-review.json]');
  const candidate = JSON.parse(fs.readFileSync(candidatePath, 'utf8'));
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  if (prepare) {
    fs.writeFileSync(reviewPath, JSON.stringify(prepareReview(candidate, baseline), null, 2),
      {mode: 0o600, flag: 'wx'});
    console.log(JSON.stringify({prepared: reviewPath, passed: false,
      next: 'Read project evidence and complete the editorial review before checking.'}));
  } else {
    const review = reviewPath ? JSON.parse(fs.readFileSync(reviewPath, 'utf8')) : undefined;
    console.log(JSON.stringify(checkContent(candidate, baseline, review)));
  }
}
