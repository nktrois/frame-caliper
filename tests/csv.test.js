const test = require("node:test");
const assert = require("node:assert");
const { parseCSV, toCSV } = require("../csv.js");

test("round trip with quotes, commas and empty cells", () => {
  const cols = ["frame", "note", "value"];
  const rows = [
    { frame: "a", note: 'say "hi", ok', value: 1.5 },
    { frame: "b", note: "line\nbreak", value: null },
    { frame: "c", note: "", value: NaN },
  ];
  const back = parseCSV(toCSV(cols, rows));
  assert.deepStrictEqual(back, [
    { frame: "a", note: 'say "hi", ok', value: "1.5" },
    { frame: "b", note: "line\nbreak", value: "" },
    { frame: "c", note: "", value: "" },
  ]);
});

test("reads CRLF files with a BOM", () => {
  const rows = parseCSV("﻿frame,x\r\nf1,2\r\nf2,3\r\n");
  assert.deepStrictEqual(rows, [{ frame: "f1", x: "2" }, { frame: "f2", x: "3" }]);
});
