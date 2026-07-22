import { describe, expect, it } from "vitest";
import { csvRowsToObjects, parseCsv } from "./csv";

describe("parseCsv", () => {
  it("parses a simple, well-formed CSV (this is the real shape from export_students_csv.py)", () => {
    const text = "external_id,first_name,last_name\nLEG001,Jane,Doe\nLEG002,John,Smith\n";
    const { headers, rows } = parseCsv(text);
    expect(headers).toEqual(["external_id", "first_name", "last_name"]);
    expect(rows).toEqual([
      ["LEG001", "Jane", "Doe"],
      ["LEG002", "John", "Smith"],
    ]);
  });

  it("does not require a trailing newline", () => {
    const text = "a,b\n1,2";
    const { rows } = parseCsv(text);
    expect(rows).toEqual([["1", "2"]]);
  });

  it("normalizes CRLF line endings", () => {
    const text = "a,b\r\n1,2\r\n3,4\r\n";
    const { rows } = parseCsv(text);
    expect(rows).toEqual([
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("handles a quoted field containing a comma", () => {
    const text = 'a,b\n"Smith, Jr.",2';
    const { rows } = parseCsv(text);
    expect(rows).toEqual([["Smith, Jr.", "2"]]);
  });

  it("handles a quoted field containing an escaped quote", () => {
    const text = 'a,b\n"She said ""hi""",2';
    const { rows } = parseCsv(text);
    expect(rows).toEqual([['She said "hi"', "2"]]);
  });

  it("handles a quoted field containing an embedded newline", () => {
    const text = 'a,b\n"line one\nline two",2';
    const { rows } = parseCsv(text);
    expect(rows).toEqual([["line one\nline two", "2"]]);
  });

  it("preserves blank cells (a row with fewer commas than headers is NOT this parser's job to pad)", () => {
    const text = "a,b,c\n1,,3";
    const { rows } = parseCsv(text);
    expect(rows).toEqual([["1", "", "3"]]);
  });

  it("drops a spurious trailing blank line", () => {
    const text = "a,b\n1,2\n\n";
    const { rows } = parseCsv(text);
    expect(rows).toEqual([["1", "2"]]);
  });

  it("returns empty headers/rows for an empty file", () => {
    expect(parseCsv("")).toEqual({ headers: [], rows: [] });
  });
});

describe("csvRowsToObjects", () => {
  it("keys each row by the CSV's own header text", () => {
    const objs = csvRowsToObjects(
      ["first_name", "last_name"],
      [
        ["Jane", "Doe"],
        ["John", "Smith"],
      ],
    );
    expect(objs).toEqual([
      { first_name: "Jane", last_name: "Doe" },
      { first_name: "John", last_name: "Smith" },
    ]);
  });

  it("fills a missing trailing cell with an empty string rather than leaving it undefined", () => {
    const objs = csvRowsToObjects(["a", "b", "c"], [["1"]]);
    expect(objs).toEqual([{ a: "1", b: "", c: "" }]);
  });
});
