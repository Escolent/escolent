// A small, dependency-free CSV parser.
//
// "Prefer boring technology / every new dependency is a debt" (CLAUDE.md) —
// the input this reads is a well-formed CSV export (either
// `supabase/seed/export_students_csv.py`'s own output, or a real legacy SIS
// export shaped the same way: one header row, comma-separated, occasionally
// a quoted field). That doesn't need a full npm CSV library; it needs
// RFC 4180's quoting rules (a quoted field can contain commas, newlines, and
// `""`-escaped quotes) handled correctly, which is what this file does and
// nothing more.
//
// If a future import source turns out to need real RFC 4180 edge cases this
// doesn't cover (BOM handling, alternate delimiters, etc.), that's the
// moment to reconsider a real dependency — not before.

export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

export function parseCsv(text: string): ParsedCsv {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };

  while (i < n) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (c === ",") {
      pushField();
      i += 1;
      continue;
    }
    if (c === "\r") {
      i += 1; // normalize CRLF -> LF by just skipping the \r
      continue;
    }
    if (c === "\n") {
      pushRow();
      i += 1;
      continue;
    }
    field += c;
    i += 1;
  }
  // The file may or may not end with a trailing newline — either way,
  // whatever's left in `field`/`row` is real data and must not be dropped.
  if (field.length > 0 || row.length > 0) {
    pushRow();
  }

  // A trailing blank line (common after the last real row) would otherwise
  // produce one spurious all-empty row.
  while (rows.length > 0 && rows[rows.length - 1].every((v) => v === "")) {
    rows.pop();
  }

  if (rows.length === 0) {
    return { headers: [], rows: [] };
  }
  const [headers, ...dataRows] = rows;
  return { headers, rows: dataRows };
}

/** Turns parsed rows into one plain object per row, keyed by the ORIGINAL
 * CSV header text (not yet mapped to a `students` field — that's the
 * mapping step's job). This is what gets stored, verbatim, as
 * `import_rows.raw`. */
export function csvRowsToObjects(headers: string[], rows: string[][]): Record<string, string>[] {
  return rows.map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] ?? "";
    });
    return obj;
  });
}
