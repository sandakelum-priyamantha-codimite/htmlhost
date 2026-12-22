'use strict';

// Output formats. `item` formats one byte; `wrap` turns the joined lines into the final text.
const FORMATS = {
  dec: {
    hint: 'Comma-separated unsigned decimal values (0–255).',
    item: (b) => String(b),
    wrap: (lines) => lines.join(',\n'),
  },
  hex: {
    hint: 'Comma-separated hex values (0x00–0xFF).',
    item: (b) => HEX0X[b],
    wrap: (lines) => lines.join(',\n'),
  },
  js: {
    hint: 'A Uint8Array literal for JavaScript or TypeScript.',
    item: (b) => HEX0X[b],
    wrap: (lines) => `const pdfBytes = new Uint8Array([\n${indent(lines).join(',\n')}\n]);`,
  },
  csharp: {
    hint: 'A byte[] initializer for C#.',
    item: (b) => HEX0X[b],
    wrap: (lines) => `byte[] pdfBytes = new byte[]\n{\n${indent(lines).join(',\n')}\n};`,
  },
  java: {
    hint: 'A byte[] initializer for Java. Java bytes are signed, so values above 127 are written as negatives (0xFF → -1).',
    item: (b) => String(b > 127 ? b - 256 : b),
    wrap: (lines) => `byte[] pdfBytes = {\n${indent(lines).join(',\n')}\n};`,
  },
  python: {
    hint: 'A bytes object built with bytes.fromhex().',
    item: (b) => HEX[b],
    sep: '',
    wrap: (lines) => `pdf_bytes = bytes.fromhex(\n${indent(lines.map((l) => `"${l}"`)).join('\n')}\n)`,
  },
  base64: {
    hint: 'Base64 on one line. Decode with Convert.FromBase64String (C#), Base64.getDecoder().decode (Java), base64.b64decode (Python) or Buffer.from(s, "base64") (Node).',
    noLines: true,
  },
};

// Java array initializers compile to one bytecode instruction run per element and hit the 64 KB method limit around here.
const JAVA_LIMIT = 8000;
// Longer text makes the textarea sluggish; Copy and Download still use the full output.
const PREVIEW_CHARS = 2_000_000;

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const HEX0X = HEX.map((h) => '0x' + h.toUpperCase());

const $ = (id) => document.getElementById(id);
const drop = $('drop');
const fileInput = $('file');
const fileInfo = $('file-info');
const msgs = $('msgs');
const tabs = document.querySelectorAll('.tabs [role="tab"]');
const formatHint = $('format-hint');
const perLineInput = $('per-line');
const summary = $('summary');
const output = $('output');
const copyBtn = $('copy-btn');
const downloadBtn = $('download-btn');
const copyStatus = $('copy-status');

let bytes = null;
let fileName = '';
let format = load('format', 'hex');
let outputText = '';

if (!FORMATS[format]) format = 'hex';
perLineInput.value = load('perLine', '16');

function load(key, fallback) {
  try { return localStorage.getItem('pdf-to-bytes.' + key) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem('pdf-to-bytes.' + key, value); } catch { /* storage blocked */ }
}

function indent(lines) {
  return lines.map((l) => '    ' + l);
}

function perLine() {
  const n = Math.floor(Number(perLineInput.value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 4096) : 0;
}

function toBase64(data) {
  let bin = '';
  for (let i = 0; i < data.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function render() {
  for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.format === format));
  const f = FORMATS[format];
  formatHint.textContent = f.hint;
  perLineInput.disabled = !!f.noLines;

  if (!bytes) {
    outputText = '';
    output.value = '';
    summary.textContent = '';
    copyBtn.disabled = downloadBtn.disabled = true;
    return;
  }

  if (f.noLines) {
    outputText = toBase64(bytes);
  } else {
    const n = perLine() || bytes.length || 1;
    const sep = f.sep ?? ', ';
    const lines = [];
    for (let i = 0; i < bytes.length; i += n) {
      const end = Math.min(i + n, bytes.length);
      const parts = new Array(end - i);
      for (let j = i; j < end; j++) parts[j - i] = f.item(bytes[j]);
      lines.push(parts.join(sep));
    }
    outputText = f.wrap(lines);
  }

  const truncated = outputText.length > PREVIEW_CHARS;
  output.value = truncated ? outputText.slice(0, PREVIEW_CHARS) + '\n… preview truncated …' : outputText;
  summary.textContent = `${fileName} · ${bytes.length.toLocaleString()} bytes → ${outputText.length.toLocaleString()} characters`
    + (truncated ? ' · preview truncated; Copy and Download use the full output' : '');
  copyBtn.disabled = downloadBtn.disabled = false;

  const javaMsg = msgs.querySelector('[data-java]');
  if (javaMsg) javaMsg.remove();
  if (format === 'java' && bytes.length > JAVA_LIMIT) {
    addMsg('warning', `Java can't compile an array literal this large ("code too large"). Use the Base64 tab and Base64.getDecoder().decode() instead.`).dataset.java = '';
  }
}

function addMsg(level, text) {
  const li = document.createElement('li');
  li.className = 'msg ' + level;
  li.textContent = text;
  msgs.append(li);
  return li;
}

async function readFile(file) {
  msgs.textContent = '';
  copyStatus.textContent = '';
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (err) {
    bytes = null;
    fileInfo.textContent = 'Any file works; non-PDFs get a warning.';
    addMsg('error', `Couldn't read ${file.name}: ${err.message}`);
    render();
    return;
  }
  fileName = file.name;
  fileInfo.textContent = `${file.name} · ${bytes.length.toLocaleString()} bytes`;

  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  if (bytes.length === 0) addMsg('warning', 'The file is empty.');
  else if (!head.includes('%PDF-')) addMsg('warning', 'This doesn\'t look like a PDF (no %PDF- header). Converting it anyway.');
  if (bytes.length > 20 * 1024 * 1024) addMsg('info', 'Large file: the output may take a moment and use a lot of memory.');
  render();
}

async function copy() {
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(outputText);
      ok = true;
    }
  } catch { /* fall back below */ }
  if (!ok && output.value === outputText) {
    output.focus();
    output.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    output.setSelectionRange(0, 0);
  }
  copyStatus.className = 'status ' + (ok ? 'ok' : 'err');
  copyStatus.textContent = ok ? 'Copied' : 'Copy failed — use Download instead';
}

const EXT = { dec: 'txt', hex: 'txt', js: 'js', csharp: 'cs', java: 'java', python: 'py', base64: 'b64' };

function download() {
  const base = fileName.replace(/\.[^.]*$/, '') || 'bytes';
  const url = URL.createObjectURL(new Blob([outputText], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${base}.${EXT[format]}`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

for (const t of tabs) {
  t.addEventListener('click', () => {
    format = t.dataset.format;
    save('format', format);
    copyStatus.textContent = '';
    render();
  });
}
perLineInput.addEventListener('input', () => {
  save('perLine', perLineInput.value);
  copyStatus.textContent = '';
  render();
});
fileInput.addEventListener('change', () => {
  if (fileInput.files[0]) readFile(fileInput.files[0]);
});
for (const ev of ['dragenter', 'dragover']) {
  drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
}
for (const ev of ['dragleave', 'drop']) {
  drop.addEventListener(ev, () => drop.classList.remove('over'));
}
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (file) readFile(file);
});
// Dropping outside the zone would otherwise navigate away to the file.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());
copyBtn.addEventListener('click', copy);
downloadBtn.addEventListener('click', download);

render();
