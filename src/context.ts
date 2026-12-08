// Cursor context: which MMIXAL field the cursor is in and, inside the operand
// field, which operand. Pure logic, shared by completion and signature help.
import { ParsedDocument, Statement, isLocalLabel, parseLine } from "./parser";
import { aliases, instructions, pseudoOps } from "./data";

export type CursorContext =
  | { field: "label" }
  | { field: "opcode"; statement?: Statement }
  | { field: "operand"; statement: Statement; opcode: string; index: number; operandStart: number }
  | { field: "comment" }
  | { field: "none" };

const IS_COMMENT_LINE = /^[ \t]*[^A-Za-z0-9_:\s]/;

/** Index of the operand under the cursor: number of top-level commas before it. */
function operandIndex(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const close = text.indexOf('"', i + 1);
      if (close < 0) break;
      i = close;
    } else if (c === "'" && text[i + 2] === "'") i += 2;
    else if (c === ",") n++;
  }
  return n;
}

export function cursorContext(line: string, lineNo: number, col: number): CursorContext {
  if (IS_COMMENT_LINE.test(line)) return { field: "none" };
  const sts = parseLine(line, lineNo);
  if (sts.length === 0) return col === 0 && line.slice(0, col).trim() === "" && !/^[ \t]/.test(line) ? { field: "label" } : { field: "opcode" };
  // statement containing the cursor = last statement starting at or before col
  let st = sts[0];
  for (const s of sts) {
    const start = s.label?.start ?? s.opcode?.start ?? 0;
    if (start <= col) st = s;
  }
  if (st.label && col <= st.label.end && (!st.opcode || col < st.opcode.start)) return { field: "label" };
  if (!st.opcode) return line.slice(st.label?.end ?? 0, col).includes("%") ? { field: "comment" } : { field: "opcode", statement: st };
  if (col <= st.opcode.end) return { field: "opcode", statement: st };
  if (st.operandStart === undefined) {
    // only blanks after the opcode so far
    return { field: "operand", statement: st, opcode: st.opcode.text, index: 0, operandStart: col };
  }
  const last = st.operands[st.operands.length - 1];
  const fieldEnd = last ? last.end : st.operandStart;
  if (col > fieldEnd) return { field: "comment" };
  return {
    field: "operand",
    statement: st,
    opcode: st.opcode.text,
    index: operandIndex(line.slice(st.operandStart, col)),
    operandStart: st.operandStart,
  };
}

/** The operand specification of an opcode, split into parts ("$X,$Y,$Z|Z" → ["$X","$Y","$Z|Z"]). */
export function operandSpec(opcode: string): { label: string; parts: string[]; summary: string } | undefined {
  const e = instructions.get(opcode) ?? aliases.get(opcode) ?? pseudoOps.get(opcode);
  if (!e) return undefined;
  const parts = e.operands === "expression" ? ["expression"] : e.operands.split(",");
  return { label: `${e.name} ${e.operands}`, parts, summary: e.summary };
}

/** Local label references (nB / nF) that resolve from the given line. */
export function availableLocalRefs(doc: ParsedDocument, line: number): string[] {
  const before = new Set<string>();
  const after = new Set<string>();
  for (const st of doc.statements) {
    if (!st.label || !isLocalLabel(st.label.text)) continue;
    const d = st.label.text[0];
    if (st.line < line) before.add(d);
    if (st.line > line) after.add(d);
  }
  return [...[...before].sort().map((d) => d + "B"), ...[...after].sort().map((d) => d + "F")];
}
