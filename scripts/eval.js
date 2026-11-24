#!/usr/bin/env node
'use strict';
// Runs Argus's investigator with the real model (Forge LLMs) against the seeded scenarios, and scores it.
//
// Setup (development environment only):
//   forge variables set --encrypt -e development ARGUS_EVAL_TOKEN <a long random string>
//   forge deploy -e development
//   forge webtrigger list            (gives the argus-eval URL)
//   set ARGUS_EVAL_URL and ARGUS_EVAL_TOKEN in your shell (or in .eval/config.json: {"url": "...", "token": "..."})
//
// Commands:
//   node scripts/eval.js models                         which models this app may use
//   node scripts/eval.js seed PAY PAY [ids...]          seed scenarios into Jira project PAY and Confluence space PAY
//   node scripts/eval.js status                         seeding progress
//   node scripts/eval.js run [ids...] [--label name]    investigate every seeded scenario, wait, score, save results
//   node scripts/eval.js score <results file>           re-score saved results

const fs = require('fs');
const path = require('path');
const { SCENARIOS } = require('../src/scenarios');
const { scoreInvestigation, summarize } = require('./eval-score');

const DIR = path.join(__dirname, '..', '.eval');

function config() {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
  } catch (e) {
    /* none */
  }
  const url = process.env.ARGUS_EVAL_URL || file.url;
  const token = process.env.ARGUS_EVAL_TOKEN || file.token;
  if (!url || !token) throw new Error('Set ARGUS_EVAL_URL and ARGUS_EVAL_TOKEN, or write .eval/config.json.');
  return { url, token };
}

async function ask(body) {
  const { url, token } = config();
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-argus-eval': token }, body: JSON.stringify(body) });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error(`${res.status}: ${text.slice(0, 300)}`);
  }
  if (res.status >= 400) throw new Error(`${res.status}: ${json.error || text.slice(0, 300)}`);
  return json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function table(rows) {
  const cols = ['scenario', 'key', 'mode', 'cause', 'rank', 'cited', 'next', 'quotes', 'rejected', 'steps', 'tokens'];
  const cell = (r, c) => {
    const v = { scenario: r.id, key: r.key, rank: r.causeRank }[c] ?? r[c];
    return v === true ? 'yes' : v === false ? 'NO' : v == null ? '-' : String(v);
  };
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => cell(r, c).length)));
  const line = (vals) => vals.map((v, i) => v.padEnd(w[i])).join('  ');
  console.log(line(cols));
  for (const r of rows) console.log(line(cols.map((c) => cell(r, c))));
}

function report(results) {
  const rows = results.map((x) => ({ id: x.id, key: x.key, ...scoreInvestigation(x.investigation, SCENARIOS[x.id], x.seeded) }));
  table(rows);
  console.log('\n', summarize(rows));
  for (const r of rows.filter((x) => x.ran && (!x.cause || !x.cited || x.error))) {
    console.log(`\n-- ${r.id} (${r.key})${r.error ? `  ERROR: ${r.error}` : ''}`);
    console.log(`   top:   ${r.top}`);
    console.log(`   next:  ${r.next_step}`);
    console.log(`   tools: ${r.tools.join(' > ')}`);
  }
  return rows;
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'models') return console.log(JSON.stringify(await ask({ action: 'models' }), null, 2));
  if (cmd === 'status') return console.log(JSON.stringify(await ask({ action: 'status' }), null, 2));
  if (cmd === 'seed') {
    const [project, space, ...ids] = args;
    console.log(await ask({ action: 'seed', project, space, scenarios: ids }));
    for (;;) {
      await sleep(5000);
      const s = await ask({ action: 'status' });
      console.log(`${s.state}: ${Object.keys(s.seeded || {}).join(', ') || '...'}${Object.keys(s.errors || {}).length ? `  errors: ${JSON.stringify(s.errors)}` : ''}`);
      if (s.state === 'done') break;
    }
    return;
  }
  if (cmd === 'score') return report(JSON.parse(fs.readFileSync(args[0], 'utf8')).results);
  if (cmd === 'run') {
    const labelAt = args.indexOf('--label');
    const label = labelAt >= 0 ? args.splice(labelAt, 2)[1] : 'run';
    const s = await ask({ action: 'status' });
    const ids = (args.length ? args : Object.keys(s.seeded || {})).filter((id) => s.seeded && s.seeded[id]);
    if (!ids.length) throw new Error('Nothing seeded yet. Run: node scripts/eval.js seed <PROJECT> <SPACE>');
    const keys = ids.map((id) => s.seeded[id].victim);
    const started = new Date().toISOString();
    console.log('queued', (await ask({ action: 'run', keys })).queued.join(', '));
    let rep;
    for (let i = 0; i < 120; i++) {
      await sleep(10000);
      rep = await ask({ action: 'report', keys });
      const done = keys.filter((k) => rep[k] && !rep[k].running && rep[k].investigation && rep[k].investigation.finishedAt > started);
      process.stdout.write(`\r${done.length}/${keys.length} done`);
      if (done.length === keys.length) break;
    }
    console.log('\n');
    const results = ids.map((id, i) => ({ id, key: keys[i], seeded: s.seeded[id], investigation: rep[keys[i]] && rep[keys[i]].investigation }));
    fs.mkdirSync(DIR, { recursive: true });
    const file = path.join(DIR, `results-${label}-${started.replace(/[:.]/g, '-')}.json`);
    const rows = report(results);
    fs.writeFileSync(file, JSON.stringify({ label, started, results, summary: summarize(rows) }, null, 2));
    console.log(`\nsaved ${path.relative(process.cwd(), file)}`);
    return;
  }
  console.log('Usage: node scripts/eval.js models | seed <PROJECT> <SPACE> [ids] | status | run [ids] [--label name] | score <file>');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
