# Policy Generator

A static page that builds the extension's managed policy as JSON.
No build step, no dependencies, no network calls.

## Use it

Open `index.html` straight from disk (`file://`) or from the hosted site. Fill in
the form; fields left empty are left out. Pick an output format:

| Tab | Use |
|---|---|
| Admin console | Paste into Google Admin console → Apps & extensions → Users & browsers → extension → *Policy for extensions*. Each key is wrapped in `{"Value": ...}`. |
| Plain JSON | The bare object `chrome.storage.managed` returns. For tests and docs. |
| Linux / macOS file | `{"3rdparty": {"extensions": {"<id>": {...}}}}`, e.g. `/etc/opt/chrome/policies/managed/policy.json`. Needs the extension ID. |
| Windows .reg | Registry file for `HKLM\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<id>\policy`. Strings are `REG_SZ` values; lists are a subkey with values `"1"`, `"2"`…. The key is deleted first, so re-importing replaces the old policy. Downloaded as UTF-16LE with a BOM (what regedit expects). Import with `reg import policy.reg` as administrator. For Edge, change `Google\Chrome` to `Microsoft\Edge`. Needs the extension ID. |

Errors (bad match pattern, bad pinned version, bad extension ID, bad `HH:MM`)
block Copy and Download. Warnings and notes only inform.

**Import** takes any of the four formats (JSON or .reg) and fills the form, so an
existing policy can be edited. The form is also kept in `localStorage` between
visits; **Reset** clears it.

## Keeping it in sync with schema.json

`FIELDS` at the top of `app.js` mirrors `CPEExtension/src/extension/schema.json`
by hand, because a `file://` page can't fetch the schema. **Whenever schema.json
changes, update `FIELDS`**: key, title, enum values and `help` (the schema
`description`, copied verbatim). Validation rules live in `validate()`.

## Files

- `index.html` – layout and output panel
- `style.css` – layout and light/dark theme
- `app.js` – field definitions, validation, output formats, import, copy/download
