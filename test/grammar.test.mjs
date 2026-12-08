import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenize, scopeOf } from "./tokenize.mjs";

const S = (line, text) => scopeOf(line, text);

test("#hex is a hexadecimal number, never a color", () => {
  for (const hex of ["FF", "FFFFFF", "ABCDEF", "a", "100", "FF00FF00"]) {
    const line = `        OCTA    #${hex}`;
    assert.equal(S(line, hex), "constant.numeric.hex.mmix");
    const all = tokenize(line)[0].flatMap((t) => t.scopes).join(" ");
    assert.doesNotMatch(all, /color/);
  }
  assert.equal(S("        SETL    $1,#FF", "#"), "punctuation.definition.numeric.hex.mmix");
  assert.equal(S("        SETL    $1,#FG", "#FG"), "invalid.illegal.numeric.hex.mmix");
});

test("labels, opcodes and pseudo-ops by column", () => {
  const l = "Main    LDA     $255,Text";
  assert.equal(S(l, "Main"), "entity.name.function.label.mmix");
  assert.equal(S(l, "LDA"), "keyword.other.instruction.memory.load.mmix");
  assert.equal(S(l, "Text"), "variable.other.symbol.mmix");
  assert.equal(S("Buf     GREG    0", "GREG"), "storage.type.pseudo-op.mmix");
  assert.equal(S("        PBNZ    $1,1B", "PBNZ"), "keyword.control.instruction.branch.mmix");
  assert.equal(S("        16ADDU  $1,$2,$3", "16ADDU"), "keyword.other.instruction.arithmetic.mmix");
  assert.equal(S("        ADDU    $1,$2,$3", "ADDU"), "keyword.other.instruction.arithmetic.mmix");
  assert.equal(S("        add     $1,$2,$3", "add"), "invalid.illegal.unknown-opcode.mmix");
  assert.equal(S("my_label:x IS 5", "my_label:x"), "entity.name.function.label.mmix");
});

test("opcode names inside operands are not keywords", () => {
  assert.equal(S("        LDA     $1,ADD", "ADD"), "variable.other.symbol.mmix");
  assert.equal(S("SET     IS      5", "SET"), "entity.name.function.label.mmix");
});

test("local labels", () => {
  assert.equal(S("2H      SUB     $1,$1,1", "2H"), "entity.name.label.local.mmix");
  assert.equal(S("        PBP     $1,2B", "2B"), "variable.other.label.local.mmix");
  assert.equal(S("        JMP     3F", "3F"), "variable.other.label.local.mmix");
});

test("registers", () => {
  assert.equal(S("        ADD     $0,$1,$2", "0"), "variable.language.register.mmix");
  assert.equal(S("        ADD     $255,$1,$2", "255"), "variable.language.register.mmix");
  assert.equal(S("        ADD     $256,$1,$2", "$256"), "invalid.illegal.register.mmix");
  assert.equal(S("        GET     $1,rJ", "rJ"), "variable.language.special-register.mmix");
  assert.equal(S("        PUT     rBB,$1", "rBB"), "variable.language.special-register.mmix");
  assert.equal(S("        LDA     $1,rJx", "rJx"), "variable.other.symbol.mmix");
});

test("comments", () => {
  assert.equal(S("% full line", "% full line"), "comment.line.mmix");
  assert.equal(S("   ; indented", "; indented"), "comment.line.mmix");
  assert.equal(S("* star", "* star"), "comment.line.mmix");
  assert.equal(S("        ADD     $1,$2,3   add three", "add three"), "comment.line.trailing.mmix");
  assert.equal(S("        ADD     $1,$2,3 #FF stays comment", "#FF stays comment"), "comment.line.trailing.mmix");
});

test("strings and chars may contain blanks, commas and semicolons", () => {
  const l = 'Msg     BYTE    "a, b; c",#a,0   tail';
  assert.equal(S(l, "a, b; c"), "string.quoted.double.mmix");
  assert.equal(S(l, "a"), "constant.numeric.hex.mmix");
  assert.equal(S(l, "tail"), "comment.line.trailing.mmix");
  assert.equal(S("        CMP     $1,$2,' '", " "), "constant.character.mmix");
});

test("mmixal rules: ';' after blanks starts a new statement, not a comment", () => {
  const l = "        ADD     $1,$2,3   ; SUB $4,$4,1";
  assert.equal(S(l, "SUB"), "keyword.other.instruction.arithmetic.mmix");
  const l2 = "        ADD     $1,$2,3   ; oops";
  assert.equal(S(l2, "oops"), "invalid.illegal.unknown-opcode.mmix");
});

test("label followed by a comment instead of an opcode", () => {
  const l = "Start   % nothing here";
  assert.equal(S(l, "Start"), "entity.name.function.label.mmix");
  assert.equal(S(l, "% nothing here"), "comment.line.mmix");
});

test("local labels are uppercase only", () => {
  assert.equal(S("2h      SWYM", "2h"), "invalid.illegal.label.mmix");
  assert.equal(S("        JMP     2f", "2f"), "invalid.illegal.numeric.mmix");
});

test("semicolon separates statements", () => {
  const l = "        SET     $1,0; SET $2,#10";
  assert.equal(S(l, ";"), "punctuation.terminator.statement.mmix");
  const toks = tokenize(l)[0].filter((t) => t.text === "SET");
  assert.equal(toks.length, 2);
  for (const t of toks) assert.equal(t.scopes.at(-1), "keyword.other.instruction.immediate.mmix");
  assert.equal(S(l, "10"), "constant.numeric.hex.mmix");
});

test("predefined symbols and operators", () => {
  const l = "        TRAP    0,Fputs,StdOut";
  assert.equal(S(l, "Fputs"), "constant.language.predefined.mmix");
  assert.equal(S(l, "StdOut"), "constant.language.predefined.mmix");
  assert.equal(S("        LOC     Data_Segment", "Data_Segment"), "constant.language.predefined.mmix");
  assert.equal(S("        LOC     @+8", "@"), "variable.language.location-counter.mmix");
  assert.equal(S("        LOC     @+8", "+"), "keyword.operator.arithmetic.mmix");
  assert.equal(S("x       IS      1<<4", "<<"), "keyword.operator.arithmetic.mmix");
});
