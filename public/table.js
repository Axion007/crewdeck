// The shared table. Sheets are placed, moved and stamped to match what really happened.
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const plain = (t) => t.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*|^#+ /gm, '').replace(/^\s*[-*] /gm, '• ').replace(/\n{2,}/g, '\n');
const STAMP = 'M9 17.5l5 5 10-11';

export class Table {
  constructor(root, onOpen) { this.box = root.querySelector('#cards'); this.lamp = root.querySelector('#lamp'); this.beam = el('i'); this.lamp.append(this.beam); this.onOpen = onOpen; this.cards = new Map(); this.motion = true; }
  reset() { this.box.replaceChildren(); this.cards.clear(); this.draft = null; this.first = true; this.lamp.className = ''; this.sweep?.cancel(); this.sweep = null; this.count = 0; }
  slot(i, n) {
    const cols = n <= 4 ? 2 : n <= 9 ? 3 : 4, rows = Math.max(2, Math.ceil(n / cols)), last = n - cols * (Math.ceil(n / cols) - 1), row = Math.floor(i / cols), col = i % cols;
    const w = 92 / cols, shift = row === Math.ceil(n / cols) - 1 ? ((cols - last) * w) / 2 : 0;
    return { left: 4 + col * w + shift + 1.2, top: 5 + row * (91 / rows), width: w - 2.4, height: 91 / rows - 7 };
  }
  place(card, i, n) { const s = this.slot(i, n); for (const k of Object.keys(s)) card.style[k] = `${s[k]}%`; card.style.transform = `rotate(${[-1.1, 0.7, -0.4, 1, -0.8, 0.5][i % 6]}deg)`; }
  arrive(card, wait) {
    if (!this.motion) return;
    const end = card.style.transform;
    card.animate([{ transform: 'translate3d(-95%,45%,190px) rotate(-19deg)', opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: 'translate3d(-14%,-5%,95px) rotate(4deg)', offset: 0.62 }, { transform: end, opacity: 1 }], { duration: 850, delay: wait, easing: 'cubic-bezier(.25,.7,.25,1)', fill: 'backwards' });
  }
  update(room, busy) {
    const n = room.pieces.length + (busy.writing ? 1 : 0); let fresh = 0, marks = 0;
    for (const [id, c] of this.cards) if (!room.pieces.some((p) => p.id === id)) { c.remove(); this.cards.delete(id); }
    room.pieces.forEach((p, i) => {
      let c = this.cards.get(p.id); const isNew = !c;
      if (isNew) {
        c = el('button', 'card'); c.type = 'button'; c.dataset.id = p.id; c.append(el('h3'), el('span', 'body'));
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 33 33'); svg.setAttribute('class', 'stamp'); svg.setAttribute('aria-hidden', 'true');
        for (const [t, a] of [['circle', { cx: 16.5, cy: 16.5, r: 16 }], ['path', { d: STAMP }]]) { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); }
        c.append(svg); c.onclick = () => this.onOpen(p.id); this.cards.set(p.id, c); this.box.append(c);
      }
      this.place(c, i, n);
      c.children[0].textContent = p.title; c.children[1].textContent = plain(p.text);
      const fixing = busy.fixing.includes(p.id), was = c.dataset.state, v = c.dataset.v;
      c.className = `card ${p.state}${fixing ? ' fixing' : ''}`; c.dataset.state = p.state; c.dataset.v = p.v;
      const words = { ok: 'Checked', kept: 'Approved by you', flag: 'Needs a fix', dispute: 'Not settled. You decide', new: 'Not checked yet', fixing: 'Being changed' }[p.state];
      c.setAttribute('aria-label', `${p.title}. ${words}. Open`);
      const flag = p.state === 'flag' || p.state === 'dispute'; let slip = c.querySelector('.slip');
      if (flag && p.note) { if (!slip) { slip = el('span', 'slip'); c.append(slip); if (this.motion && !this.first) slip.animate([{ transform: 'translate(60%,40px) rotate(14deg)', opacity: 0 }, { transform: 'rotate(-1.2deg)', opacity: 1 }], { duration: 520, delay: 200 + marks++ * 170, easing: 'cubic-bezier(.2,.9,.3,1.2)', fill: 'backwards' }); } slip.textContent = p.note; } else slip?.remove();
      if (isNew && !this.first) this.arrive(c, fresh++ * 170);
      if (!isNew && was !== p.state && (p.state === 'ok' || p.state === 'kept') && this.motion) c.querySelector('.stamp').animate([{ transform: 'scale(3.2) rotate(-28deg)', opacity: 0 }, { transform: 'scale(.86)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 430, delay: marks++ * 190, easing: 'ease-in', fill: 'backwards' });
      if (!isNew && v !== String(p.v) && this.motion) c.animate([{ transform: 'translateZ(0) rotateY(0)' }, { transform: 'translateZ(110px) rotateY(90deg)', offset: 0.5 }, { transform: c.style.transform }], { duration: 720, easing: 'ease-in-out' });
    });
    for (const c of this.cards.values()) { const b = c.children[1]; b.classList.toggle('long', b.scrollHeight > b.clientHeight + 4); }
    this.sheet(room, busy, n); this.light(busy.checking, n); this.first = false;
  }
  // The sheet being written: real words when the AI streams them, moving lines when it does not.
  sheet(room, busy, n) {
    if (!busy.writing) { this.draft?.remove(); this.draft = null; return; }
    if (!this.draft) { this.draft = el('div', 'card draft'); this.draft.append(el('h3'), el('span', 'body')); this.draft.setAttribute('aria-hidden', 'true'); this.box.append(this.draft); this.place(this.draft, n - 1, n); this.arrive(this.draft, 0); }
    this.place(this.draft, n - 1, n);
    const [h, b] = this.draft.children; h.textContent = room.draft?.title || 'Writing';
    if (room.draft?.text) { b.dataset.lines = ''; b.textContent = plain(room.draft.text).slice(-230); } else if (b.dataset.lines !== '1') { b.dataset.lines = '1'; b.style.justifyContent = 'flex-start'; b.replaceChildren(...[1, 2, 3, 4].map(() => el('i', 'rule'))); }
  }
  light(on, n) {
    if (on && this.count !== n) { this.sweep?.cancel(); this.sweep = null; }
    this.count = n; this.lamp.className = on ? 'on' : '';
    if (!on || !n) { this.sweep?.cancel(); this.sweep = null; return; }
    if (this.sweep) return;
    const at = [...Array(n).keys()].map((i) => { const s = this.slot(i, n); return { left: `${s.left + s.width / 2 - 17}%`, top: `${s.top + s.height / 2 - 29}%`, easing: 'cubic-bezier(.7,0,.25,1)' }; });
    this.sweep = this.beam.animate([...at, at[0]], { duration: Math.max(1, n) * 1300, iterations: Infinity }); if (!this.motion) this.sweep.pause();
  }
  setMotion(on) { this.motion = on; if (on) this.sweep?.play(); else this.sweep?.pause(); }
}
