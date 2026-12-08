// Column formatter for MMIXAL. Splits each line exactly the way mmixal.w does
// (label | opcode | operand field | comment, ';' after the operand field starts
// a new instruction) and re-emits it with aligned columns. The operand field is
// copied verbatim, so strings and expressions are never altered.
import { isKnownOpcode } from "./data";

export interface FormatOptions {
  useTabs: boolean;
  tabSize: number;
  opcodeColumn: number;
  operandColumn: number;
  commentColumn: number;
  alignComments: boolean;
  uppercaseOpcodes: boolean;
}

export const DEFAULT_FORMAT_OPTIONS: FormatOptions = {
  useTabs: true,
  tabSize: 8,
  opcodeColumn: 8,
  operandColumn: 16,
  commentColumn: 40,
  alignComments: true,
  uppercaseOpcodes: true,
};

interface RawStatement {
  label: string;
  opcode: string;
  operands: string;
}
export interface SplitLine {
  statements: RawStatement[];
  comment: string;
}

const isBlank = (c: string | undefined) => c === " " || c === "\t";
const OPCODE_START = /[A-Za-z0-9_:\u0080-￿]/;

/** Split a source line; returns undefined for blank and full-line comment lines. */
export function splitLine(line: string): SplitLine | undefined {
  if (line.trim() === "") return undefined;
  if (!isBlank(line[0]) && !OPCODE_START.test(line[0])) return undefined; // comment line
  const statements: RawStatement[] = [];
  let comment = "";
  let p = 0;
  for (;;) {
    let q = p;
    while (q < line.length && !isBlank(line[q]) && line[q] !== ";") q++;
    const label = line.slice(p, q);
    p = q;
    while (isBlank(line[p])) p++;
    if (p >= line.length || !OPCODE_START.test(line[p])) {
      // no opcode: the rest of the line is ignored by mmixal
      if (!label && statements.length === 0) return undefined; // indented comment line
      comment = line.slice(p).trimEnd();
      if (label) statements.push({ label, opcode: "", operands: "" });
      break;
    }
    q = p;
    while (q < line.length && !isBlank(line[q]) && line[q] !== ";") q++;
    const opcode = line.slice(p, q);
    p = q;
    while (isBlank(line[p])) p++;
    const opStart = p;
    while (p < line.length && line[p] !== ";") {
      if (line[p] === "'") p = Math.min(p + 2, line.length - 1);
      else if (line[p] === '"') {
        const close = line.indexOf('"', p + 1);
        p = close < 0 ? line.length - 1 : close;
      }
      p++;
      if (isBlank(line[p])) break;
    }
    const operands = line.slice(opStart, p);
    statements.push({ label, opcode, operands });
    while (isBlank(line[p])) p++;
    if (line[p] === ";") {
      p++;
      continue;
    }
    comment = line.slice(p).trimEnd();
    break;
  }
  return { statements, comment };
}

function visualWidth(s: string, tabSize: number): number {
  let w = 0;
  for (const c of s) w = c === "\t" ? (Math.floor(w / tabSize) + 1) * tabSize : w + 1;
  return w;
}

/** Pad `s` to column `col` (at least one blank). */
function padTo(s: string, col: number, o: FormatOptions): string {
  const w = visualWidth(s, o.tabSize);
  if (o.useTabs) {
    let out = s + "\t";
    let cur = (Math.floor(w / o.tabSize) + 1) * o.tabSize;
    while (cur < col) {
      out += "\t";
      cur += o.tabSize;
    }
    return out;
  }
  return s + " ".repeat(Math.max(1, col - w));
}

function fixOpcode(op: string, o: FormatOptions): string {
  if (o.uppercaseOpcodes && op && !isKnownOpcode(op) && isKnownOpcode(op.toUpperCase())) return op.toUpperCase();
  return op;
}

export function formatLine(line: string, o: FormatOptions = DEFAULT_FORMAT_OPTIONS): string {
  const split = splitLine(line);
  if (!split) return line.trimEnd();
  const [first, ...rest] = split.statements;
  let out = first.label;
  if (first.opcode) {
    out = padTo(out, o.opcodeColumn, o) + fixOpcode(first.opcode, o);
    if (first.operands) out = padTo(out, o.operandColumn, o) + first.operands;
  }
  for (const st of rest) {
    // the label field of a continuation starts right after ';'
    out += ";" + (st.label ? st.label : "") + " " + fixOpcode(st.opcode, o);
    if (st.operands) out += " " + st.operands;
  }
  if (split.comment) {
    out = o.alignComments ? padTo(out, o.commentColumn, o) + split.comment : out + " " + split.comment;
  }
  return out.trimEnd();
}

export function formatText(text: string, o: FormatOptions = DEFAULT_FORMAT_OPTIONS): string {
  return text
    .split(/\r?\n/)
    .map((l) => formatLine(l, o))
    .join("\n");
}
