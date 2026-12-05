// Minimal CSV reading and writing (comma separated, RFC 4180 quoting).

(function (root) {
  function parseCSV(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    text = text.replace(/^﻿/, "");
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = "";
        if (row.length > 1 || row[0] !== "") rows.push(row);
        row = [];
      } else field += ch;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    if (!rows.length) return [];
    const head = rows[0].map(s => s.trim());
    return rows.slice(1).map(r => {
      const o = {};
      head.forEach((k, j) => { o[k] = r[j] == null ? "" : r[j]; });
      return o;
    });
  }

  function cell(v) {
    if (v == null || (typeof v === "number" && !isFinite(v))) return "";
    const s = String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(columns, rows) {
    const lines = [columns.join(",")];
    for (const r of rows) lines.push(columns.map(c => cell(r[c])).join(","));
    return lines.join("\n") + "\n";
  }

  const api = { parseCSV, toCSV };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else Object.assign(root, api);
})(this);
