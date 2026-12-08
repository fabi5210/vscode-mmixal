import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("../out/core.cjs");

const problems = (src) => core.computeProblems(core.parseDocument(src)).map((p) => `${p.span.line}:${p.span.text}:${p.severity}`);

test("database covers all 256 opcodes exactly once", () => {
  const seen = new Map();
  for (const i of core.instructions.values()) for (const o of i.opcodes) seen.set(o, (seen.get(o) ?? 0) + 1);
  assert.equal(seen.size, 256);
  for (const n of seen.values()) assert.equal(n, 1);
  assert.equal(core.specialRegisters.size, 32);
});

test("grammar opcode list and database agree", async () => {
  const { OPCODES, PSEUDO } = await import("../scripts/build-grammar.mjs");
  const grammarOps = new Set(Object.values(OPCODES).join(" ").split(/\s+/));
  for (const n of [...core.instructions.keys(), ...core.aliases.keys()]) assert.ok(grammarOps.has(n), `${n} missing in grammar`);
  for (const n of grammarOps) assert.ok(core.isKnownOpcode(n), `${n} missing in database`);
  for (const n of PSEUDO.split(" ")) assert.ok(core.pseudoOps.has(n), `${n} pseudo-op missing`);
});

test("parses label / opcode / operands / comment", () => {
  const [st] = core.parseLine('Msg     BYTE    "a b",#a,0   trailing comment', 0);
  assert.equal(st.label.text, "Msg");
  assert.equal(st.opcode.text, "BYTE");
  assert.deepEqual(st.operands.map((t) => t.kind), ["string", "comma", "hex", "comma", "decimal"]);
});

test("semicolons, also after blanks, separate statements", () => {
  const sts = core.parseLine("        SET $1,0 ; SET $2,1; INCL $2,1", 0);
  assert.deepEqual(sts.map((s) => s.opcode.text), ["SET", "SET", "INCL"]);
  // mmixal: the label field starts right after ';', so ";X ..." makes X a label
  const [, st] = core.parseLine("        SET $1,0;Lbl SWYM", 0);
  assert.equal(st.label.text, "Lbl");
  assert.equal(st.opcode.text, "SWYM");
});

test("comment lines and label-only-comment lines", () => {
  assert.equal(core.parseLine("% hi", 0).length, 0);
  assert.equal(core.parseLine("   // hi", 0).length, 0);
  const [st] = core.parseLine("Lbl  % hi", 0);
  assert.equal(st.label.text, "Lbl");
  assert.equal(st.opcode, undefined);
});

test("local labels resolve backward and forward", () => {
  const doc = core.parseDocument(["1H      SWYM", "        JMP     1B", "        JMP     1F", "1H      SWYM"].join("\n"));
  const b = doc.byLine[1][0].operands[0];
  const f = doc.byLine[2][0].operands[0];
  assert.equal(core.resolveLocal(doc, b).line, 0);
  assert.equal(core.resolveLocal(doc, f).line, 3);
});

test("diagnostics", () => {
  const src = [
    "Main    ADD     $256,$1,#FG",
    "        add     $1,$1,1",
    "        JMP     Nowhere",
    "        JMP     3B",
    "Main    SWYM",
    "        TRAP    0,Halt,0",
    "        LDA     $1,Main",
  ].join("\n");
  assert.deepEqual(problems(src), [
    "0:$256:error",
    "0:#FG:error",
    "1:add:error",
    "2:Nowhere:error",
    "3:3B:error",
    "4:Main:error",
  ]);
});

test("no false positives on a clean program", () => {
  const src = [
    "% clean",
    "        LOC     Data_Segment",
    "        GREG    @",
    'Text    BYTE    "Hi",#a,0',
    "        LOC     #100",
    "Main    LDA     $255,Text",
    "        TRAP    0,Fputs,StdOut",
    "        GET     $0,rJ",
    "2H      SUB     $1,$1,1",
    "        PBP     $1,2B",
    "        FLOT    $2,ROUND_NEAR,$1",
    "        TRAP    0,Halt,0",
  ].join("\n");
  assert.deepEqual(problems(src), []);
});

test("numeric values", () => {
  assert.equal(core.numericValue("#FF"), 255n);
  assert.equal(core.numericValue("#FFFFFFFFFFFFFFFF"), 2n ** 64n - 1n);
  assert.equal(core.numericValue("42"), 42n);
});
