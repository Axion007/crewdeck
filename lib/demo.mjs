// Demo mode: the two AIs are scripted, so anyone can try the app without accounts.
import { fileURLToPath } from 'node:url';
import { builtins } from './adapters.mjs';

const script = fileURLToPath(new URL('./demo-agent.mjs', import.meta.url));
export const demoAdapters = builtins.map((a) => ({ ...a, by: 'Scripted for the demo', find: () => ({ file: process.execPath, pre: [script] }), args: () => [], viaStdin: true, parse: (l) => { try { return [JSON.parse(l)]; } catch { return []; } } }));
