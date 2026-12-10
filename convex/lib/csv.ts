// CSV helpers. Cells that a spreadsheet would read as a formula (starting with
// = + - @, a tab or a carriage return) get a leading apostrophe, so an
// attendee who types "=HYPERLINK(...)" as their name can't run anything when
// staff open the export in Excel or Google Sheets.

export function neutralizeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "string" ? neutralizeCell(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
