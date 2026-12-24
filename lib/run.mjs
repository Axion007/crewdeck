// Finding, starting and stopping command-line AI tools. Never goes through a shell.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const win = process.platform === 'win32';
const isFile = (p) => { try { const s = fs.statSync(p); return s.isFile() && s.size > 0; } catch { return false; } };

// npm installs .cmd wrappers on Windows. Passing AI-written text through cmd.exe is unsafe,
// so we read the wrapper and start the real program behind it.
function unwrapShim(file) {
  const m = fs.readFileSync(file, 'utf8').match(/%~?dp0%?\\([^"\r\n]+?\.(?:js|mjs|cjs|exe))"/gi) || [];
  for (const hit of m.reverse()) {
    const rel = hit.replace(/^%~?dp0%?\\/i, '').replace(/"$/, '');
    const target = path.join(path.dirname(file), rel);
    if (/node\.exe$/i.test(target) || !isFile(target)) continue;
    return /\.exe$/i.test(target) ? { file: target, pre: [] } : { file: process.execPath, pre: [target] };
  }
  return null;
}

export function resolveCommand(name) {
  if (!name) return null;
  const dirs = path.isAbsolute(name) ? [''] : (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const exts = win && !path.extname(name) ? ['.exe', '.cmd'] : [''];
  for (const d of dirs) for (const ext of exts) {
    const p = d ? path.join(d, name + ext) : name + ext;
    if (!isFile(p)) continue;
    if (/\.(cmd|bat)$/i.test(p)) { const real = unwrapShim(p); if (real) return real; continue; }
    if (/\.(js|mjs|cjs)$/i.test(p)) return { file: process.execPath, pre: [p] };
    return { file: p, pre: [] };
  }
  return null;
}

export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  // Do not let a worker think it is nested inside another Claude Code session.
  for (const k of Object.keys(env)) if (k === 'CLAUDECODE' || k.startsWith('CLAUDE_CODE_')) delete env[k];
  return { ...env, ...extra };
}

export function startProcess({ file, args, stdin = '', env, cwd, onLine, timeoutMs }) {
  const child = spawn(file, args, { cwd, env: cleanEnv(env), windowsHide: true, detached: !win, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', err = '', timedOut = false;
  const stop = () => {
    if (!child.pid || child.exitCode !== null) return;
    if (win) execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => {});
    else try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
  };
  const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); }
  });
  child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
  child.stdin.on('error', () => {});
  child.stdin.end(stdin);
  const done = new Promise((resolve) => {
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, err: e.message, timedOut }); });
    child.on('close', (code) => { clearTimeout(timer); if (buf) onLine(buf); resolve({ code, err: err.replace(/\x1b\[[0-9;]*m/g, ''), timedOut }); });
  });
  return { stop, done };
}
