#!/usr/bin/env node
/**
 * Create the client-question tasks (one per topic of docs/CLIENT-QUESTIONS.md) and the UI test tasks
 * (docs/tickets/P4-10 … P4-14) in Redmine, assigned to the API key's owner.
 *
 *   node scripts/redmine-questions.mjs --dry-run   print the tasks, write nothing
 *   node scripts/redmine-questions.mjs             create the missing tasks
 *
 * Existing tasks (matched by subject) are never changed, so answers and reassignments stay.
 * Fails if an open point of docs/OPEN-POINTS.md is in no topic or in more than one.
 *
 * Auth: env REDMINE_API_KEY.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.REDMINE_URL ?? 'https://projects.mono-software.com';
const PROJECT = process.env.REDMINE_PROJECT ?? 'pid-labeler';
const DRY = process.argv.includes('--dry-run');
const NOT_FOR_CLIENT = [49, 53, 54]; // Mono's decision, resolved, our own fix
const UI_TESTS = ['P4-10', 'P4-11', 'P4-12', 'P4-13', 'P4-14'];
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

// ---- client questions ---------------------------------------------------------------------------
const topics = read('docs/CLIENT-QUESTIONS.md')
  .split(/^## /m)
  .slice(1)
  .map((block) => {
    const [title, ...rest] = block.split('\n');
    const body = rest.join('\n').trim();
    const priority = body.match(/^Priority: (\w+)$/m)?.[1];
    if (!priority) throw new Error(`No priority: ${title}`);
    const questions = body
      .replace(/^Priority: .*$/m, '')
      .trim()
      .split(/^(?=### )/m)
      .map((q) => `${q.trim()}\n- **Answer:**`);
    return {
      subject: `PID question – ${title.trim()}`,
      tracker: 'Inquiry',
      priority,
      points: [...body.matchAll(/^### .*$/gm)].flatMap((h) =>
        [...h[0].matchAll(/OP-(\d+)/g)].map((m) => Number(m[1])),
      ),
      description: [
        `${questions.length} questions for PID on this topic. Each one says what the prototype does until it is answered. "OP-nn" is the number in our list of open points.`,
        'Requirements = Frontend Design Requirements v1.6. Parameter list = Parameterliste-PreSeriesPhase (12).',
        ...questions,
      ].join('\n\n'),
    };
  });

const all = [...read('docs/OPEN-POINTS.md').matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1]));
const used = topics.flatMap((t) => t.points);
const problems = [
  ...all
    .filter((n) => !NOT_FOR_CLIENT.includes(n) && !used.includes(n))
    .map((n) => `OP-${n} is in no topic`),
  ...used.filter((n, i) => used.indexOf(n) !== i).map((n) => `OP-${n} appears twice`),
  ...used
    .filter((n) => !all.includes(n) || NOT_FOR_CLIENT.includes(n))
    .map((n) => `OP-${n} should not be in a topic`),
];
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

// ---- UI test tickets ----------------------------------------------------------------------------
const uiTests = UI_TESTS.map((id) => {
  const md = read(`docs/tickets/${id}.md`);
  return {
    subject: `${id} – ${md.match(/^# \S+ - (.+)$/m)[1]}`,
    tracker: 'Feature',
    priority: 'Normal',
    description: [
      `Ticket ${id} of Phase 4 (docs/tickets/${id}.md in the repo).`,
      md.slice(md.indexOf('## Goal')).trim(),
    ].join('\n\n'),
  };
});

// Redmine formats with Textile, not Markdown: headings, lists, bold and code need its own syntax
const toTextile = (md) =>
  md
    .replace(/^#{2,3} (.+)\n+/gm, 'h3. $1\n\n')
    .replace(/^- (\[ \] )?/gm, '* ')
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/`([^`\n]+)`/g, '@$1@');
const tasks = [...uiTests, ...topics].map((t) => ({
  ...t,
  description: toTextile(t.description),
}));
if (DRY) {
  for (const t of tasks)
    console.log(`\n===== ${t.subject}  [${t.tracker}, ${t.priority}]\n${t.description}`);
  console.log(`\n${tasks.length} tasks, ${used.length} of ${all.length} open points`);
  process.exit(0);
}

// ---- Redmine ------------------------------------------------------------------------------------
const key = process.env.REDMINE_API_KEY;
if (!key) {
  console.error('No API key: set REDMINE_API_KEY');
  process.exit(1);
}
const api = async (method, p, body) => {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { 'X-Redmine-API-Key': key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} → ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};
const byName = (list, name) => {
  const hit = list.find((x) => x.name === name);
  if (!hit) throw new Error(`"${name}" not found in Redmine`);
  return hit.id;
};

const me = (await api('GET', '/users/current.json')).user;
const project = (await api('GET', `/projects/${PROJECT}.json?include=trackers`)).project;
const statuses = (await api('GET', '/issue_statuses.json')).issue_statuses;
const priorities = (await api('GET', '/enumerations/issue_priorities.json')).issue_priorities;
const existing = [];
for (let offset = 0; ; offset += 100) {
  const page = await api(
    'GET',
    `/projects/${PROJECT}/issues.json?status_id=*&limit=100&offset=${offset}`,
  );
  existing.push(...page.issues);
  if (existing.length >= page.total_count || page.issues.length === 0) break;
}
// resolve every id first, so that a missing tracker stops the run before anything is written
const ready = tasks.map((t) => ({
  project_id: project.id,
  tracker_id: byName(project.trackers, t.tracker),
  status_id: byName(statuses, 'New'),
  priority_id: byName(priorities, t.priority),
  assigned_to_id: me.id,
  subject: t.subject,
  description: t.description,
}));
console.log(`${project.name} (#${project.id}) · assignee ${me.firstname} ${me.lastname}`);
for (const issue of ready) {
  const have = existing.find((i) => i.subject === issue.subject);
  if (have) {
    console.log(`exists  #${have.id}  ${issue.subject}`);
    continue;
  }
  const res = await api('POST', '/issues.json', { issue });
  console.log(`created #${res.issue.id}  ${issue.subject}`);
}
