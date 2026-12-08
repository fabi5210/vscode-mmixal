// Generates syntaxes/mmix.tmLanguage.json.
// MMIXAL is column-oriented:  LABEL <ws> OPCODE <ws> OPERANDS <ws> comment
// so the grammar models that structure instead of matching keywords anywhere.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const OPCODES = {
  load: "LDB LDBU LDW LDWU LDT LDTU LDO LDOU LDSF LDHT LDUNC LDVTS CSWAP PRELD PREGO LDA",
  store: "STB STBU STW STWU STT STTU STO STOU STSF STHT STCO STUNC PREST",
  arithmetic: "ADD ADDU SUB SUBU MUL MULU DIV DIVU NEG NEGU 2ADDU 4ADDU 8ADDU 16ADDU CMP CMPU SL SLU SR SRU",
  bitwise: "AND OR XOR ANDN ORN NAND NOR NXOR BDIF WDIF TDIF ODIF MUX SADD MOR MXOR",
  immediate: "SETH SETMH SETML SETL INCH INCMH INCML INCL ORH ORMH ORML ORL ANDNH ANDNMH ANDNML ANDNL SET",
  float: "FADD FSUB FMUL FDIV FREM FSQRT FINT FIX FIXU FLOT FLOTU SFLOT SFLOTU FCMP FCMPE FEQL FEQLE FUN FUNE",
  conditional: "CSN CSZ CSP CSOD CSNN CSNZ CSNP CSEV ZSN ZSZ ZSP ZSOD ZSNN ZSNZ ZSNP ZSEV",
  branch: "BN BZ BP BOD BNN BNZ BNP BEV PBN PBZ PBP PBOD PBNN PBNZ PBNP PBEV",
  jump: "JMP GO PUSHJ PUSHGO POP GETA",
  system: "TRAP TRIP RESUME SAVE UNSAVE SYNC SWYM SYNCD SYNCID GET PUT",
};
export const PSEUDO = "IS GREG LOC BYTE WYDE TETRA OCTA PREFIX LOCAL BSPEC ESPEC";

// Base scope per category: chosen so that common themes give
// control flow, memory access, directives and plain ALU ops distinct colors.
const SCOPE = {
  load: "keyword.other.instruction.memory.load",
  store: "keyword.other.instruction.memory.store",
  arithmetic: "keyword.other.instruction.arithmetic",
  bitwise: "keyword.other.instruction.bitwise",
  immediate: "keyword.other.instruction.immediate",
  float: "keyword.other.instruction.float",
  conditional: "keyword.other.instruction.conditional",
  branch: "keyword.control.instruction.branch",
  jump: "keyword.control.instruction.jump",
  system: "keyword.control.instruction.system",
};

const SPECIAL_REGS =
  "rA rB rC rD rE rF rG rH rI rJ rK rL rM rN rO rP rQ rR rS rT rU rV rW rX rY rZ rBB rTT rWW rXX rYY rZZ";
const PREDEFINED = {
  trap: "Halt Fopen Fclose Fread Fgets Fgetws Fwrite Fputs Fputws Fseek Ftell",
  filemode: "TextRead TextWrite BinaryRead BinaryWrite BinaryReadWrite",
  stream: "StdIn StdOut StdErr",
  rounding: "ROUND_CURRENT ROUND_OFF ROUND_UP ROUND_DOWN ROUND_NEAR",
  segment: "Data_Segment Pool_Segment Stack_Segment",
  exception: "D_BIT V_BIT W_BIT I_BIT O_BIT U_BIT Z_BIT X_BIT",
  handler: "D_Handler V_Handler W_Handler I_Handler O_Handler U_Handler Z_Handler X_Handler",
  misc: "Inf",
};

const alt = (words) => words.trim().split(/\s+/).sort((a, b) => b.length - a.length).join("|");
// A symbol in MMIXAL: letters, digits, '_' and ':' (prefix separator); must not start with a digit.
const SYM = "[A-Za-z_:][A-Za-z0-9_:]*";

const opcodePatterns = [
  { match: `(?<![^\\s;])(?:${alt(PSEUDO)})$`, name: "storage.type.pseudo-op.mmix" },
  ...Object.entries(OPCODES).map(([cat, words]) => ({
    match: `(?<![^\\s;])(?:${alt(words)})$`,
    name: `${SCOPE[cat]}.mmix`,
  })),
  { match: "(?<![^\\s;]).+$", name: "invalid.illegal.unknown-opcode.mmix" },
];

const grammar = {
  $schema: "https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json",
  name: "MMIX",
  scopeName: "source.mmix",
  fileTypes: ["mms", "mmix", "mmixal"],
  patterns: [
    { include: "#line-comment" },
    { include: "#label-comment" },
    { include: "#statement" },
    { include: "#label-only" },
    { match: "[ \\t]*(;)", captures: { 1: { name: "punctuation.terminator.statement.mmix" } } },
  ],
  repository: {
    "line-comment": {
      comment: "A line whose label field (or, if indented, opcode field) does not start with a letter or digit is a comment.",
      match: "^[ \\t]*([^A-Za-z0-9_:\\s].*)$",
      captures: { 1: { name: "comment.line.mmix" } },
    },
    "label-comment": {
      comment: "An opcode field that does not start with a letter/digit is empty: mmixal ignores the rest of the line.",
      match: "(?:^|(?<=;))([^\\s;]*)[ \\t]+([^A-Za-z0-9_:\\s;].*)$",
      captures: {
        1: { patterns: [{ include: "#label-definition" }] },
        2: { name: "comment.line.mmix" },
      },
    },
    "label-only": {
      match: `^(${SYM}|\\dH)[ \\t]*$`,
      captures: { 1: { patterns: [{ include: "#label-definition" }] } },
    },
    statement: {
      begin: "(?:^|(?<=;))([^\\s;]*)([ \\t]+)([^\\s;]+)",
      beginCaptures: {
        1: { patterns: [{ include: "#label-definition" }] },
        3: { patterns: opcodePatterns },
      },
      end: "(?=[ \\t]*;)|$",
      name: "meta.statement.mmix",
      patterns: [
        {
          name: "meta.operands.mmix",
          begin: "\\G[ \\t]+(?=[^\\s;])",
          end: "(?=[ \\t]*;)|$",
          patterns: [
            { include: "#trailing-comment" },
            { include: "#operand" },
          ],
        },
      ],
    },
    "label-definition": {
      patterns: [
        { match: "(?<![^\\s;])\\dH$", name: "entity.name.label.local.mmix" },
        { match: `(?<![^\\s;])${SYM}$`, name: "entity.name.function.label.mmix" },
        { match: "(?<![^\\s;]).+$", name: "invalid.illegal.label.mmix" },
      ],
    },
    "trailing-comment": {
      comment: "The operand field ends at the first blank outside a string; unless a ';' follows, the rest of the line is a comment.",
      match: "[ \\t]+([^\\s;].*)?$",
      captures: { 1: { name: "comment.line.trailing.mmix" } },
    },
    operand: {
      patterns: [
        { include: "#string" },
        { include: "#char" },
        { include: "#register" },
        { include: "#local-reference" },
        { include: "#number" },
        { include: "#special-register" },
        { include: "#predefined" },
        { include: "#symbol" },
        { match: "@", name: "variable.language.location-counter.mmix" },
        { match: "<<|>>|//|[-+*/%&|^~]", name: "keyword.operator.arithmetic.mmix" },
        { match: ",", name: "punctuation.separator.operand.mmix" },
        { match: "[()]", name: "punctuation.section.parens.mmix" },
        { match: "[^\\s;]", name: "invalid.illegal.character.mmix" },
      ],
    },
    string: {
      name: "string.quoted.double.mmix",
      begin: '"',
      end: '"|$',
      beginCaptures: { 0: { name: "punctuation.definition.string.begin.mmix" } },
      endCaptures: { 0: { name: "punctuation.definition.string.end.mmix" } },
    },
    char: {
      match: "(')(.)(')",
      name: "string.quoted.single.char.mmix",
      captures: {
        1: { name: "punctuation.definition.string.begin.mmix" },
        2: { name: "constant.character.mmix" },
        3: { name: "punctuation.definition.string.end.mmix" },
      },
    },
    register: {
      patterns: [
        {
          match: "(\\$)(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)(?![A-Za-z0-9_:])",
          name: "variable.language.register.mmix",
          captures: { 1: { name: "punctuation.definition.register.mmix" } },
        },
        { match: "\\$\\d+(?![A-Za-z_:])", name: "invalid.illegal.register.mmix" },
        { match: "\\$", name: "keyword.operator.register.mmix" },
      ],
    },
    number: {
      comment: "#FF is a hexadecimal constant in MMIXAL — never a color.",
      patterns: [
        {
          match: "(#)[0-9A-Fa-f]+(?![A-Za-z0-9_:])",
          name: "constant.numeric.hex.mmix",
          captures: { 1: { name: "punctuation.definition.numeric.hex.mmix" } },
        },
        { match: "#[0-9A-Za-z_]*", name: "invalid.illegal.numeric.hex.mmix" },
        { match: "\\d+(?![A-Za-z0-9_:])", name: "constant.numeric.decimal.mmix" },
        { match: "\\d+[A-Za-z0-9_:]+", name: "invalid.illegal.numeric.mmix" },
      ],
    },
    "local-reference": {
      match: "\\d[BF](?![A-Za-z0-9_:])",
      name: "variable.other.label.local.mmix",
    },
    "special-register": {
      match: `(?<![A-Za-z0-9_:])(?:${alt(SPECIAL_REGS)})(?![A-Za-z0-9_:])`,
      name: "variable.language.special-register.mmix",
    },
    predefined: {
      match: `(?<![A-Za-z0-9_:])(?:${alt(Object.values(PREDEFINED).join(" "))})(?![A-Za-z0-9_:])`,
      name: "constant.language.predefined.mmix",
    },
    symbol: {
      match: SYM,
      name: "variable.other.symbol.mmix",
    },
  },
};

writeFileSync(join(root, "syntaxes/mmix.tmLanguage.json"), JSON.stringify(grammar, null, 2) + "\n");
console.log("wrote syntaxes/mmix.tmLanguage.json");
