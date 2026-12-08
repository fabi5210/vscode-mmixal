import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("../out/core.cjs");

// "|" marks the cursor
const ctx = (s) => {
  const col = s.indexOf("|");
  const c = core.cursorContext(s.replace("|", ""), 0, col);
  return c.field === "operand" ? `operand:${c.opcode}:${c.index}` : c.field;
};

test("field detection", () => {
  assert.equal(ctx("Ma|"), "label");
  assert.equal(ctx("|"), "label");
  assert.equal(ctx("\t|"), "opcode");
  assert.equal(ctx("        AD|"), "opcode");
  assert.equal(ctx("Main    LD|"), "opcode");
  assert.equal(ctx("Main    |"), "opcode");
  assert.equal(ctx("        ADD     |"), "operand:ADD:0");
  assert.equal(ctx("        ADD     $1,|"), "operand:ADD:1");
  assert.equal(ctx("        ADD     $1,$2,$|"), "operand:ADD:2");
  assert.equal(ctx('        BYTE    "a,b",|'), "operand:BYTE:1");
  assert.equal(ctx("        CMP     $1,',',|"), "operand:CMP:2");
  assert.equal(ctx("        ADD     $1,$2,$3   co|"), "comment");
  assert.equal(ctx("% comm|"), "none");
  assert.equal(ctx("        SET $1,0; ADD $2,|"), "operand:ADD:1");
});

test("operand spec and local refs", () => {
  assert.deepEqual(core.operandSpec("ADD").parts, ["$X", "$Y", "$Z|Z"]);
  assert.deepEqual(core.operandSpec("IS").parts, ["expression"]);
  const doc = core.parseDocument(["1H SWYM", "2H SWYM", " JMP 1B", "3H SWYM"].join("\n"));
  assert.deepEqual(core.availableLocalRefs(doc, 2), ["1B", "2B", "3F"]);
});
