// Pure diagnostics computation (no vscode import) so it can be unit-tested.
import { ParsedDocument, Span, isLocalLabel, resolveLocal } from "./parser";
import { isKnownOpcode, predefinedSymbols, specialRegisters } from "./data";

export interface Problem {
  span: Span;
  message: string;
  severity: "error" | "warning";
}

export function computeProblems(doc: ParsedDocument): Problem[] {
  const problems: Problem[] = [];
  const err = (span: Span, message: string) => problems.push({ span, message, severity: "error" });
  const warn = (span: Span, message: string) => problems.push({ span, message, severity: "warning" });

  for (const st of doc.statements) {
    if (st.label && !isLocalLabel(st.label.text) && !/^[A-Za-z_:][A-Za-z0-9_:]*$/.test(st.label.text))
      err(st.label, `Invalid label "${st.label.text}". Labels start with a letter, '_' or ':'; local labels are 0H–9H.`);
    if (st.opcode && !isKnownOpcode(st.opcode.text)) {
      const upper = st.opcode.text.toUpperCase();
      err(
        st.opcode,
        isKnownOpcode(upper)
          ? `Unknown opcode "${st.opcode.text}" — MMIXAL opcodes are case-sensitive; did you mean "${upper}"?`
          : `Unknown opcode "${st.opcode.text}".`,
      );
    }
    if (!st.opcode && st.label) warn(st.label, "Label without an opcode — mmixal ignores it.");

    for (const t of st.operands) {
      switch (t.kind) {
        case "register":
          if (Number(t.text.slice(1)) > 255) err(t, `Register ${t.text} does not exist — MMIX has $0 … $255.`);
          break;
        case "invalid":
          err(t, t.text.startsWith("#") ? `Invalid hexadecimal constant "${t.text}".` : `Unexpected "${t.text}".`);
          break;
        case "localRef":
          if (!resolveLocal(doc, t))
            err(t, `No matching ${t.text[0]}H label ${t.text[1] === "B" ? "before" : "after"} this line.`);
          break;
        case "symbol":
          if (
            !doc.usesPrefix &&
            !doc.definitions.has(t.text) &&
            !predefinedSymbols.has(t.text) &&
            !specialRegisters.has(t.text)
          )
            err(t, `Undefined symbol "${t.text}".`);
          break;
      }
    }
  }

  for (const [name, defs] of doc.definitions) {
    if (defs.length > 1) for (const d of defs.slice(1)) err(d, `Duplicate label "${name}" (first defined on line ${defs[0].line + 1}).`);
  }
  return problems;
}
