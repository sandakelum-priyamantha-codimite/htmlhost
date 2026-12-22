# PDF to Byte Array

A static page that reads a PDF and writes its bytes as a copyable array.
No build step, no dependencies, no network calls; the file never leaves the page.

## Use it

Open `index.html` from disk (`file://`) or from the hosted site, choose or drop a
PDF, pick a format, then **Copy** or **Download**.

| Tab | Output |
|---|---|
| Decimal | `37, 80, 68, 70, …` |
| Hex | `0x25, 0x50, 0x44, 0x46, …` |
| JavaScript | `const pdfBytes = new Uint8Array([ … ]);` |
| C# | `byte[] pdfBytes = new byte[] { … };` |
| Java | `byte[] pdfBytes = { … };` with signed values (`0xFF` → `-1`). Java can't compile array literals much over ~8 KB ("code too large"); use Base64 for bigger files. |
| Python | `pdf_bytes = bytes.fromhex("…" "…")` |
| Base64 | One line, for decoding at runtime. |

**Bytes per line** sets the wrapping (0 = one line). Files without a `%PDF-`
header are still converted, with a warning. Output over 2 million characters is
truncated in the preview only; Copy and Download use the full text. The chosen
format and line width are kept in `localStorage`.

## Files

- `index.html` – layout
- `style.css` – light/dark theme
- `app.js` – file reading, output formats, copy/download
