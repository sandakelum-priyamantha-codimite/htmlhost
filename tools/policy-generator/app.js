'use strict';

/*
 * Policy Generator.
 *
 * FIELDS mirrors CPEExtension/src/extension/schema.json by hand (a file://
 * page can't fetch it). Whenever schema.json changes, update FIELDS: key,
 * title, enum values and help (the schema "description", copied verbatim).
 */

const SECTIONS = [
  { id: 'access', title: 'Access' },
  { id: 'tabs', title: 'Tabs on logout' },
  { id: 'cookies', title: 'Cookies on logout' },
  { id: 'updates', title: 'Updates (native host updater)' },
];

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const FIELDS = [
  {
    key: 'allowedURLs', section: 'access', widget: 'list', type: 'string[]',
    title: 'Allowed URLs', placeholder: 'https://*.example.com/*',
    help: 'List of URLs where the extension is allowed to run',
  },
  {
    key: 'allowedPrinters', section: 'access', widget: 'list', type: 'string[]',
    title: 'Allowed Printers', placeholder: 'Office Printer 1',
    help: 'List of printer names that users can access',
  },
  {
    key: 'tabsCloseMode', section: 'tabs', widget: 'select', type: 'string',
    title: 'Close Mode',
    options: [
      ['closeAllExceptProtected', 'close all except protected domains'],
      ['closeAll', 'close all tabs'],
      ['closeNone', 'close no tabs'],
    ],
    help: 'Defines which tabs to close',
  },
  {
    key: 'tabsProtectedDomains', section: 'tabs', widget: 'list', type: 'string[]',
    title: 'Protected Domains', placeholder: 'example.com',
    showIf: ['tabsCloseMode', 'closeAllExceptProtected'],
    help: 'List of domains that should not be closed',
  },
  {
    key: 'cookiesClearMode', section: 'cookies', widget: 'select', type: 'string',
    title: 'Clear Mode',
    options: [
      ['clearAllExceptProtected', 'clear all except protected domains'],
      ['clearAll', 'clear all cookies'],
      ['clearNone', 'clear no cookies'],
    ],
    help: 'Defines which cookies to clear',
  },
  {
    key: 'cookiesProtectedDomains', section: 'cookies', widget: 'list', type: 'string[]',
    title: 'Protected Domains', placeholder: 'example.com',
    showIf: ['cookiesClearMode', 'clearAllExceptProtected'],
    help: 'List of domains whose cookies should not be cleared',
  },
  {
    key: 'orgDomain', section: 'updates', widget: 'text', type: 'string',
    title: 'Organization Domain', placeholder: 'example.com',
    help: "Identifies this device's organization in the updater's logs and status output. Also included in the fleet status reports the updater sends. Windows, Linux and macOS.",
  },
  {
    key: 'targetVersion', section: 'updates', widget: 'version', type: 'string',
    title: 'Target Version',
    help: 'Which version of the native host this device should run: "latest" to track the newest release, or an explicit version such as "2.1.0" to pin one. Leave unset to disable automatic updates entirely. Pinning an older version is the supported rollback path. Windows, Linux and macOS.',
  },
  {
    key: 'releaseChannel', section: 'updates', widget: 'select', type: 'string',
    title: 'Release Channel', unsetLabel: 'Not set (stable)',
    options: [['stable', ''], ['beta', ''], ['dev', 'only where allowed']],
    help: "Which release channel this profile follows. When profiles on one shared device disagree, 'stable' wins over 'beta'. Defaults to stable. 'dev' is accepted only by builds and deployments that allow it; elsewhere the sync is rejected. Windows, Linux and macOS.",
  },
  {
    key: 'maintenanceWindowDays', section: 'updates', widget: 'days', type: 'days',
    title: 'Maintenance Window Days',
    help: 'Days on which the updater may install. Leave unset for any day. A window that crosses midnight belongs to the day it opened on.',
  },
  {
    key: 'maintenanceWindowStart', section: 'updates', widget: 'time', type: 'string',
    title: 'Maintenance Window Start',
    help: 'When the updater may start installing, as 24-hour HH:MM, e.g. "02:00". Set start and end together: with only one of them no window applies and updates may run at any time. Leave both unset to allow updates at any time; setting them equal means never.',
  },
  {
    key: 'maintenanceWindowEnd', section: 'updates', widget: 'time', type: 'string',
    title: 'Maintenance Window End',
    help: 'When the updater must stop installing, as 24-hour HH:MM, e.g. "04:00". An end earlier than the start means the window crosses midnight.',
  },
  {
    key: 'maintenanceWindowTimeZone', section: 'updates', widget: 'select', type: 'string',
    title: 'Maintenance Window Time Zone', unsetLabel: 'Not set (device-local)',
    options: [['device-local', ''], ['UTC', '']],
    help: 'Whether the window is read in the device\'s own local time or in UTC. Defaults to device-local, so "02:00" means 2am where each machine is.',
  },
];

const FIELD = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

const FORMATS = {
  admin: 'Paste into Google Admin console → Apps & extensions → Users & browsers → select the extension → Policy for extensions.',
  plain: 'The bare policy object, as chrome.storage.managed returns it. For testing and docs.',
  file: 'Linux: save as /etc/opt/chrome/policies/managed/policy.json. macOS configuration profiles use the same 3rdparty → extensions → ID structure.',
  reg: 'Windows: run as administrator (double-click, or reg import policy.reg). Writes HKLM\\SOFTWARE\\Policies\\Google\\Chrome\\3rdparty\\extensions\\<ID>\\policy and replaces any policy already there for this extension. For Edge, change Google\\Chrome to Microsoft\\Edge.',
};

const STORAGE_KEY = 'policy-generator:v1';
const RE_VERSION = /^\d+\.\d+\.\d+$/;
const RE_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const RE_EXT_ID = /^[a-p]{32}$/;
const RE_MATCH_PATTERN = /^(<all_urls>|(\*|https?|wss?|ftp|file|urn):\/\/(\*|(\*\.)?[^/*:]+(:(\d+|\*))?)?\/.*)$/;

/* ---------- small DOM helpers ---------- */

const $ = (sel) => document.querySelector(sel);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c !== null && c !== undefined) node.append(c);
  return node;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* ---------- widgets: each returns { el, get(), set(v), focus } ---------- */

const ctl = {};

const WIDGETS = {
  text(f, id) {
    const input = el('input', { type: 'text', id, placeholder: f.placeholder, spellcheck: 'false', 'aria-describedby': id + '-help' });
    return { el: input, get: () => input.value, set: (v) => { input.value = v || ''; } };
  },

  time(f, id) {
    const input = el('input', { type: 'time', id, step: 60, 'aria-describedby': id + '-help' });
    return { el: input, get: () => input.value, set: (v) => { input.value = v || ''; } };
  },

  select(f, id) {
    const sel = el('select', { id, 'aria-describedby': id + '-help' },
      el('option', { value: '' }, f.unsetLabel || 'Not set'),
      ...f.options.map(([value, note]) => el('option', { value }, note ? `${value} — ${note}` : value)));
    return { el: sel, get: () => sel.value, set: (v) => { sel.value = f.options.some(([o]) => o === v) ? v : ''; } };
  },

  list(f, id) {
    const rows = el('div', { class: 'list-rows', id: id + '-rows' });
    let first = true;

    function addRow(value = '', focus = false, after = null) {
      const row = el('div', { class: 'list-row' });
      const input = el('input', {
        type: 'text', value, placeholder: f.placeholder, spellcheck: 'false',
        'aria-label': `${f.title} entry`, 'aria-describedby': id + '-help',
      });
      if (first) { input.id = id; first = false; }
      const rm = el('button', {
        type: 'button', class: 'icon-btn', title: 'Remove entry', 'aria-label': `Remove ${f.title} entry`,
        onclick: () => {
          const next = row.nextElementSibling || row.previousElementSibling;
          const wasFirst = input.id === id;
          row.remove();
          if (!rows.children.length) addRow('', false);
          if (wasFirst) { first = true; claimId(); }
          (next ? next.querySelector('input') : rows.querySelector('input')).focus();
          render();
        },
      }, '×');
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addRow('', true, row); }
      });
      // Pasting several lines fills one row per line.
      input.addEventListener('paste', (e) => {
        const text = (e.clipboardData || window.clipboardData).getData('text');
        if (!/[\r\n]/.test(text)) return;
        e.preventDefault();
        const parts = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (!parts.length) return;
        if (!input.value.trim()) input.value = parts.shift();
        let prev = row;
        for (const p of parts) prev = addRow(p, false, prev);
        render();
      });
      row.append(input, rm);
      if (after) after.after(row); else rows.append(row);
      if (focus) input.focus();
      return row;
    }

    function claimId() {
      const input = rows.querySelector('input');
      if (input && first) { input.id = id; first = false; }
    }

    const add = el('button', {
      type: 'button', class: 'btn small list-add',
      onclick: () => { addRow('', true); render(); },
    }, '+ Add entry');

    addRow();
    return {
      el: el('div', { class: 'list' }, rows, add),
      rowInputs: () => [...rows.querySelectorAll('input')],
      get: () => [...rows.querySelectorAll('input')].map((i) => i.value),
      set: (arr) => {
        rows.replaceChildren();
        first = true;
        const values = Array.isArray(arr) && arr.length ? arr : [''];
        values.forEach((v) => addRow(v));
      },
    };
  },

  days(f, id) {
    const boxes = DAYS.map((d, i) => el('input', { type: 'checkbox', value: d, id: i === 0 ? id : undefined, 'aria-label': d }));
    const wrap = el('div', { class: 'days', role: 'group', 'aria-labelledby': id + '-label', 'aria-describedby': id + '-help' },
      ...boxes.map((b) => el('label', { class: 'chip' }, b, el('span', {}, b.value))));
    return {
      el: wrap,
      get: () => boxes.filter((b) => b.checked).map((b) => b.value),
      set: (arr) => { boxes.forEach((b) => { b.checked = Array.isArray(arr) && arr.includes(b.value); }); },
    };
  },

  version(f, id) {
    const name = id + '-mode';
    const radio = (value, extra) => el('input', { type: 'radio', name, value, id: extra });
    const rOff = radio('off', id);
    const rLatest = radio('latest');
    const rPin = radio('pin');
    const pin = el('input', { type: 'text', placeholder: '2.1.0', spellcheck: 'false', 'aria-label': 'Pinned version', class: 'mono' });
    rOff.checked = true;
    pin.addEventListener('focus', () => { if (!rPin.checked) { rPin.checked = true; render(); } });
    const wrap = el('div', { class: 'radios', role: 'radiogroup', 'aria-labelledby': id + '-label', 'aria-describedby': id + '-help' },
      el('label', { class: 'radio' }, rOff, 'Disabled — leave unset, no automatic updates'),
      el('label', { class: 'radio' }, rLatest, el('span', {}, 'Track ', el('code', {}, 'latest'))),
      el('div', { class: 'radio' }, el('label', { class: 'radio' }, rPin, 'Pin version'), pin));
    return {
      el: wrap,
      pinInput: pin,
      get: () => ({ mode: [rOff, rLatest, rPin].find((r) => r.checked).value, pin: pin.value }),
      set: (v) => {
        const mode = v && v.mode ? v.mode : 'off';
        rOff.checked = mode === 'off';
        rLatest.checked = mode === 'latest';
        rPin.checked = mode === 'pin';
        pin.value = (v && v.pin) || '';
      },
    };
  },
};

/* ---------- form building ---------- */

function buildForm() {
  const form = $('#form');
  for (const s of SECTIONS) {
    const body = el('div', { class: 'section-body' });
    for (const f of FIELDS.filter((x) => x.section === s.id)) body.append(buildField(f));
    form.append(el('details', { class: 'section', open: true }, el('summary', {}, s.title), body));
  }
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', render);
  form.addEventListener('change', render);
}

function buildField(f) {
  const id = 'f-' + f.key;
  const c = WIDGETS[f.widget](f, id);
  ctl[f.key] = c;
  const grouped = f.widget === 'days' || f.widget === 'version';
  const label = grouped
    ? el('span', { class: 'label', id: id + '-label' }, f.title)
    : el('label', { for: id, id: id + '-label' }, f.title);
  return el('div', { class: 'field', id: 'field-' + f.key },
    el('div', { class: 'field-head' }, label, el('code', { class: 'key' }, f.key)),
    c.el,
    el('p', { class: 'help', id: id + '-help' }, f.help),
    el('ul', { class: 'msgs', id: 'msgs-' + f.key }));
}

/* ---------- state <-> form ---------- */

function emptyState() {
  const s = {};
  for (const f of FIELDS) {
    s[f.key] = f.widget === 'list' || f.widget === 'days' ? []
      : f.widget === 'version' ? { mode: 'off', pin: '' } : '';
  }
  return s;
}

/** Raw form values, before any cleaning. */
function readForm() {
  const s = {};
  for (const f of FIELDS) s[f.key] = ctl[f.key].get();
  return s;
}

function setState(state) {
  const base = emptyState();
  for (const f of FIELDS) ctl[f.key].set(state && f.key in state ? state[f.key] : base[f.key]);
}

function policyToState(p) {
  const s = emptyState();
  for (const f of FIELDS) {
    if (!(f.key in p)) continue;
    const v = p[f.key];
    if (f.widget === 'version') s[f.key] = v === 'latest' ? { mode: 'latest', pin: '' } : { mode: 'pin', pin: v };
    else s[f.key] = v;
  }
  return s;
}

/** Plain policy object -> form. Used by Import. */
function fillForm(p) {
  setState(policyToState(p));
}

/* ---------- policy building + validation ---------- */

function plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; }

/**
 * Turns raw form state into the policy object (auto-fixing lists, omitting
 * empty fields) and validates it. Returns { policy, messages }.
 */
function buildPolicy(state) {
  const policy = {};
  const messages = [];
  const add = (key, level, text) => messages.push({ key, level, text });

  for (const f of FIELDS) {
    const v = state[f.key];
    switch (f.widget) {
      case 'list': {
        const trimmed = v.map((s) => s.trim()).filter(Boolean);
        const uniq = [...new Set(trimmed)];
        const dupes = trimmed.length - uniq.length;
        if (dupes) add(f.key, 'info', `${plural(dupes, 'duplicate entry', 'duplicate entries')} left out of the output.`);
        if (uniq.length) policy[f.key] = uniq;
        break;
      }
      case 'days':
        if (v.length) policy[f.key] = DAYS.filter((d) => v.includes(d));
        break;
      case 'version':
        if (v.mode === 'latest') policy[f.key] = 'latest';
        else if (v.mode === 'pin') {
          const pin = v.pin.trim();
          if (!pin) add(f.key, 'error', 'Enter the version to pin, e.g. 2.1.0, or choose another option.');
          else policy[f.key] = pin;
        }
        break;
      default:
        if (v.trim()) policy[f.key] = v.trim();
    }
  }

  return { policy, messages: messages.concat(validate(policy)) };
}

/** Rules that look at the cleaned policy. Removes keys it decides to drop. */
function validate(p) {
  const messages = [];
  const add = (key, level, text) => messages.push({ key, level, text });

  // Protected domains only apply to the …ExceptProtected modes.
  for (const [modeKey, listKey, keep] of [
    ['tabsCloseMode', 'tabsProtectedDomains', 'closeAllExceptProtected'],
    ['cookiesClearMode', 'cookiesProtectedDomains', 'clearAllExceptProtected'],
  ]) {
    if (p[listKey] && p[modeKey] !== keep) {
      delete p[listKey];
      add(modeKey, 'info', `Protected domains are left out of the output; they only apply when ${FIELD[modeKey].title} is ${keep}.`);
    }
  }

  if (p.allowedURLs) {
    const bad = p.allowedURLs.filter((u) => !RE_MATCH_PATTERN.test(u));
    if (bad.length) {
      const shown = bad.slice(0, 3).map((u) => `"${u}"`).join(', ') + (bad.length > 3 ? ` and ${bad.length - 3} more` : '');
      const noPath = bad.some((u) => /^[a-z*]+:\/\/[^/]+$/i.test(u));
      add('allowedURLs', 'error',
        `${shown} ${bad.length === 1 ? "isn't a match pattern" : "aren't match patterns"}. Use scheme://host/path, e.g. https://*.example.com/*` +
        (noPath ? ' (a path such as /* is required).' : '.'));
    }
  }

  if (p.targetVersion !== undefined && p.targetVersion !== 'latest' && !RE_VERSION.test(p.targetVersion)) {
    add('targetVersion', 'error', `"${p.targetVersion}" isn't a version. Use X.Y.Z, e.g. 2.1.0.`);
  }

  if (p.orgDomain !== undefined && !RE_DOMAIN.test(p.orgDomain)) {
    add('orgDomain', 'warning', `"${p.orgDomain}" doesn't look like a domain, e.g. example.com.`);
  }

  if (p.releaseChannel === 'dev') {
    add('releaseChannel', 'warning', "dev is rejected by builds that don't allow dev.");
  }

  const start = p.maintenanceWindowStart;
  const end = p.maintenanceWindowEnd;
  for (const k of ['maintenanceWindowStart', 'maintenanceWindowEnd']) {
    if (p[k] !== undefined && !RE_TIME.test(p[k])) add(k, 'error', `"${p[k]}" isn't 24-hour HH:MM.`);
  }
  if ((start === undefined) !== (end === undefined)) {
    add(start === undefined ? 'maintenanceWindowStart' : 'maintenanceWindowEnd', 'warning',
      'Only one of start and end is set: no window applies, updates run any time.');
  } else if (start !== undefined && start === end) {
    add('maintenanceWindowEnd', 'warning', 'Start equals end: the window never opens, updates never install.');
  } else if (start !== undefined && end < start) {
    add('maintenanceWindowEnd', 'info', 'End is earlier than start: the window crosses midnight.');
  }

  if (p.targetVersion === undefined) {
    const inert = ['releaseChannel', 'maintenanceWindowDays', 'maintenanceWindowStart', 'maintenanceWindowEnd', 'maintenanceWindowTimeZone']
      .filter((k) => p[k] !== undefined);
    if (inert.length) {
      add('targetVersion', 'warning',
        `${inert.map((k) => FIELD[k].title).join(', ')} ${inert.length === 1 ? 'has' : 'have'} no effect while updates are disabled.`);
    }
  }

  return messages;
}

/* ---------- output formats ---------- */

function toAdmin(p) {
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { Value: v }]));
}

function toPolicyFile(p, extId) {
  return { '3rdparty': { extensions: { [extId || '<extension-id>']: p } } };
}

const REG_ROOT = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Google\\Chrome\\3rdparty\\extensions';

/**
 * Windows .reg file. Strings are REG_SZ values on the extension's "policy"
 * key; lists are a subkey with values named 1, 2, 3… (how Chrome reads list
 * policies from the registry). The key is deleted first so entries left over
 * from an older policy don't linger. Uses CRLF line endings.
 */
function toReg(p, extId) {
  const base = `${REG_ROOT}\\${extId || '<extension-id>'}\\policy`;
  const q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const lines = [
    'Windows Registry Editor Version 5.00',
    '',
    "; Removes this extension's existing policy, then writes the new one.",
    `[-${base}]`,
    '',
    `[${base}]`,
  ];
  const lists = [];
  for (const [k, v] of Object.entries(p)) {
    if (Array.isArray(v)) lists.push([k, v]);
    else lines.push(`${q(k)}=${q(v)}`);
  }
  for (const [k, v] of lists) {
    lines.push('', `[${base}\\${k}]`, ...v.map((s, i) => `"${i + 1}"=${q(s)}`));
  }
  return lines.join('\r\n') + '\r\n';
}

const RE_REG_HEADER = /^﻿?\s*(Windows Registry Editor Version 5\.00|REGEDIT4)/i;

/** .reg text -> { obj, extId, notes }. Reads any hive and browser vendor path. */
function parseReg(text) {
  const notes = [];
  const obj = {};
  const lists = {};
  let extId = '';
  let section = null; // null = skip, '' = policy key, 'name' = list subkey
  const unq = (s) => s.replace(/\\(.)/g, '$1');
  const reKey = /^\[(-?)(.+)\]$/;
  const reVal = /^"((?:[^"\\]|\\.)*)"\s*=\s*"((?:[^"\\]|\\.)*)"$/;

  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || RE_REG_HEADER.test(line)) continue;
    const key = line.match(reKey);
    if (key) {
      section = null;
      if (key[1] === '-') continue;
      const m = key[2].match(/\\3rdparty\\extensions\\([^\\]+)\\policy(?:\\([^\\]+))?$/i);
      if (!m) { notes.push(`Skipped key ${key[2]}.`); continue; }
      if (!extId) extId = m[1];
      else if (m[1] !== extId) { notes.push(`Skipped key for another extension, ${m[1]}.`); continue; }
      section = m[2] || '';
      continue;
    }
    const val = line.match(reVal);
    if (!val) { notes.push(`Couldn't read line: ${line}`); continue; }
    if (section === null) continue;
    const name = unq(val[1]);
    const value = unq(val[2]);
    if (section === '') obj[name] = value;
    else (lists[section] = lists[section] || []).push([Number(name), value]);
  }
  for (const [k, arr] of Object.entries(lists)) obj[k] = arr.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  if (!extId) throw new Error('No …\\3rdparty\\extensions\\<id>\\policy key found in the .reg file.');
  return { obj, extId: extId === '<extension-id>' ? '' : extId, notes };
}

/* ---------- import ---------- */

function typeOk(f, v) {
  if (f.type === 'string[]') return Array.isArray(v) && v.every((x) => typeof x === 'string');
  if (f.type === 'days') return Array.isArray(v) && v.every((x) => DAYS.includes(x));
  if (typeof v !== 'string') return false;
  if (f.options) return f.options.some(([o]) => o === v);
  return true;
}

/** Any supported format -> { policy, format, extId, notes }. Throws on unusable input. */
function parseImport(text) {
  let obj;
  const notes = [];
  let format = 'plain';
  let extId = '';

  if (RE_REG_HEADER.test(text)) {
    const reg = parseReg(text);
    obj = reg.obj;
    extId = reg.extId;
    notes.push(...reg.notes);
    format = 'reg';
  } else {
    try { obj = JSON.parse(text); } catch (e) { throw new Error('Not valid JSON or .reg: ' + e.message); }
    if (!isObj(obj)) throw new Error('Expected a JSON object at the top level.');
  }

  if (format === 'reg') {
    // already unpacked
  } else if ('3rdparty' in obj) {
    const exts = isObj(obj['3rdparty']) ? obj['3rdparty'].extensions : null;
    if (!isObj(exts) || !Object.keys(exts).length) throw new Error('"3rdparty" has no "extensions" entry.');
    const ids = Object.keys(exts);
    extId = ids[0];
    if (ids.length > 1) notes.push(`File lists ${ids.length} extensions; using the first one, ${extId}.`);
    if (!isObj(exts[extId])) throw new Error(`Policy for ${extId} isn't an object.`);
    obj = exts[extId];
    format = 'file';
    if (extId === '<extension-id>') extId = '';
  } else if (Object.values(obj).some((v) => isObj(v) && 'Value' in v)) {
    format = 'admin';
    obj = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, isObj(v) && 'Value' in v ? v.Value : v]));
  }

  const policy = {};
  for (const [k, v] of Object.entries(obj)) {
    const f = FIELD[k];
    if (!f) { notes.push(`Unknown key "${k}" ignored.`); continue; }
    if (!typeOk(f, v)) {
      notes.push(f.options
        ? `"${k}" must be one of ${f.options.map(([o]) => o).join(', ')}; ignored.`
        : `"${k}" has the wrong type (expected ${f.type === 'days' ? 'an array of Mon–Sun' : f.type}); ignored.`);
      continue;
    }
    if (f.widget === 'time' && !RE_TIME.test(v)) { notes.push(`"${k}" value "${v}" isn't HH:MM; ignored.`); continue; }
    policy[k] = v;
  }
  return { policy, format, extId, notes };
}

function doImport() {
  const status = $('#import-status');
  const list = $('#import-notes');
  list.replaceChildren();
  status.className = 'status';
  const text = $('#import-text').value.trim();
  if (!text) { status.textContent = 'Paste a policy first.'; status.classList.add('err'); return; }
  let res;
  try { res = parseImport(text); } catch (e) {
    status.textContent = e.message;
    status.classList.add('err');
    return;
  }
  fillForm(res.policy);
  if (res.format === 'file' || res.format === 'reg') extIdInput.value = res.extId;
  setFormat(res.format);
  const names = { admin: 'Admin console', plain: 'plain JSON', file: 'policy file', reg: 'Windows .reg' };
  status.textContent = `Loaded ${names[res.format]} format: ${plural(Object.keys(res.policy).length, 'key', 'keys')}.`;
  status.classList.add('ok');
  for (const n of res.notes) list.append(el('li', { class: 'msg warning' }, n));
}

/* ---------- output panel ---------- */

let format = 'admin';
let outputText = '';
const output = $('#output');
const extIdInput = $('#ext-id');
const copyBtn = $('#copy-btn');
const downloadBtn = $('#download-btn');

function setFormat(f) {
  format = FORMATS[f] ? f : 'admin';
  for (const b of document.querySelectorAll('[role="tab"]')) {
    const on = b.dataset.format === format;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  render();
}

function validateExtId(id) {
  if (!id) return [{ key: 'extId', level: 'warning', text: 'No extension ID: the output has a <extension-id> placeholder. Replace it before deploying.' }];
  if (!RE_EXT_ID.test(id)) return [{ key: 'extId', level: 'error', text: 'An extension ID is 32 lowercase letters a–p.' }];
  return [];
}

function showMessages(messages) {
  const order = (k) => (k in FIELD ? FIELDS.indexOf(FIELD[k]) : FIELDS.length);
  messages.sort((a, b) => order(a.key) - order(b.key));

  for (const ul of document.querySelectorAll('.msgs[id^="msgs-"]')) ul.replaceChildren();
  for (const node of document.querySelectorAll('.field')) node.classList.remove('lvl-error', 'lvl-warning');

  for (const m of messages) {
    const ul = document.getElementById('msgs-' + m.key);
    if (ul) ul.append(el('li', { class: 'msg ' + m.level }, m.text));
    const field = m.key === 'extId' ? $('#extid-field') : document.getElementById('field-' + m.key);
    if (field && m.level !== 'info' && !field.classList.contains('lvl-error')) {
      field.classList.remove('lvl-warning');
      field.classList.add('lvl-' + m.level);
    }
  }

  const count = (lvl) => messages.filter((m) => m.level === lvl).length;
  const errors = count('error');
  const warnings = count('warning');
  const infos = count('info');
  const summary = $('#summary');
  summary.replaceChildren();
  const parts = [];
  if (errors) parts.push(plural(errors, 'error', 'errors') + ' (copy and download are blocked)');
  if (warnings) parts.push(plural(warnings, 'warning', 'warnings'));
  if (infos) parts.push(plural(infos, 'note', 'notes'));
  summary.append(el('p', { class: 'counts' + (parts.length ? '' : ' clean') }, parts.length ? parts.join(' · ') : 'No problems found.'));
  if (messages.length) {
    summary.append(el('ul', { class: 'msgs' }, ...messages.map((m) => {
      const title = m.key === 'extId' ? 'Extension ID' : FIELD[m.key].title;
      const target = m.key === 'extId' ? 'ext-id' : 'f-' + m.key;
      return el('li', { class: 'msg ' + m.level },
        el('a', {
          href: '#field-' + m.key,
          onclick: (e) => {
            e.preventDefault();
            const node = document.getElementById(target);
            if (!node) return;
            const det = node.closest('details');
            if (det) det.open = true;
            node.scrollIntoView({ block: 'center', behavior: 'smooth' });
            node.focus({ preventScroll: true });
          },
        }, title), ': ' + m.text);
    })));
  }
  return errors;
}

function render() {
  const state = readForm();

  for (const f of FIELDS) {
    if (!f.showIf) continue;
    const [k, v] = f.showIf;
    document.getElementById('field-' + f.key).hidden = state[k] !== v;
  }
  ctl.targetVersion.pinInput.setAttribute('aria-invalid',
    String(state.targetVersion.mode === 'pin' && state.targetVersion.pin.trim() !== '' && !RE_VERSION.test(state.targetVersion.pin.trim())));
  for (const input of ctl.allowedURLs.rowInputs()) {
    const v = input.value.trim();
    input.setAttribute('aria-invalid', String(v !== '' && !RE_MATCH_PATTERN.test(v)));
  }

  const { policy, messages } = buildPolicy(state);
  const extId = extIdInput.value.trim();
  const needsId = format === 'file' || format === 'reg';
  $('#extid-field').hidden = !needsId;
  if (needsId) messages.push(...validateExtId(extId));

  if (format === 'reg') outputText = toReg(policy, extId);
  else {
    const out = format === 'admin' ? toAdmin(policy) : format === 'file' ? toPolicyFile(policy, extId) : policy;
    outputText = JSON.stringify(out, null, 2) + '\n';
  }
  output.value = outputText;
  $('#format-hint').textContent = FORMATS[format];

  const errors = showMessages(messages);
  copyBtn.disabled = downloadBtn.disabled = errors > 0;
  output.classList.toggle('blocked', errors > 0);

  save(state, extId);
}

/* ---------- copy / download / reset ---------- */

function flash(btn, text) {
  const orig = btn.dataset.label || (btn.dataset.label = btn.textContent);
  btn.textContent = text;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.textContent = orig; }, 2000);
}

async function copy() {
  const text = outputText; // keeps CRLF for .reg (a textarea's value turns it into LF)
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch { /* fall back below */ }
  if (!ok) {
    output.focus();
    output.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    output.setSelectionRange(0, 0);
  }
  flash(copyBtn, ok ? 'Copied' : 'Copy failed — select and copy by hand');
}

function download() {
  let blob;
  if (format === 'reg') {
    // regedit reads "Version 5.00" files as UTF-16LE with a BOM; this keeps non-ASCII printer names intact.
    const bytes = new Uint8Array(2 + outputText.length * 2);
    bytes[0] = 0xff; bytes[1] = 0xfe;
    for (let i = 0; i < outputText.length; i++) {
      const c = outputText.charCodeAt(i);
      bytes[2 + i * 2] = c & 0xff;
      bytes[3 + i * 2] = c >> 8;
    }
    blob = new Blob([bytes], { type: 'text/plain' });
  } else {
    blob = new Blob([outputText], { type: 'application/json' });
  }
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: format === 'reg' ? 'policy.reg' : 'policy.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reset() {
  if (!confirm('Clear every field?')) return;
  setState(emptyState());
  extIdInput.value = '';
  $('#import-text').value = '';
  $('#import-status').textContent = '';
  $('#import-notes').replaceChildren();
  render();
}

/* ---------- localStorage (best effort) ---------- */

function save(state, extId) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, extId, format })); } catch { /* ignore */ }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!isObj(saved)) return;
    if (isObj(saved.state)) {
      const s = emptyState();
      for (const f of FIELDS) {
        const v = saved.state[f.key];
        const okType = f.widget === 'version' ? isObj(v) : Array.isArray(s[f.key]) ? Array.isArray(v) : typeof v === 'string';
        if (okType) s[f.key] = v;
      }
      setState(s);
    }
    if (typeof saved.extId === 'string') extIdInput.value = saved.extId;
    if (FORMATS[saved.format]) format = saved.format;
  } catch { /* ignore */ }
}

/* ---------- init ---------- */

function init() {
  buildForm();
  load();

  const tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => setFormat(b.dataset.format));
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      next.focus();
      setFormat(next.dataset.format);
    });
  });

  extIdInput.addEventListener('input', render);
  copyBtn.addEventListener('click', copy);
  downloadBtn.addEventListener('click', download);
  $('#reset-btn').addEventListener('click', reset);
  $('#import-btn').addEventListener('click', doImport);

  setFormat(format);
}

init();
