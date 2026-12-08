import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, existsSync } from "node:fs";
const require = createRequire(import.meta.url);
const core = require("../out/core.cjs");
const spaces = { ...core.DEFAULT_FORMAT_OPTIONS, useTabs: false };
const fmt = (l, o = spaces) => core.formatLine(l, o);

test("comment starts exactly at commentColumn", () => {
  assert.equal(fmt("Main LDA $255,Text   % load").indexOf("%"), 40);
});

test("aligns label, opcode, operands and comment (spaces)", () => {
  assert.equal(fmt("Main LDA $255,Text   % load"), "Main    LDA     $255,Text" + " ".repeat(15) + "% load");
  assert.equal(fmt("  add $1,$2,$3"), "        ADD     $1,$2,$3");
  assert.equal(fmt("VeryLongLabel SET $1,0"), "VeryLongLabel SET $1,0");
});

test("aligns with tabs", () => {
  const o = core.DEFAULT_FORMAT_OPTIONS;
  assert.equal(fmt("Main LDA $255,Text", o), "Main\tLDA\t$255,Text");
  assert.equal(fmt(" TRAP 0,Halt,0 bye", o), "\tTRAP\t0,Halt,0\t\tbye");
});

test("strings and chars are copied verbatim", () => {
  assert.equal(fmt('Msg BYTE "a  b ; c",#a,0'), 'Msg     BYTE    "a  b ; c",#a,0');
  assert.equal(fmt(" CMP $1,$2,' '  blank"), "        CMP     $1,$2,' '" + " ".repeat(15) + "blank");
});

test("comment lines, blank lines and label-comments", () => {
  assert.equal(fmt("% hello   "), "% hello");
  assert.equal(fmt("    // indented   "), "    // indented");
  assert.equal(fmt("   \t "), "");
  assert.equal(fmt("Lbl   % nothing"), "Lbl                                     % nothing");
});

test("semicolon continuations keep mmixal semantics", () => {
  assert.equal(fmt(" SET $1,0 ;  SET $2,1"), "        SET     $1,0; SET $2,1");
  assert.equal(fmt(" SET $1,0;Lbl SWYM"), "        SET     $1,0;Lbl SWYM");
});

test("lowercase known opcodes are fixed, unknown ones left alone", () => {
  assert.equal(fmt(" pushj $1,F"), "        PUSHJ   $1,F");
  assert.equal(fmt(" foo $1"), "        foo     $1");
  assert.equal(fmt(" pushj $1,F", { ...spaces, uppercaseOpcodes: false }), "        pushj   $1,F");
});

// Semantic check: the parser must see the same statements before and after formatting.
const shape = (src) =>
  core.parseDocument(src).statements.map((s) => [
    s.label?.text ?? "",
    (s.opcode?.text ?? "").toUpperCase(),
    s.operands.map((t) => `${t.kind}:${t.text}`).join(" "),
  ]);

const corpus = [
  "examples/hello.mms",
  ...(existsSync("templates") ? readdirSync("templates").map((f) => `templates/${f}`) : []),
];

test("formatting is idempotent and preserves meaning", () => {
  for (const file of corpus) {
    const src = readFileSync(file, "utf8");
    for (const o of [core.DEFAULT_FORMAT_OPTIONS, spaces, { ...spaces, alignComments: false }]) {
      const once = core.formatText(src, o);
      assert.equal(core.formatText(once, o), once, `${file} not idempotent`);
      assert.deepEqual(shape(once), shape(src), `${file} changed meaning`);
    }
  }
});
