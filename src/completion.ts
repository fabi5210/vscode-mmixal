import * as vscode from "vscode";
import { ParsedDocument, isLocalLabel } from "./parser";
import { TARGET_OPCODES, aliases, instructions, predefinedSymbols, pseudoOps, specialRegisters } from "./data";
import { availableLocalRefs, cursorContext, operandSpec } from "./context";

export interface CompletionDeps {
  parsed(doc: vscode.TextDocument): ParsedDocument;
  opcodeDoc(name: string): vscode.MarkdownString | undefined;
  templates(): Promise<{ title: string; description: string; body: string }[]>;
  operandColumn(): number;
}

const esc = (s: string) => s.replace(/[$}\\]/g, (c) => "\\" + c);
const TRAP_CODES = [...predefinedSymbols.values()].filter((s) => s.group === "trap").map((s) => s.name);

/** Snippet text for the operand field of an opcode, with one tab stop per operand. */
export function operandSnippet(opcode: string): string | undefined {
  if (opcode === "TRAP") return `0,\${1|${TRAP_CODES.join(",")}|},\${2|StdOut,StdIn,StdErr,0|}`;
  const spec = operandSpec(opcode);
  if (!spec) return undefined;
  return spec.parts
    .map((p, i) => {
      if (p === "RA") return `\${${i + 1}:label}`;
      return `\${${i + 1}:${esc(p)}}`;
    })
    .join(",");
}

export function createCompletionProvider(deps: CompletionDeps): vscode.CompletionItemProvider {
  return {
    async provideCompletionItems(doc, pos) {
      const lineText = doc.lineAt(pos.line).text;
      const items: vscode.CompletionItem[] = [];

      // Empty document: offer whole-program templates.
      if (doc.getText().trim() === "") {
        for (const t of await deps.templates()) {
          const it = new vscode.CompletionItem(`template: ${t.title}`, vscode.CompletionItemKind.File);
          it.detail = t.description;
          it.insertText = t.body;
          it.documentation = new vscode.MarkdownString().appendCodeblock(t.body.split("\n").slice(0, 12).join("\n"), "mmix");
          it.sortText = "0" + t.title;
          it.filterText = `template ${t.title}`;
          items.push(it);
        }
        return items;
      }

      const ctx = cursorContext(lineText, pos.line, pos.character);
      const wordRange = doc.getWordRangeAtPosition(pos, /[$#]?[A-Za-z0-9_:]+|\$/);
      const add = (
        label: string,
        kind: vscode.CompletionItemKind,
        detail: string,
        sort: string,
        documentation?: string | vscode.MarkdownString,
      ) => {
        const it = new vscode.CompletionItem(label, kind);
        it.detail = detail;
        it.documentation = documentation;
        it.sortText = sort + label;
        if (wordRange) it.range = wordRange;
        items.push(it);
        return it;
      };

      if (ctx.field === "opcode") {
        const restOfLine = lineText.slice(wordRange ? wordRange.end.character : pos.character).trim();
        const wantSnippet = restOfLine === "";
        const startCol = wordRange ? wordRange.start.character : pos.character;
        const useSpaces = vscode.workspace.getConfiguration("editor", doc).get<boolean>("insertSpaces", false);
        const entries: [string, string, string, vscode.CompletionItemKind, string][] = [
          ...[...pseudoOps.values()].map((e) => [e.name, e.operands, e.summary, vscode.CompletionItemKind.Struct, "1"] as [string, string, string, vscode.CompletionItemKind, string]),
          ...[...instructions.values(), ...aliases.values()].map((e) => [e.name, e.operands, e.summary, vscode.CompletionItemKind.Keyword, "2"] as [string, string, string, vscode.CompletionItemKind, string]),
        ];
        for (const [name, operands, summary, kind, sort] of entries) {
          const it = add(name, kind, `${operands} — ${summary}`, sort, deps.opcodeDoc(name));
          const ops = operandSnippet(name);
          if (wantSnippet && ops) {
            const pad = useSpaces ? " ".repeat(Math.max(1, deps.operandColumn() - startCol - name.length)) : "\t";
            it.insertText = new vscode.SnippetString(name + pad + ops);
            it.command = { command: "editor.action.triggerParameterHints", title: "" };
          }
        }
        return items;
      }

      if (ctx.field !== "operand") return;
      const p = deps.parsed(doc);
      const spec = operandSpec(ctx.opcode);
      const part = spec?.parts[ctx.index]?.trim() ?? "";
      const op = ctx.opcode;

      // What kind of operand is expected here?
      const wantsTarget = part === "RA" || (TARGET_OPCODES.has(op) && part.includes("RA")) || (["GO", "PUSHGO"].includes(op) && ctx.index > 0);
      const wantsSpecial = (op === "GET" && ctx.index === 1) || (op === "PUT" && ctx.index === 0);
      const wantsTrap = op === "TRAP" && ctx.index === 1;
      const wantsStream = op === "TRAP" && ctx.index === 2;
      const wantsRound = part === "ROUND";
      const wantsRegister = part.startsWith("$");

      const typedDollar = wordRange ? doc.getText(wordRange).startsWith("$") : false;

      // registers actually used in this file, plus GREG names
      if (wantsRegister || typedDollar) {
        const used = new Set<string>();
        for (const st of p.statements) for (const t of st.operands) if (t.kind === "register" && Number(t.text.slice(1)) < 256) used.add(t.text);
        used.add("$255");
        const sorted = [...used].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
        for (const r of sorted) add(r, vscode.CompletionItemKind.Variable, r === "$255" ? "TRAP argument / result register" : "register used in this file", "0" + r.slice(1).padStart(3, "0"));
        for (const st of p.statements)
          if (st.opcode?.text === "GREG" && st.label && !isLocalLabel(st.label.text))
            add(st.label.text, vscode.CompletionItemKind.Variable, `global register (GREG ${lineOperands(doc, st.line)})`, "1");
        if (typedDollar) return items;
      }

      for (const [name, defs] of p.definitions) {
        const st = p.statements.find((s) => s.label === defs[0]);
        const defOp = st?.opcode?.text ?? "";
        const isCode = !["IS", "GREG", "BYTE", "WYDE", "TETRA", "OCTA", "LOC", "PREFIX"].includes(defOp);
        const sort = wantsTarget ? (isCode ? "0" : "4") : "2";
        add(name, isCode ? vscode.CompletionItemKind.Function : vscode.CompletionItemKind.Constant, `${defOp} ${lineOperands(doc, defs[0].line)} — line ${defs[0].line + 1}`, sort);
      }
      if (wantsTarget)
        for (const r of availableLocalRefs(p, pos.line))
          add(r, vscode.CompletionItemKind.Reference, `local label ${r[0]}H ${r[1] === "B" ? "backward" : "forward"}`, "0");

      for (const r of specialRegisters.values())
        add(r.name, vscode.CompletionItemKind.Variable, `${r.summary} (special ${r.number})`, wantsSpecial ? "0" : "6", r.description);

      for (const s of predefinedSymbols.values()) {
        let sort = "7";
        if (wantsTrap && s.group === "trap") sort = "0";
        if (wantsStream && s.group === "stream") sort = "0";
        if (wantsRound && s.group === "rounding") sort = "0";
        add(s.name, vscode.CompletionItemKind.Constant, `= ${s.value}`, sort, s.summary);
      }
      // preselect the best match
      const best = items.reduce<vscode.CompletionItem | undefined>((a, b) => (!a || (b.sortText ?? "") < (a.sortText ?? "") ? b : a), undefined);
      if (best) best.preselect = true;
      return items;
    },
  };
}

function lineOperands(doc: vscode.TextDocument, line: number): string {
  const m = /^\S*\s+\S+\s+(\S+)/.exec(doc.lineAt(line).text);
  return m ? m[1] : "";
}

export const signatureHelpProvider: vscode.SignatureHelpProvider = {
  provideSignatureHelp(doc, pos) {
    const ctx = cursorContext(doc.lineAt(pos.line).text, pos.line, pos.character);
    if (ctx.field !== "operand") return;
    const spec = operandSpec(ctx.opcode);
    if (!spec) return;
    const sig = new vscode.SignatureInformation(spec.label, spec.summary);
    let offset = ctx.opcode.length + 1;
    sig.parameters = spec.parts.map((part) => {
      const pi = new vscode.ParameterInformation([offset, offset + part.length], describePart(part));
      offset += part.length + 1;
      return pi;
    });
    const help = new vscode.SignatureHelp();
    help.signatures = [sig];
    help.activeSignature = 0;
    help.activeParameter = Math.min(ctx.index, spec.parts.length - 1);
    return help;
  },
};

function describePart(part: string): string {
  const alts = part.split("|").map((a) => {
    if (a === "RA") return "relative address (label, nB/nF)";
    if (a === "ROUND") return "optional rounding mode (ROUND_OFF, ROUND_UP, ROUND_DOWN, ROUND_NEAR)";
    if (/^\$[XYZ]$/.test(a)) return `register ${a}`;
    if (/^[XYZ]+$/.test(a)) return `${a.length * 8}-bit constant ${a}`;
    return a;
  });
  return alts.join(" or ");
}
