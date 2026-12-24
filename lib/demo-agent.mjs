const speed = +(process.env.CREWDECK_DEMO_SPEED || 1);
const wait = (ms) => (speed < 0.1 ? null : new Promise((r) => setTimeout(r, ms * speed)));
const say = (e) => console.log(JSON.stringify(e));
let p = ''; for await (const c of process.stdin) p += c;
const SHEETS = [
  ['Where to stay', 'Stay near **Kyoto Station** for all four nights. Buses and trains leave from the door, and rooms cost less than in Gion.\n\n- Simple hotel, about $85 a night\n- Four nights: $340'],
  ['Days 1 and 2', '**Day 1:** Arrive, drop bags, walk Nishiki Market and eat as you go.\n\n**Day 2:** Fushimi Inari at 7am, before the crowds. Tofuku-ji after lunch, then an early night.'],
  ['Days 3 to 5', '**Day 3:** Arashiyama bamboo grove early, then the river.\n\n**Day 4:** Kinkaku-ji and Ryoan-ji by bus.\n\n**Day 5:** Nijo Castle, then the airport train.'],
  ['What it costs', '- Hotel: $340\n- Food: $200\n- Trains and buses: $75\n- Temple tickets: $45\n- Spare money: $100\n\n**Total: $660**, before flights.'],
  ['Before you go', '- Get an ICOCA travel card at the airport\n- Carry some cash, as small temples may not take cards\n- Book the hotel early if you travel in spring or autumn'],
];
const write = async (text) => { for (const bit of text.match(/[\s\S]{1,9}/g)) { say({ type: 'text', text: bit, delta: true }); await wait(28); } say({ type: 'usage', input: p.length >> 2, output: text.length >> 2 }); say({ type: 'final', text }); };
const task = p.match(/^TASK: (.+)$/m)?.[1];
if (!task) say({ type: 'final', text: 'ready' });
else if (task === 'MAKE') { await wait(900); await write(SHEETS.map(([t, x]) => `## ${t}\n${x}`).join('\n\n')); }
else if (task === 'CHECK') {
  await wait(4200);
  const which = p.match(/each of sheets ([\d, ]+):/)[1].split(',').map(Number), wrong = p.includes('Total: $660');
  const notes = ['Price and nights multiply correctly.', 'The order makes sense and avoids the crowds.', 'All three days are realistic by bus and train.', wrong ? 'The items add up to $760, not $660.' : 'The items now add up to the total.', 'Useful, and nothing contradicts the plan.'];
  await write(JSON.stringify({ checks: which.map((n) => ({ sheet: n, ok: !(n === 4 && wrong), note: notes[n - 1] || 'Matches what you asked for.' })) }));
} else if (task === 'REVISE') { await wait(1800); await write(`Good catch. I added it up again and corrected the total.\n\n## What it costs\n${SHEETS[3][1].replace('$660', '$760')}`); }
else if (task === 'MAKER CHAT') { await wait(1600); await write(`Done. I put your request on the last sheet.\n\n## Before you go\n${SHEETS[4][1]}\n- You asked: "${p.split('THE USER SAYS\n')[1].trim().slice(0, 120)}"`); }
else { await wait(1600); await write('I checked the sums and compared each day with the others. This is a scripted demo answer. A real AI would respond to your exact question.'); }
