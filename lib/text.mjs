// AIs hand in work as "## Title" sections. Each section becomes one sheet on the table.
export function readPieces(text) {
  const parts = String(text).replace(/\r/g, '').split(/^##[ \t]+(.+)$/m);
  const pieces = [];
  for (let i = 1; i < parts.length; i += 2) pieces.push({ title: parts[i].replace(/[*_#]/g, '').trim().slice(0, 90), text: (parts[i + 1] || '').trim() });
  return { reply: parts[0].trim(), pieces: pieces.filter((p) => p.title) };
}

export function readJson(text) {
  const t = String(text);
  for (let start = t.indexOf('{'); start >= 0; start = t.indexOf('{', start + 1)) {
    let depth = 0, str = false, esc = false;
    for (let i = start; i < t.length; i++) {
      const c = t[i];
      if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
      if (c === '"') str = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) {
        try { return { value: JSON.parse(t.slice(start, i + 1)), before: t.slice(0, start).replace(/```\w*\s*$/, '').trim() }; } catch { break; }
      }
    }
  }
  return null;
}
