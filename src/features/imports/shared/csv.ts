export const CSV_LIMITS = { bytes: 20 * 1024 * 1024, rows: 20_000, columns: 200, field: 100_000 };

export class CsvError extends Error {
  constructor(
    readonly reason: "empty" | "encoding" | "unfinished" | "rows" | "columns" | "field",
    /** The line in the file where the problem starts. Never any of its text. */
    readonly line: number | null = null,
  ) {
    super(reason);
    this.name = "CsvError";
  }
}

export interface CsvRow {
  line: number;
  cells: string[];
}

/** Read comma-separated rows. Quoted cells may hold commas, quotation marks and line breaks. */
export function parseCsv(bytes: Uint8Array, limits = CSV_LIMITS): CsvRow[] {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new CsvError("encoding");
  }
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let at = 0;
  let line = 1;
  let rowLine = 1;
  const endRow = () => {
    if (cells.length > 1 || cells[0] !== "") {
      // The first row holds the column names.
      if (rows.length > limits.rows) throw new CsvError("rows", rowLine);
      rows.push({ line: rowLine, cells });
    }
    cells = [];
    rowLine = line;
  };
  while (at < text.length) {
    let value = "";
    if (text[at] === '"') {
      const startLine = line;
      at++;
      for (;;) {
        const quote = text.indexOf('"', at);
        if (quote === -1) throw new CsvError("unfinished", startLine);
        value += text.slice(at, quote);
        if (value.length > limits.field) throw new CsvError("field", startLine);
        at = quote + 1;
        if (text[at] !== '"') break;
        value += '"';
        at++;
      }
      for (let index = value.indexOf("\n"); index !== -1; index = value.indexOf("\n", index + 1)) line++;
    }
    let end = at;
    while (end < text.length && text[end] !== "," && text[end] !== "\n" && text[end] !== "\r") end++;
    value += text.slice(at, end);
    if (value.length > limits.field) throw new CsvError("field", line);
    cells.push(value);
    if (cells.length > limits.columns) throw new CsvError("columns", line);
    at = end;
    if (text[at] === ",") {
      at++;
      // A comma at the very end still opens one more empty cell.
      if (at === text.length) cells.push("");
      continue;
    }
    if (text[at] === "\r") at++;
    if (text[at] === "\n") at++;
    if (at < text.length || end < text.length) line++;
    endRow();
  }
  if (cells.length) endRow();
  if (!rows.length) throw new CsvError("empty");
  return rows;
}
