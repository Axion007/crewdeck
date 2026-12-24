import { Table } from './table.js';
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const other = { maker: 'checker', checker: 'maker' };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const EXAMPLES = ['Plan 5 days in Kyoto for under $1,500', 'Explain how vaccines work to a 12-year-old', 'Write a polite email asking my landlord for repairs', 'Compare buying and leasing a car'];
let S = null, rid = location.hash.slice(1) || null, shown = null, openSheet = null, limit = 6, picked = {}, fresh = null, turning = false;

async function api(path, body = {}) {
  const r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Something went wrong'); return d;
}
let toastTimer; const toast = (m) => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 5500); };
const act = async (fn) => { try { return await fn(); } catch (e) { toast(e.message); } };
const send = (path, body) => act(() => api(`rooms/${rid}/${path}`, body));
const room = () => S?.rooms.find((r) => r.id === rid);
const ai = (id) => S.agents.find((a) => a.id === id) || { name: id, by: '' };
const put = (n, html) => { if (n._h !== html) { n._h = html; n.innerHTML = html; return true; } return false; };

// Small, safe formatter for what the AIs write.
function format(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'); let html = '', list = [], para = [], rows = [];
  const flush = () => { if (list.length) html += `<ul>${list.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`; if (para.length) html += `<p>${para.map(inline).join('<br>')}</p>`; if (rows.length) html += `<table>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</table>`; list = []; para = []; rows = []; };
  for (const line of text.split('\n')) {
    const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
    if (li) { if (!list.length) flush(); list.push(li[1]); } else if (/^\s*\|.*\|\s*$/.test(line)) { if (!rows.length) flush(); if (!/^[\s|:-]+$/.test(line)) rows.push(line.trim().slice(1, -1).split('|').map((c) => c.trim())); } else if (!line.trim()) flush(); else { if (list.length || rows.length) flush(); para.push(line.replace(/^#+ /, '')); }
  }
  flush(); return html;
}

// ---- motion
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let saved = null; try { saved = localStorage.getItem('motion'); } catch { /* storage is off */ }
const table = new Table($('#stage'), (id) => { openSheet = id; reader(); });
function motion(on, keep) { document.body.classList.toggle('still', !on); table.setMotion(on); $('#motion').textContent = on ? 'Turn motion off' : 'Turn motion on'; if (keep) try { localStorage.setItem('motion', on ? 'on' : 'off'); } catch { /* storage is off */ } }
motion(saved ? saved === 'on' : !calm);
const swapView = (fn) => (document.startViewTransition && table.motion ? document.startViewTransition(fn) : fn());

// ---- home
function home() {
  const ready = S.agents.filter((a) => a.installed);
  picked.maker ??= ready[0]?.id; picked.checker ??= ready[1]?.id;
  for (const role of ['maker', 'checker']) {
    const sel = $('#' + role); if (document.activeElement !== sel) put(sel, S.agents.map((a) => `<option value="${a.id}"${a.installed ? '' : ' disabled'}>${esc(a.name)}${a.installed ? '' : ' (not installed)'}</option>`).join('')); sel.value = picked[role] || '';
    const a = ai(picked[role]), note = sel.nextElementSibling; note.textContent = a.problem || a.by; note.classList.toggle('warn', !!a.problem);
  }
  $('#limit').textContent = limit;
  put($('#recent'), S.rooms.length ? `<h2>Recent</h2>${S.rooms.map((r) => `<div><button class="open" data-open="${r.id}"><span>${esc(r.goal)}</span><span>${{ working: 'Working', done: 'Finished', limit: 'Limit reached', stopped: 'Stopped', stuck: 'Needs help', decide: 'You decide', recheck: 'Changed' }[r.status]}</span></button><button class="del" data-del="${r.id}" aria-label="Delete ${esc(r.goal.slice(0, 60))}">Delete</button></div>`).join('')}` : '');
}
put($('#examples'), EXAMPLES.map((e) => `<button type="button" data-example="${esc(e)}">${esc(e)}</button>`).join(''));
$('#start').onsubmit = async (e) => {
  e.preventDefault(); const go = $('.go'); go.disabled = true; $('#home-error').textContent = '';
  try { const { id } = await api('rooms', { goal: $('#goal').value, maker: picked.maker, checker: picked.checker, limit }); $('#goal').value = ''; fresh = id; go2(id); } catch (x) { $('#home-error').textContent = x.message; } finally { go.disabled = false; }
};
function go2(id) { rid = id; history.pushState(null, '', id ? '#' + id : location.pathname); render(); }
addEventListener('popstate', () => { rid = location.hash.slice(1) || null; render(); });

// ---- room
const DOING = { make: 'Writing', check: 'Checking', revise: 'Making changes', chat: 'Replying to you' };
function panel(r, role) {
  const m = r[role], a = ai(m.agent), box = $('#p-' + role);
  if (!box.firstChild) box.innerHTML = `<div class="top"></div><div class="chat" tabindex="0" aria-label="Messages"></div><form class="say"><textarea aria-label="Message" maxlength="4000"></textarea><button>Send</button><small></small></form>`;
  const state = m.now ? DOING[m.now] : m.error ? 'Needs help' : m.next.includes('chat') ? 'Will read your message next' : r.status === 'done' ? 'Finished' : 'Waiting';
  box.classList.toggle('busy', !!m.now);
  put($('.top', box), `<div class="who"><span class="disc" aria-hidden="true">${esc(a.name[0])}</span><div><h2>${esc(a.name)}</h2><p>${role === 'maker' ? 'Does the work' : 'Checks the work'}. ${state}</p></div><button class="swap" data-swap="${role}"${m.now ? ' disabled' : ''}>Swap</button></div>
    ${m.activity ? `<p class="doing">${esc(m.activity)}</p>` : ''}${m.subs.length ? `<div class="subs">${m.subs.map((s) => `<span class="${s.status}">${esc(s.name)}${s.status === 'done' ? ', finished' : ''}</span>`).join('')}</div>` : ''}
    ${m.error ? `<div class="fault"><span>${esc(m.error)}</span><button data-act="resume">Try again</button></div>` : ''}`);
  const chat = $('.chat', box);
  if (put(chat, m.chat.length ? m.chat.map((c) => `<div class="msg ${c.who}">${esc(c.text)}</div>`).join('') : `<div class="msg note">${role === 'maker' ? 'Something wrong? Tell' : 'Not sure about a check? Ask'} ${esc(a.name)} directly.</div>`)) chat.scrollTop = chat.scrollHeight;
  $('.say textarea', box).placeholder = role === 'maker' ? `Tell ${a.name} what to change` : `Ask ${a.name} about a check`;
  $('.say small', box).textContent = 'Each message uses 1 turn.';
}
function sentence(r) {
  const M = ai(r.maker.agent).name, C = ai(r.checker.agent).name, a = [];
  const set = (t, ...b) => ({ text: t, acts: b });
  const btn = (label, d, prime) => `<button class="${prime ? 'prime' : ''}" ${d}>${esc(label)}</button>`;
  if (r.maker.now === 'chat' || r.checker.now === 'chat') a.push(`${r.maker.now === 'chat' ? M : C} is answering you`);
  if (r.maker.now === 'make') a.push(r.draft ? `${M} is writing “${r.draft.title}”` : `${M} is working on your goal`);
  if (r.maker.now === 'revise') a.push(`${M} is fixing what ${C} found`);
  if (r.checker.now === 'check') a.push(`${C} is checking ${plural(r.checking?.length || r.pieces.length, 'sheet')}`);
  if (a.length) return set(a.join(', and '));
  if (r.status === 'limit') return set(`You reached your limit of ${plural(r.limit, 'turn')}. Everything is saved.`, btn('Add 2 turns', 'data-top="2"', true), btn('Add 5', 'data-top="5"'), btn('Add 10', 'data-top="10"'));
  if (r.status === 'stopped') return set('Stopped. Everything is saved.', btn('Continue', 'data-act="resume"', true));
  if (r.status === 'stuck') return set('One of them needs help. Try again, or swap in another AI.');
  if (r.status === 'decide') { const d = r.pieces.filter((p) => p.state === 'dispute'); return set(`${C} still sees a problem with “${d[0].title}”. You decide.`, btn('Look and decide', `data-sheet="${d[0].id}"`, true)); }
  if (r.status === 'recheck') { const n = r.pieces.filter((p) => p.state === 'new').length; return set(`${plural(n, 'sheet')} changed since the last check.`, btn(`Ask ${C} to check`, 'data-act="recheck"', true), btn('Keep as is', 'data-act="keepall"')); }
  if (r.status === 'done') return set(r.pieces.some((p) => p.state === 'kept') ? 'Finished, with your decisions included' : `Finished, and checked by ${C}`, btn('Copy everything', 'data-act="copy"', true), btn('Save as a file', 'data-act="save"'));
  return set('Getting started');
}
function drawRoom(r) {
  if (shown !== r.id) { shown = r.id; table.reset(); for (const p of ['maker', 'checker']) $('#p-' + p).replaceChildren(); table.first = r.pieces.length > 0; }
  $('#title').textContent = r.goal; $('#title').title = r.goal;
  $('#usage').classList.toggle('out', r.used >= r.limit);
  const pips = r.limit <= 16 ? `<span class="pips" aria-hidden="true">${[...Array(r.limit).keys()].map((i) => `<i class="${i < r.used ? 'on' : ''}"></i>`).join('')}</span>` : '';
  put($('#usage'), `${pips}<span>${r.used} of ${r.limit} turns</span><b>Top up</b>`);
  $('#halt').hidden = r.status !== 'working'; $('#halt').textContent = 'Stop';
  panel(r, 'maker'); panel(r, 'checker');
  table.update(r, { writing: r.maker.now === 'make', checking: r.checker.now === 'check', fixing: r.maker.now === 'revise' ? r.pieces.filter((p) => p.state === 'flag' || p.state === 'fixing').map((p) => p.id) : [] });
  const s = sentence(r); if ($('#line').textContent !== s.text) $('#line').textContent = s.text; put($('#acts'), s.acts.join(''));
  if ($('#reader').open && openSheet) reader(true);
}
function render() {
  if (!S || turning) return; const r = room();
  if (r && fresh === rid) fresh = null;
  if (rid && !r) { if (fresh === rid) return; rid = null; } // a goal we just made may not have arrived yet
  for (const d of document.querySelectorAll('.demo')) d.hidden = !S.demo;
  const paint = () => { turning = false; $('#home').hidden = !!r; $('#room').hidden = !r; if (r) drawRoom(r); else { shown = null; home(); } };
  if ($('#room').hidden === !!r && ($('#home').hidden !== $('#room').hidden)) { turning = true; swapView(paint); } else paint();
}

// ---- dialogs
function reader(refresh) {
  const r = room(), p = r?.pieces.find((x) => x.id === openSheet), d = $('#reader'); if (!p) return d.close();
  const M = ai(r.maker.agent).name, C = ai(r.checker.agent).name, words = { ok: `Checked by ${C}`, kept: 'Approved by you', flag: `${M} will fix this`, dispute: 'Not settled yet. You decide', new: 'Not checked yet', fixing: `${M} is changing this` }[p.state];
  const html = `<div class="sheet"><h2>${esc(p.title)}</h2><p class="meta">Made by ${esc(M)}. ${esc(words)}.</p><button class="x" data-close>Close</button><div class="text">${format(p.text)}</div>
    ${p.note ? `<div class="side c"><b>${esc(C)} says</b>${esc(p.note)}</div>` : ''}${p.answer && p.state === 'dispute' ? `<div class="side m"><b>${esc(M)} says</b>${esc(p.answer)}</div>` : ''}
    ${p.state === 'dispute' ? `<div class="acts"><button class="prime" data-decide="keep">Keep ${esc(M)}'s version</button><button class="prime" data-decide="change">Make ${esc(C)}'s change (1 turn)</button></div>` : ''}
    <form id="fix"><textarea rows="2" aria-label="What should change on this sheet?" placeholder="What should change on this sheet?" maxlength="3000"></textarea><div class="acts"><button>Send to ${esc(M)} (1 turn)</button>${p.canUndo ? '<button type="button" data-decide="undo">Bring back the earlier version</button>' : ''}</div></form></div>`;
  if (d._h !== html && !(refresh && $('#fix textarea')?.value)) { d._h = html; d.innerHTML = html; }
  if (!d.open) { d.showModal(); if (table.motion) d.animate([{ transform: 'translateY(60px) rotateX(28deg) scale(.86)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
}
function topUp() {
  const r = room(), d = $('#topup'), M = ai(r.maker.agent).name, C = ai(r.checker.agent).name;
  d.innerHTML = `<div class="sheet"><h2>${r.used} of ${plural(r.limit, 'turn')} used</h2><p class="meta">One turn is one piece of work or one reply. Failed and stopped turns are not counted.</p><button class="x" data-close>Close</button>
    <div class="amounts">${[2, 5, 10].map((n) => `<button data-top="${n}"><b>+${n}</b>turns</button>`).join('')}</div><p>${esc(M)} has used ${r.maker.turns} and ${esc(C)} has used ${r.checker.turns}. That is about ${r.tokens.toLocaleString()} tokens of your own AI plans. Topping up here does not charge you money.</p></div>`;
  d.showModal();
}
function swapper(role) {
  const r = room(), d = $('#topup'), list = S.agents.filter((a) => a.id !== r[role].agent && a.id !== r[other[role]].agent);
  d.innerHTML = `<div class="sheet"><h2>Who should ${role === 'maker' ? 'do the work' : 'check the work'}?</h2><p class="meta">All the work so far goes to them.</p><button class="x" data-close>Close</button><div class="acts">${list.map((a) => `<button data-seat="${role}" data-agent="${a.id}"${a.installed ? '' : ' disabled'}>${esc(a.name)}${a.installed ? '' : ' (not installed)'}</button>`).join('')}</div>${list.filter((a) => a.problem).map((a) => `<p class="meta"><br>${esc(a.problem)}</p>`).join('')}</div>`;
  d.showModal();
}
const everything = (r) => `# ${r.goal}\n\n${r.pieces.map((p) => `## ${p.title}\n\n${p.text}`).join('\n\n')}\n`;

document.addEventListener('click', (e) => {
  if (e.target.tagName === 'DIALOG') return e.target.close();
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.example) { $('#goal').value = d.example; $('#goal').focus(); }
  if (d.step) { limit = Math.min(50, Math.max(1, limit + +d.step)); $('#limit').textContent = limit; }
  if (d.open) go2(d.open);
  if (d.del && confirm('Delete this goal and its work? This cannot be undone.')) act(() => api(`rooms/${d.del}/remove`));
  if (b.id === 'back') go2(null);
  if (b.id === 'motion') motion(!table.motion, true);
  if (b.id === 'usage') topUp();
  if (b.id === 'halt') send('stop');
  if ('close' in d) b.closest('dialog').close();
  if (d.top) send('topup', { amount: +d.top }).then((ok) => { if (ok) { toast(`Added ${plural(+d.top, 'turn')}`); $('#topup').close(); } });
  if (d.swap) swapper(d.swap);
  if (d.seat) send('swap', { role: d.seat, agent: d.agent }).then((ok) => ok && $('#topup').close());
  if (d.sheet) { openSheet = d.sheet; reader(); }
  if (d.decide) send('decide', { piece: openSheet, action: d.decide }).then((ok) => ok && d.decide !== 'undo' && $('#reader').close());
  if (d.act === 'resume') send('resume');
  if (d.act === 'recheck') send('recheck');
  if (d.act === 'keepall') send('recheck', { keep: true });
  if (d.act === 'copy') act(async () => { await navigator.clipboard.writeText(everything(room())); toast('Copied'); });
  if (d.act === 'save') { const u = URL.createObjectURL(new Blob([everything(room())], { type: 'text/markdown' })), a = document.createElement('a'); a.href = u; a.download = 'result.md'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
});
document.addEventListener('submit', (e) => {
  const f = e.target; if (f.id === 'start') return; e.preventDefault();
  const box = $('textarea', f), text = box.value.trim(); if (!text) return box.focus();
  if (f.id === 'fix') { const p = room().pieces.find((x) => x.id === openSheet); send('say', { to: 'maker', text: `About “${p.title}”: ${text}` }).then((ok) => { if (ok) { box.value = ''; $('#reader').close(); } }); } else send('say', { to: f.closest('.panel').id.slice(2), text }).then((ok) => { if (ok) box.value = ''; });
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && e.target.matches('.say textarea, #goal')) { e.preventDefault(); e.target.form.requestSubmit(); } });
for (const role of ['maker', 'checker']) $('#' + role).onchange = (e) => { if (picked[other[role]] === e.target.value) picked[other[role]] = picked[role]; picked[role] = e.target.value; home(); };
const es = new EventSource('/api/events'); es.onmessage = (e) => { S = JSON.parse(e.data); render(); }; es.onerror = () => toast('Lost contact with Crewdeck. Is it still running?');
