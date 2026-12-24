import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Studio } from '../lib/room.mjs';
import { readJson, readPieces } from '../lib/text.mjs';
import { builtins, explain } from '../lib/adapters.mjs';
import { demoAdapters } from '../lib/demo.mjs';
import { createApp } from '../server.mjs';

process.env.CREWDECK_DEMO_SPEED = '0.01';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'crewdeck-'));
const until = async (fn, ms = 15000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 15)); } };
const setup = (adapters = demoAdapters) => new Studio({ dir: tmp(), adapters });
const start = (s, d = {}) => s.room(s.create({ goal: 'Trip', maker: 'codex', checker: 'antigravity', limit: 6, ...d }));
// A stand-in AI that answers from a function of the prompt.
const ai = (id, fn) => ({ id, name: id, find: () => ({ file: process.execPath, pre: ['-e', `let p='';process.stdin.on('data',d=>p+=d).on('end',()=>{const r=(${fn})(p);if(r===null)return setTimeout(()=>{},60000);console.log(JSON.stringify(r.error?{type:'error',message:r.error}:{type:'final',text:r}))})`] }), args: () => [], viaStdin: true, parse: (l) => [JSON.parse(l)] });
const parse = (id, o) => builtins.find((a) => a.id === id).parse(JSON.stringify(o), {});

test('reads sheets and JSON out of chatty answers', () => {
  assert.deepEqual(readPieces('Hi\n## One\na\n## **Two**\nb'), { reply: 'Hi', pieces: [{ title: 'One', text: 'a' }, { title: 'Two', text: 'b' }] });
  assert.deepEqual(readJson('Sure {x}\n```json\n{"a":"}"}\n```').value, { a: '}' }); assert.equal(readJson('no'), null);
});
test('reads real events from the AI tools', () => {
  assert.equal(parse('codex', { type: 'item.completed', item: { type: 'agent_message', text: 'pong' } }).at(-1).text, 'pong');
  assert.equal(parse('antigravity', { event: 'result', result: { status: 'SUCCESS', response: 'pong' } }).at(-1).text, 'pong');
  assert.match(explain('Claude', parse('claude', { type: 'result', is_error: true, result: 'Credit balance is too low' }).at(-1).message), /out of credit/);
  assert.match(explain('DeepSeek', parse('deepseek', { type: 'final', reason: { kind: 'error', error: { message: 'no API key' } } })[0].message), /API key/);
});
test('makes, checks, fixes, checks again and finishes in four turns', async () => {
  const s = setup(), r = start(s); await until(() => s.status(r) === 'done');
  assert.equal(r.used, 4); assert.equal(r.pieces.length, 5); assert.match(r.pieces[3].text, /\$760/); assert.equal(r.pieces[3].versions.length, 1);
});
test('pauses at the limit, then a top-up carries on from the same place', async () => {
  const s = setup(), r = start(s, { limit: 2 }); await until(() => s.status(r) === 'limit');
  assert.equal(r.used, 2); assert.equal(r.pieces.length, 5); assert.throws(() => s.topUp(r.id, { amount: 0 })); assert.throws(() => s.topUp(r.id, { amount: 'x' }));
  s.topUp(r.id, { amount: 2 }); await until(() => s.status(r) === 'done'); assert.equal(r.used, 4); assert.equal(r.limit, 4); assert.equal(r.topups.length, 1);
});
test('a top-up works while an AI is busy', async () => {
  const s = setup(), r = start(s, { limit: 1 }); await until(() => r.maker.now); s.topUp(r.id, { amount: 5 }); await until(() => s.status(r) === 'done'); assert.equal(r.limit, 6);
});
test('never goes over the limit, even with messages to both AIs', async () => {
  const s = setup(), r = start(s, { limit: 5 }); let most = 0; s.onChange = () => { most = Math.max(most, r.used); };
  await until(() => s.status(r) === 'done'); s.say(r.id, { to: 'maker', text: 'a' }); s.say(r.id, { to: 'checker', text: 'b' }); await until(() => s.status(r) === 'limit'); assert.equal(most, 5);
});
test('you can correct one AI, then recheck or undo', async () => {
  const s = setup(), r = start(s, { limit: 20 }); await until(() => s.status(r) === 'done');
  s.say(r.id, { to: 'maker', text: 'Add an umbrella' }); await until(() => s.status(r) === 'recheck');
  const p = r.pieces[4]; assert.match(p.text, /umbrella/); s.recheck(r.id, {}); await until(() => s.status(r) === 'done');
  s.decide(r.id, { piece: p.id, action: 'undo' }); assert.doesNotMatch(p.text, /umbrella/); assert.equal(s.status(r), 'recheck');
  s.recheck(r.id, { keep: true }); assert.equal(s.status(r), 'done');
});
const stubborn = () => [ai('m', `p=>p.startsWith('TASK: MAKE\\n')?'## A\\none':p.includes('must be made')?'Ok\\n## A\\ntwo':'I am right.'`), ai('c', `p=>'{"checks":[{"sheet":1,"ok":false,"note":"wrong"}]}'`)];
test('a disagreement comes to you after one try', async () => {
  const s = setup(stubborn()), r = start(s, { maker: 'm', checker: 'c' }); await until(() => s.status(r) === 'decide');
  assert.equal(r.used, 3); assert.equal(r.pieces[0].answer, 'I am right.'); s.decide(r.id, { piece: r.pieces[0].id, action: 'keep' }); assert.equal(s.status(r), 'done');
});
test('choosing the checker makes the change and settles it', async () => {
  const s = setup(stubborn()), r = start(s, { maker: 'm', checker: 'c' }); await until(() => s.status(r) === 'decide');
  s.decide(r.id, { piece: r.pieces[0].id, action: 'change' }); await until(() => s.status(r) === 'done'); assert.equal(r.pieces[0].text, 'two');
});
test('a failed turn is not charged, and another AI can take over', async () => {
  const s = setup([ai('m', `p=>({error:'Credit balance is too low'})`), ...demoAdapters]), r = start(s, { maker: 'm' }); await until(() => s.status(r) === 'stuck');
  assert.equal(r.used, 0); assert.match(r.maker.error, /out of credit/); assert.throws(() => s.swap(r.id, { role: 'maker', agent: 'antigravity' }));
  s.swap(r.id, { role: 'maker', agent: 'codex' }); await until(() => s.status(r) === 'done');
});
test('stop keeps the work and gives the turn back', async () => {
  const s = setup([ai('m', 'p=>null'), ...demoAdapters]), r = start(s, { maker: 'm' }); await until(() => s.live.size); s.stop(r.id); await until(() => s.status(r) === 'stopped');
  assert.equal(r.used, 0); assert.equal(r.maker.queue[0].type, 'make'); s.swap(r.id, { role: 'maker', agent: 'codex' }); s.resume(r.id); await until(() => s.status(r) === 'done');
});
test('a restart keeps unfinished work', () => {
  const s = setup(), r = start(s); s.changed(); const again = new Studio({ dir: s.dir, adapters: demoAdapters }), b = again.room(r.id); s.stopAll();
  assert.equal(again.status(b), 'stopped'); assert.equal(b.maker.queue[0].type, 'make'); assert.equal(b.used, 0);
});
test('refuses bad requests and other websites', async () => {
  const s = setup(); for (const d of [{ goal: ' ' }, { checker: 'codex' }, { maker: 'nope' }, { limit: 999 }]) assert.throws(() => start(s, d));
  const { server } = createApp({ dir: tmp(), adapters: demoAdapters }); await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const { port } = server.address();
  const ask = (p, headers) => new Promise((ok, no) => { const q = http.request({ port, host: '127.0.0.1', path: p, method: 'POST', headers }, (x) => { x.resume(); ok(x.statusCode); }); q.on('error', no); q.end('{}'); }), type = { 'content-type': 'application/json' };
  assert.deepEqual(await Promise.all([ask('/api/rooms', { ...type, origin: 'https://evil.example' }), ask('/api/rooms', { ...type, host: 'evil.example' }), ask('/api/rooms', { 'content-type': 'text/plain' }), ask('/api/rooms', type), ask('/api/rooms/x/constructor', type)]), [403, 403, 415, 400, 404]);
  server.close();
});
