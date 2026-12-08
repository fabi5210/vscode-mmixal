// A small, dependency-free MMIXAL parser. It mirrors the TextMate grammar's
// view of a line (LABEL ws OPCODE ws OPERANDS ws comment, ';' separates
// statements) and is used by all language features.

export type TokenKind =
  | "register"
  | "special"
  | "hex"
  | "decimal"
  | "localRef"
  | "symbol"
  | "string"
  | "char"
  | "at"
  | "operator"
  | "comma"
  | "paren"
  | "invalid";

export interface Span {
  text: string;
  line: number;
  start: number;
  end: number;
}

export interface Token extends Span {
  kind: TokenKind;
}

export interface Statement {
  line: number;
  label?: Span;
  opcode?: Span;
  operands: Token[];
  /** Column where the operand field starts (after opcode + blanks), if any. */
  operandStart?: number;
}

export interface ParsedDocument {
  statements: Statement[];
  /** statements indexed by line */
  byLine: Statement[][];
  /** Symbol name -> definitions (labels in the label field, excluding local nH labels). */
  definitions: Map<string, Span[]>;
  usesPrefix: boolean;
}

export const SPECIAL_REGISTERS = new Set(
  "rA rB rC rD rE rF rG rH rI rJ rK rL rM rN rO rP rQ rR rS rT rU rV rW rX rY rZ rBB rTT rWW rXX rYY rZZ".split(" "),
);

const SYM_START = /[A-Za-z_:]/;
const SYM_CHAR = /[A-Za-z0-9_:]/;
const IS_COMMENT_LINE = /^[ \t]*[^A-Za-z0-9_:\s]/;

export function isLocalLabel(text: string): boolean {
  return /^\dH$/.test(text);
}

function tokenizeOperands(line: string, lineNo: number, pos: number): { tokens: Token[]; end: number; semicolon: boolean } {
  const tokens: Token[] = [];
  const push = (kind: TokenKind, start: number, end: number) =>
    tokens.push({ kind, text: line.slice(start, end), line: lineNo, start, end });
  while (pos < line.length) {
    const c = line[pos];
    if (c === " " || c === "\t") {
      // Blanks end the operand field; a following ';' (after blanks) starts a new statement.
      let q = pos;
      while (line[q] === " " || line[q] === "\t") q++;
      return line[q] === ";" ? { tokens, end: q, semicolon: true } : { tokens, end: pos, semicolon: false };
    }
    if (c === ";") return { tokens, end: pos, semicolon: true };
    const start = pos;
    if (c === '"') {
      const close = line.indexOf('"', pos + 1);
      pos = close < 0 ? line.length : close + 1;
      push("string", start, pos);
    } else if (c === "'" && line[pos + 2] === "'") {
      pos += 3;
      push("char", start, pos);
    } else if (c === "$") {
      pos++;
      while (pos < line.length && /\d/.test(line[pos])) pos++;
      push(pos > start + 1 ? "register" : "operator", start, pos);
    } else if (c === "#") {
      pos++;
      while (pos < line.length && SYM_CHAR.test(line[pos])) pos++;
      push(/^#[0-9A-Fa-f]+$/.test(line.slice(start, pos)) ? "hex" : "invalid", start, pos);
    } else if (/\d/.test(c)) {
      while (pos < line.length && SYM_CHAR.test(line[pos])) pos++;
      const t = line.slice(start, pos);
      push(/^\d+$/.test(t) ? "decimal" : /^\d[BF]$/.test(t) ? "localRef" : "invalid", start, pos);
    } else if (SYM_START.test(c)) {
      while (pos < line.length && SYM_CHAR.test(line[pos])) pos++;
      push(SPECIAL_REGISTERS.has(line.slice(start, pos)) ? "special" : "symbol", start, pos);
    } else if (c === "@") {
      push("at", start, ++pos);
    } else if (c === ",") {
      push("comma", start, ++pos);
    } else if (c === "(" || c === ")") {
      push("paren", start, ++pos);
    } else if (line.startsWith("<<", pos) || line.startsWith(">>", pos) || line.startsWith("//", pos)) {
      pos += 2;
      push("operator", start, pos);
    } else if ("+-*/%&|^~".includes(c)) {
      push("operator", start, ++pos);
    } else {
      push("invalid", start, ++pos);
    }
  }
  return { tokens, end: pos, semicolon: false };
}

export function parseLine(line: string, lineNo: number): Statement[] {
  if (IS_COMMENT_LINE.test(line) || line.trim() === "") return [];
  const out: Statement[] = [];
  let pos = 0;
  for (;;) {
    const st: Statement = { line: lineNo, operands: [] };
    const labelMatch = /^[^\s;]*/.exec(line.slice(pos))!;
    if (labelMatch[0]) st.label = { text: labelMatch[0], line: lineNo, start: pos, end: pos + labelMatch[0].length };
    pos += labelMatch[0].length;
    const ws = /^[ \t]+/.exec(line.slice(pos));
    if (ws) {
      pos += ws[0].length;
      // An opcode field that does not start with a letter/digit is empty: the rest is a comment.
      const op = /^[A-Za-z0-9_:][^\s;]*/.exec(line.slice(pos));
      if (op) {
        st.opcode = { text: op[0], line: lineNo, start: pos, end: pos + op[0].length };
        pos += op[0].length;
        const ws2 = /^[ \t]+(?=[^\s;])/.exec(line.slice(pos));
        if (ws2) {
          pos += ws2[0].length;
          st.operandStart = pos;
          const r = tokenizeOperands(line, lineNo, pos);
          st.operands = r.tokens;
          pos = r.end;
          if (r.semicolon) {
            if (st.label || st.opcode) out.push(st);
            pos++;
            continue;
          }
        } else if (line[pos] === ";") {
          out.push(st);
          pos++;
          continue;
        }
      }
    }
    if (st.label || st.opcode) out.push(st);
    return out;
  }
}

export function parseDocument(text: string): ParsedDocument {
  const lines = text.split(/\r?\n/);
  const statements: Statement[] = [];
  const byLine: Statement[][] = [];
  const definitions = new Map<string, Span[]>();
  let usesPrefix = false;
  lines.forEach((l, i) => {
    const sts = parseLine(l, i);
    byLine[i] = sts;
    for (const st of sts) {
      statements.push(st);
      if (st.opcode?.text === "PREFIX") usesPrefix = true;
      if (st.label && !isLocalLabel(st.label.text)) {
        const list = definitions.get(st.label.text) ?? [];
        list.push(st.label);
        definitions.set(st.label.text, list);
      }
    }
  });
  return { statements, byLine, definitions, usesPrefix };
}

/** The label span or operand token at the given position, if any. */
export function itemAt(doc: ParsedDocument, line: number, col: number): { kind: "label" | "opcode" | TokenKind; span: Span; statement: Statement } | undefined {
  for (const st of doc.byLine[line] ?? []) {
    if (st.label && col >= st.label.start && col <= st.label.end) return { kind: "label", span: st.label, statement: st };
    if (st.opcode && col >= st.opcode.start && col <= st.opcode.end) return { kind: "opcode", span: st.opcode, statement: st };
    for (const t of st.operands) if (col >= t.start && col <= t.end) return { kind: t.kind, span: t, statement: st };
  }
  return undefined;
}

/** Resolve a local reference like 2B / 2F to the line of the matching 2H label. */
export function resolveLocal(doc: ParsedDocument, ref: Span): Span | undefined {
  const digit = ref.text[0];
  const backward = ref.text[1] === "B";
  const isTarget = (st: Statement) => st.label && isLocalLabel(st.label.text) && st.label.text[0] === digit;
  if (backward) {
    for (let i = doc.statements.length - 1; i >= 0; i--) {
      const st = doc.statements[i];
      if (st.line < ref.line && isTarget(st)) return st.label;
    }
  } else {
    for (const st of doc.statements) if (st.line > ref.line && isTarget(st)) return st.label;
  }
  return undefined;
}

/** All symbol usages (operands) with the given name. */
export function referencesOf(doc: ParsedDocument, name: string): Span[] {
  const out: Span[] = [];
  for (const st of doc.statements) for (const t of st.operands) if (t.kind === "symbol" && t.text === name) out.push(t);
  return out;
}

/** Parse an MMIXAL numeric constant (#hex or decimal) to a BigInt. */
export function numericValue(text: string): bigint | undefined {
  try {
    if (/^#[0-9A-Fa-f]+$/.test(text)) return BigInt("0x" + text.slice(1));
    if (/^\d+$/.test(text)) return BigInt(text);
  } catch {
    /* fall through */
  }
  return undefined;
}
