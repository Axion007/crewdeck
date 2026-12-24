<h1 align="center"><img src="public/icon.svg" width="44" alt=""><br>Crewdeck</h1>

<p align="center"><b>Multiple AIs working together on one goal, at one shared table.</b><br>
They do the work, catch each other's mistakes, and leave the final say to you.</p>

![Four pages of a dinner plan on a table. Three have green ticks, and one has a yellow note about a wrong price.](docs/images/table.jpg)

## Why

Many people use more than one AI and end up copying answers between them to see which one is right. Crewdeck puts them at the same table. You describe what you want once, and they work on it together where you can see it.

**Today, Crewdeck runs two AIs at a time:** one does the work and a different one checks it. You choose which two, and you can swap either one mid-job. Teams of up to four, with a lead AI, are [next](#what-is-next).

It is made for everyday use. You do not need to know what an agent, a prompt chain or a token is.

## A real example

The picture above is a real run. The goal was a 45-minute dinner for four people, for under $20.

1. **ChatGPT** wrote the plan, the shopping list, the cooking steps and a timeline.
2. **Antigravity** checked it and noticed that the list used *frozen* chicken, which would not be ready in 45 minutes.
3. **ChatGPT** changed the plan to fresh chicken.
4. **Antigravity** checked again and saw that the price was still the one for frozen chicken.
5. Crewdeck stopped there and asked the person to decide.

That was one run, not a benchmark. Two AIs can also agree and both be wrong, so check anything important yourself.

## Try the demo

The demo uses scripted AIs, so it needs no accounts and costs nothing.

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Get the project: press **Code**, then **Download ZIP** on this page and unzip it, or run:

   ```
   git clone https://github.com/Axion007/crewdeck.git
   ```

3. Open a terminal in the `crewdeck` folder and run:

   ```
   npm run demo
   ```

4. Open http://localhost:4318.

There are no packages to install. The scripted answers are always about a trip to Kyoto, whatever goal you type.

## Use it with real AIs

Crewdeck uses AI tools that are already installed and signed in on your computer. You need at least two.

| AI | What Crewdeck needs | Status |
|---|---|---|
| ChatGPT | The Codex command line tool or the ChatGPT desktop app with Codex on Windows | Works. Used as the worker in a full run |
| Antigravity | The `agy` command | Works. Used as the checker in a full run |
| Claude | Claude Code | Included, but no successful run yet |
| Gemini | Gemini CLI | Included, but no successful run yet |
| DeepSeek | DeepSeek Harness | Included, but no successful run yet |

Then run this and open http://localhost:4317:

```
npm start
```

Crewdeck has only been tested on Windows so far.

## How to use it

### 1. Say what you want

![The start page with a goal box, a choice of two AIs and a turn limit.](docs/images/start.jpg)

Write your goal, choose who does the work and who checks it, and set how many turns they may use.

### 2. Watch the work arrive

![Five pages on the table. Four are done and one is being changed.](docs/images/checking.jpg)

Each part of the work lands on the table as its own page. A green tick means the checker found no problem. A yellow note says what looks wrong. The first AI gets one chance to fix each problem, so they never argue in circles.

### 3. Step in whenever you like

![A shopping list with the checker's comment and buttons to keep it or change it.](docs/images/decide.jpg)

- **Talk to either AI directly.** If ChatGPT gets something wrong, tell ChatGPT.
- **Fix one page.** Open it and say what should change.
- **Decide.** When a problem is not settled, keep the page or have the change made.
- **Go back** to an earlier version of a page.
- **Swap in another AI.** All the work so far goes with it.
- **Save the result** as a file, or copy it.

If a page changes after it was checked, Crewdeck asks whether you want it checked again.

## Limits and top-ups

One turn is one piece of work or one reply. Most goals take two to four turns.

- At your limit, everything pauses and is saved.
- You can add turns at any time, even while an AI is working. It carries on from the same place.
- Failed and stopped turns are not counted.

Turns protect your own AI plans from surprise use. The dinner example took 4 turns and about 172,000 tokens. Crewdeck does not take payments.

## Privacy and safety

- Crewdeck runs on your computer. Other computers and other websites cannot control it.
- Your goal, the pages and your messages go to the AI services you choose, under their own terms.
- Your work is saved in the `data` folder on your computer. Git ignores that folder, so it is not uploaded.
- The AIs are asked for text only. Codex also runs in read-only mode. The other tools use their own default permissions.

## How it is built

Plain JavaScript on Node.js, with no dependencies and no build step.

| File | What it does |
|---|---|
| `server.mjs` | Local web server and live updates |
| `lib/room.mjs` | The rules: turns, limits, checks, fixes and decisions |
| `lib/adapters.mjs` | One small entry per AI: how to start it and read its answers |
| `lib/run.mjs` | Starts and stops the AI tools safely |
| `lib/demo-agent.mjs` | The scripted AIs in the demo |
| `public/table.js` | The animated table |

**To add another AI,** add an entry to `lib/adapters.mjs` with a way to find the tool, its arguments, and a function that reads its output.

**To run the tests:**

```
npm test
```

## What is next

- [x] Two AIs, one shared table, limits and top-ups
- [ ] A lead AI that plans the work and suggests who should do it
- [ ] Up to four AIs on one goal
- [ ] Saved teams you can use again
- [ ] Outside tools through MCP, such as design, 3D and CAD apps
- [ ] A public website that needs no setup

## Common problems

| What you see | What to do |
|---|---|
| Nothing moves | Your computer may have animations turned off. Press **Turn motion on** at the top of the table |
| "Out of credit" or "usage limit" | The message is about your account with that AI. Add credit, wait, or swap in another AI |
| "Needs your permission to work in this folder" | Open that AI once in the folder and choose to trust it |
| "Port is busy" | Crewdeck is probably already open. Try the address in the message |

## License

[MIT](LICENSE). You can use, change and share it.

ChatGPT, Codex, Claude, Gemini, Antigravity and DeepSeek belong to their owners. This project is not connected to or endorsed by them.
