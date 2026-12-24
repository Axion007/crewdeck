// One entry per AI. Each says how to start the tool and how to translate its output into
// shared events: text, tool, subagent, model, usage, final, error.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveCommand } from './run.mjs';

const local = process.env.LOCALAPPDATA || '';
const exists = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const short = (v, n = 160) => { const s = typeof v === 'string' ? v : JSON.stringify(v ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
const json = (line) => { try { return JSON.parse(line); } catch { return null; } };
const withModel = (flag, m) => (m ? [flag, m] : []);

const claude = {
  id: 'claude', name: 'Claude', by: 'Anthropic',
  find: () => resolveCommand('claude'),
  args: ({ model }) => ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'default', ...withModel('--model', model)],
  viaStdin: true,
  parse(line) {
    const j = json(line); if (!j) return [];
    if (j.type === 'system') {
      if (j.subtype === 'init') return [{ type: 'model', model: j.model }];
      if (j.subtype === 'task_notification' && j.tool_use_id) return [{ type: 'subagent', id: j.tool_use_id, status: 'done' }];
      return [];
    }
    if (j.type === 'result') {
      const u = j.usage || {};
      const out = [{ type: 'usage', input: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), output: u.output_tokens || 0 }];
      out.push(j.is_error ? { type: 'error', message: String(j.result || j.subtype || 'Claude reported an error') } : { type: 'final', text: String(j.result ?? '') });
      return out;
    }
    const parent = j.parent_tool_use_id;
    const blocks = Array.isArray(j.message?.content) ? j.message.content : [];
    const out = [];
    for (const b of blocks) {
      if (b.type === 'text' && j.type === 'assistant') out.push(parent ? { type: 'subagent', id: parent, status: 'working', model: j.message.model, note: short(b.text) } : { type: 'text', text: b.text });
      if (b.type === 'tool_use') {
        if (b.name === 'Agent' || b.name === 'Task') out.push({ type: 'subagent', id: b.id, name: b.input?.subagent_type, task: b.input?.description, model: b.input?.model, status: 'working' });
        else out.push(parent ? { type: 'subagent', id: parent, status: 'working', model: j.message.model, note: `Using ${b.name}` } : { type: 'tool', name: b.name, detail: short(b.input) });
      }
      // Background launches finish later, via task_notification.
      if (b.type === 'tool_result' && !parent && !/launched|background/i.test(short(b.content, 300))) out.push({ type: 'subagent', id: b.tool_use_id, status: 'done', onlyKnown: true });
    }
    return out;
  },
};

function findCodex() {
  const onPath = resolveCommand('codex');
  if (onPath) return onPath;
  // The ChatGPT/Codex Windows app keeps a runnable copy here; the folder name changes with updates.
  const root = path.join(local, 'OpenAI', 'Codex', 'bin');
  try {
    const hits = fs.readdirSync(root).map((d) => path.join(root, d, 'codex.exe')).filter(exists)
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    return hits[0] ? { file: hits[0], pre: [] } : null;
  } catch { return null; }
}
const codex = {
  id: 'codex', name: 'ChatGPT', by: 'OpenAI, through Codex',
  find: findCodex,
  args: ({ model }) => ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'read-only', '-c', 'approval_policy="never"', ...withModel('--model', model), '-'],
  viaStdin: true,
  // Codex does not report its model in the event stream, so show the configured default.
  defaultModel() {
    try { return fs.readFileSync(path.join(os.homedir(), '.codex', 'config.toml'), 'utf8').match(/^model\s*=\s*"([^"]+)"/m)?.[1]; } catch { return undefined; }
  },
  parse(line) {
    const j = json(line); if (!j) return [];
    const it = j.item || {};
    if (j.type === 'error') return [{ type: 'error', message: String(j.message || 'Codex reported an error'), soft: true }];
    if (j.type === 'turn.failed') return [{ type: 'error', message: String(j.error?.message || 'Codex could not finish') }];
    if (j.type === 'turn.completed') return [{ type: 'usage', input: j.usage?.input_tokens || 0, output: j.usage?.output_tokens || 0 }];
    if (it.type === 'collab_tool_call' && it.tool === 'spawn_agent' && j.type === 'item.started')
      return (it.receiver_thread_ids || []).map((id) => ({ type: 'subagent', id, task: it.prompt || undefined, status: 'working' }));
    // Codex says that a subagent finished, but not which one, so the oldest running one is closed.
    if (it.type === 'sub_agent_activity' && it.kind === 'completed' && j.type === 'item.completed') return [{ type: 'subagent', oldest: true, status: 'done' }];
    if (it.type === 'agent_message' && j.type === 'item.completed') return [{ type: 'text', text: it.text }, { type: 'final', text: it.text }];
    if (it.type === 'command_execution' && j.type === 'item.started') return [{ type: 'tool', name: 'Command', detail: short(it.command) }];
    if (it.type === 'file_change' && j.type === 'item.completed') return [{ type: 'tool', name: 'Files', detail: short((it.changes || []).map((c) => path.basename(c.path || '')).join(', ')) }];
    if (it.type === 'web_search' && j.type === 'item.completed') return [{ type: 'tool', name: 'Web search', detail: short(it.query) }];
    return [];
  },
};

const antigravity = {
  id: 'antigravity', name: 'Antigravity', by: 'Google',
  find: () => resolveCommand('agy') || (exists(path.join(local, 'agy', 'bin', 'agy.exe')) ? { file: path.join(local, 'agy', 'bin', 'agy.exe'), pre: [] } : null),
  args: ({ model, prompt }) => ['--output-format', 'stream-json', ...withModel('--model', model), '-p', prompt],
  parse(line) {
    const j = json(line); if (!j) return [];
    if (j.event === 'result') {
      const r = j.result || {};
      const out = [{ type: 'usage', input: (r.usage?.input_tokens || 0) + (r.usage?.cache_read_tokens || 0), output: r.usage?.output_tokens || 0 }];
      out.push(r.status === 'SUCCESS' ? { type: 'final', text: String(r.response ?? '') } : { type: 'error', message: String(r.error || r.status || 'Antigravity could not finish') });
      return out;
    }
    const s = j.step_update; if (!s) return [];
    if (s.step_type === 'subagent') {
      return (s.subagent_info?.subagents || []).map((a, i) => ({
        type: 'subagent', id: `${s.step_index}:${i}`, name: a.role || a.type_name, task: a.initial_prompt,
        // DONE here only means "launched"; the run's end closes it.
        status: 'working',
      }));
    }
    if (s.step_type === 'agent_response') return s.text_delta ? [{ type: 'text', text: s.text_delta, delta: true }] : [];
    if (s.tool_name && s.state === 'ACTIVE') return [{ type: 'tool', name: s.tool_name, detail: '' }];
    return [];
  },
};

const deepseek = {
  id: 'deepseek', name: 'DeepSeek', by: 'DeepSeek Harness',
  find() {
    const base = path.join(local, 'Programs', 'DeepSeek Harness');
    const exe = path.join(base, 'DeepSeek Harness.exe');
    if (!exists(exe)) return resolveCommand('dsh');
    return { file: exe, env: { ELECTRON_RUN_AS_NODE: '1' }, pre: ['--expose-internals', path.join(base, 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')] };
  },
  args: () => ['headless', '--json', '--permission-mode', 'workspace-write', '--approval-policy', 'never', '-'],
  viaStdin: true,
  parse(line) {
    const j = json(line); if (!j) return [];
    if (j.type !== 'final') return [];
    return [j.reason?.kind === 'error' ? { type: 'error', message: String(j.reason.error?.message || 'DeepSeek could not finish') } : { type: 'final', text: String(j.text ?? '') }];
  },
};

const gemini = {
  id: 'gemini', name: 'Gemini', by: 'Google',
  find: () => resolveCommand('gemini'),
  args: ({ model }) => ['--output-format', 'stream-json', '--approval-mode', 'default', ...withModel('--model', model)],
  viaStdin: true,
  parse(line, ctx) {
    const j = json(line); if (!j) return [];
    if (j.type === 'init') return [{ type: 'model', model: j.model }];
    if (j.type === 'message' && j.role === 'assistant') { ctx.text = (ctx.text || '') + (j.content || ''); return [{ type: 'text', text: j.content || '', delta: !!j.delta }]; }
    if (j.type === 'tool_use') return [{ type: 'tool', name: j.tool_name, detail: short(j.parameters) }];
    if (j.type === 'result') return [j.status === 'success' ? { type: 'final', text: ctx.text || '' } : { type: 'error', message: String(j.error?.message || 'Gemini could not finish') }];
    return [];
  },
};

export const builtins = [codex, antigravity, claude, gemini, deepseek];

// Turn a tool's own error into something a beginner can act on.
export function explain(name, error) {
  const e = String(error);
  if (/credit|billing|balance/i.test(e)) return `${name} says your account is out of credit. Add credit with ${name}, or swap in another AI.`;
  if (/quota|rate.?limit|usage.?limit/i.test(e)) return `${name} says you have reached its usage limit. Wait for it to reset, or swap in another AI.`;
  if (/api.?key|credential/i.test(e)) return `${name} is not connected yet. It needs an API key set up in its own app.`;
  if (/trusted (directory|folder)/i.test(e)) return `${name} needs your permission to work in this folder. Open ${name} once in the folder and choose to trust it.`;
  if (/log ?in|sign ?in|unauthori|authenticat/i.test(e)) return `${name} is signed out. Sign in to it, then try again.`;
  return `${name} could not finish: ${e.slice(0, 220)}`;
}
