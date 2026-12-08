import * as vscode from "vscode";
import {
  ParsedDocument,
  Span,
  isLocalLabel,
  itemAt,
  numericValue,
  parseDocument,
  referencesOf,
  resolveLocal,
} from "./parser";
import { aliases, instructions, predefinedSymbols, pseudoOps, specialRegisters } from "./data";
import { computeProblems } from "./diagnostics";

const LANG = "mmix";
const selector: vscode.DocumentSelector = { language: LANG };

// ---- parse cache ---------------------------------------------------------
const cache = new WeakMap<vscode.TextDocument, { version: number; parsed: ParsedDocument }>();
function parsed(doc: vscode.TextDocument): ParsedDocument {
  const hit = cache.get(doc);
  if (hit && hit.version === doc.version) return hit.parsed;
  const p = parseDocument(doc.getText());
  cache.set(doc, { version: doc.version, parsed: p });
  return p;
}

const range = (s: Span) => new vscode.Range(s.line, s.start, s.line, s.end);
const loc = (doc: vscode.TextDocument, s: Span) => new vscode.Location(doc.uri, range(s));

// ---- documentation rendering ---------------------------------------------
function opcodeDoc(name: string): vscode.MarkdownString | undefined {
  const md = new vscode.MarkdownString();
  const ins = instructions.get(name);
  if (ins) {
    md.appendCodeblock(`${ins.name} ${ins.operands}`, LANG);
    md.appendMarkdown(`**${ins.summary}** · opcode \`${ins.opcodes.map((o) => "#" + o.slice(2)).join(" / ")}\``);
    md.appendMarkdown(` · ${ins.category} · time ${ins.timing}\n\n`);
    md.appendMarkdown(`\`${ins.effect}\`\n\n${ins.description}`);
    return md;
  }
  const al = aliases.get(name);
  if (al) {
    md.appendCodeblock(`${al.name} ${al.operands}`, LANG);
    md.appendMarkdown(`**${al.summary}** · MMIXAL alias\n\n\`${al.expandsTo}\`\n\n${al.description}`);
    return md;
  }
  const ps = pseudoOps.get(name);
  if (ps) {
    md.appendCodeblock(`${ps.name} ${ps.operands}`, LANG);
    md.appendMarkdown(`**${ps.summary}** · assembler pseudo-op\n\n${ps.description}`);
    return md;
  }
  return undefined;
}

function specialDoc(name: string) {
  const r = specialRegisters.get(name);
  if (!r) return undefined;
  return new vscode.MarkdownString(`**${r.name}** — ${r.summary} (special register ${r.number})\n\n${r.description}`);
}

function predefinedDoc(name: string) {
  const p = predefinedSymbols.get(name);
  if (!p) return undefined;
  return new vscode.MarkdownString(`**${p.name}** = \`${p.value}\` · predefined (${p.group})\n\n${p.summary}`);
}

function numberDoc(text: string) {
  const v = numericValue(text);
  if (v === undefined) return undefined;
  const hex = "#" + v.toString(16).toUpperCase();
  const lines = [`\`${text}\` = **${v.toString(10)}** = \`${hex}\``];
  if (v < 1n << 64n) {
    if (v >= 1n << 63n) lines.push(`signed octa: ${(v - (1n << 64n)).toString(10)}`);
    lines.push(`binary: \`${v.toString(2).replace(/\B(?=(\d{8})+(?!\d))/g, "_")}\``);
  }
  if (v >= 32n && v < 127n) lines.push(`ASCII: \`'${String.fromCharCode(Number(v))}'\``);
  return new vscode.MarkdownString(lines.join("\n\n"));
}

function lineText(doc: vscode.TextDocument, line: number) {
  return doc.lineAt(line).text.trim();
}

// ---- providers -------------------------------------------------------------
const hoverProvider: vscode.HoverProvider = {
  provideHover(doc, pos) {
    const p = parsed(doc);
    const it = itemAt(p, pos.line, pos.character);
    if (!it) return;
    const r = range(it.span);
    const t = it.span.text;
    let md: vscode.MarkdownString | undefined;
    switch (it.kind) {
      case "opcode":
        md = opcodeDoc(t);
        break;
      case "special":
        md = specialDoc(t);
        break;
      case "register": {
        const n = Number(t.slice(1));
        md = new vscode.MarkdownString(
          n > 255 ? `**${t}** — invalid: MMIX has registers $0 … $255` : `**${t}** — general-purpose register ${n}` +
            (n === 255 ? "\n\nUsed by TRAP for system-call arguments and results." : ""),
        );
        break;
      }
      case "hex":
      case "decimal":
        md = numberDoc(t);
        break;
      case "char":
        md = new vscode.MarkdownString(`\`${t}\` = ${t.charCodeAt(1)} = \`#${t.charCodeAt(1).toString(16).toUpperCase()}\``);
        break;
      case "localRef": {
        const target = resolveLocal(p, it.span);
        md = new vscode.MarkdownString(
          target ? `Local label **${target.text}** on line ${target.line + 1}\n\n` : `No matching ${t[0]}H label`,
        );
        if (target) md.appendCodeblock(lineText(doc, target.line), LANG);
        break;
      }
      case "symbol": {
        md = predefinedDoc(t);
        const def = p.definitions.get(t)?.[0];
        if (!md && def) {
          md = new vscode.MarkdownString(`Label **${t}** — line ${def.line + 1}\n\n`);
          md.appendCodeblock(lineText(doc, def.line), LANG);
        }
        break;
      }
      case "label":
        if (!isLocalLabel(t)) {
          const refs = referencesOf(p, t).length;
          md = new vscode.MarkdownString(`Label **${t}** — ${refs} reference${refs === 1 ? "" : "s"}`);
        }
        break;
      case "at":
        md = new vscode.MarkdownString("**@** — the current location counter");
        break;
    }
    return md ? new vscode.Hover(md, r) : undefined;
  },
};

function definitionTarget(doc: vscode.TextDocument, pos: vscode.Position): Span | undefined {
  const p = parsed(doc);
  const it = itemAt(p, pos.line, pos.character);
  if (!it) return;
  if (it.kind === "localRef") return resolveLocal(p, it.span);
  if (it.kind === "symbol" || (it.kind === "label" && !isLocalLabel(it.span.text))) return p.definitions.get(it.span.text)?.[0];
  return;
}

const definitionProvider: vscode.DefinitionProvider = {
  provideDefinition(doc, pos) {
    const t = definitionTarget(doc, pos);
    return t ? loc(doc, t) : undefined;
  },
};

const referenceProvider: vscode.ReferenceProvider = {
  provideReferences(doc, pos, ctx) {
    const p = parsed(doc);
    const it = itemAt(p, pos.line, pos.character);
    if (!it || !(it.kind === "symbol" || it.kind === "label") || isLocalLabel(it.span.text)) return;
    const name = it.span.text;
    const out = referencesOf(p, name).map((s) => loc(doc, s));
    if (ctx.includeDeclaration) out.unshift(...(p.definitions.get(name) ?? []).map((s) => loc(doc, s)));
    return out;
  },
};

const highlightProvider: vscode.DocumentHighlightProvider = {
  provideDocumentHighlights(doc, pos) {
    const p = parsed(doc);
    const it = itemAt(p, pos.line, pos.character);
    if (!it) return;
    if (it.kind === "symbol" || (it.kind === "label" && !isLocalLabel(it.span.text))) {
      const name = it.span.text;
      return [
        ...(p.definitions.get(name) ?? []).map((s) => new vscode.DocumentHighlight(range(s), vscode.DocumentHighlightKind.Write)),
        ...referencesOf(p, name).map((s) => new vscode.DocumentHighlight(range(s), vscode.DocumentHighlightKind.Read)),
      ];
    }
    if (it.kind === "register" || it.kind === "special") {
      const out: vscode.DocumentHighlight[] = [];
      for (const st of p.statements)
        for (const t of st.operands) if (t.text === it.span.text) out.push(new vscode.DocumentHighlight(range(t)));
      return out;
    }
    return;
  },
};

const renameProvider: vscode.RenameProvider = {
  prepareRename(doc, pos) {
    const p = parsed(doc);
    const it = itemAt(p, pos.line, pos.character);
    if (it && (it.kind === "symbol" || it.kind === "label") && p.definitions.has(it.span.text)) return range(it.span);
    throw new Error("Only labels defined in this file can be renamed.");
  },
  provideRenameEdits(doc, pos, newName) {
    if (!/^[A-Za-z_:][A-Za-z0-9_:]*$/.test(newName)) throw new Error(`"${newName}" is not a valid MMIXAL symbol.`);
    const p = parsed(doc);
    const it = itemAt(p, pos.line, pos.character);
    if (!it) return;
    const edit = new vscode.WorkspaceEdit();
    for (const s of [...(p.definitions.get(it.span.text) ?? []), ...referencesOf(p, it.span.text)])
      edit.replace(doc.uri, range(s), newName);
    return edit;
  },
};

const symbolProvider: vscode.DocumentSymbolProvider = {
  provideDocumentSymbols(doc) {
    const p = parsed(doc);
    const out: vscode.DocumentSymbol[] = [];
    for (const st of p.statements) {
      if (!st.label || isLocalLabel(st.label.text)) continue;
      const op = st.opcode?.text ?? "";
      const kind =
        op === "IS" ? vscode.SymbolKind.Constant
        : op === "GREG" ? vscode.SymbolKind.Variable
        : ["BYTE", "WYDE", "TETRA", "OCTA"].includes(op) ? vscode.SymbolKind.Field
        : vscode.SymbolKind.Function;
      const full = doc.lineAt(st.line).range;
      out.push(new vscode.DocumentSymbol(st.label.text, doc.lineAt(st.line).text.slice(st.label.end).trim(), kind, full, range(st.label)));
    }
    return out;
  },
};

const completionProvider: vscode.CompletionItemProvider = {
  provideCompletionItems(doc, pos) {
    const line = doc.lineAt(pos.line).text.slice(0, pos.character);
    if (/^[ \t]*[^A-Za-z0-9_:\s]/.test(line)) return; // comment line
    // Field index: 0 label, 1 opcode, 2 operands, 3 comment.
    const m = /^(\S*)(?:([ \t]+)(\S*))?(?:([ \t]+)(\S*))?([ \t]+.*)?$/.exec(line);
    const field = !m ? 3 : m[6] !== undefined ? 3 : m[4] !== undefined ? 2 : m[2] !== undefined ? 1 : 0;
    const items: vscode.CompletionItem[] = [];
    const add = (label: string, kind: vscode.CompletionItemKind, detail: string, doc?: vscode.MarkdownString | string, sort = "1") => {
      const it = new vscode.CompletionItem(label, kind);
      it.detail = detail;
      it.documentation = doc;
      it.sortText = sort + label;
      items.push(it);
    };
    if (field === 1) {
      for (const i of instructions.values()) add(i.name, vscode.CompletionItemKind.Keyword, `${i.operands} — ${i.summary}`, opcodeDoc(i.name));
      for (const a of aliases.values()) add(a.name, vscode.CompletionItemKind.Keyword, `${a.operands} — ${a.summary}`, opcodeDoc(a.name));
      for (const s of pseudoOps.values()) add(s.name, vscode.CompletionItemKind.Struct, `${s.operands} — ${s.summary}`, opcodeDoc(s.name), "0");
    } else if (field === 2) {
      const p = parsed(doc);
      for (const [name, defs] of p.definitions) add(name, vscode.CompletionItemKind.Reference, `label, line ${defs[0].line + 1}`, undefined, "0");
      for (const r of specialRegisters.values()) add(r.name, vscode.CompletionItemKind.Variable, r.summary, r.description, "2");
      for (const s of predefinedSymbols.values()) add(s.name, vscode.CompletionItemKind.Constant, `= ${s.value}`, s.summary, "3");
    }
    return items;
  },
};

// Folding: comment blocks and "% region" / "% endregion" markers. Registering a
// provider replaces VS Code's indentation folding, which is meaningless for
// MMIXAL's label column.
const foldingProvider: vscode.FoldingRangeProvider = {
  provideFoldingRanges(doc) {
    const out: vscode.FoldingRange[] = [];
    const stack: number[] = [];
    let commentStart = -1;
    const isComment = (t: string) => /^[ \t]*[^A-Za-z0-9_:\s]/.test(t);
    for (let i = 0; i <= doc.lineCount; i++) {
      const t = i < doc.lineCount ? doc.lineAt(i).text : "";
      if (/^[ \t]*(%|\/\/)\s*#?region\b/.test(t)) stack.push(i);
      else if (/^[ \t]*(%|\/\/)\s*#?endregion\b/.test(t) && stack.length)
        out.push(new vscode.FoldingRange(stack.pop()!, i, vscode.FoldingRangeKind.Region));
      const c = i < doc.lineCount && isComment(t) && !/#?(end)?region\b/.test(t);
      if (c && commentStart < 0) commentStart = i;
      if (!c && commentStart >= 0) {
        if (i - 1 > commentStart) out.push(new vscode.FoldingRange(commentStart, i - 1, vscode.FoldingRangeKind.Comment));
        commentStart = -1;
      }
    }
    return out;
  },
};

// Returning no colors from a provider makes VS Code skip its built-in
// hex-color detection, so "#FF" is never decorated as a color swatch.
const noColorProvider: vscode.DocumentColorProvider = {
  provideDocumentColors: () => [],
  provideColorPresentations: () => [],
};

// ---- diagnostics -----------------------------------------------------------
function refreshDiagnostics(doc: vscode.TextDocument, col: vscode.DiagnosticCollection) {
  if (doc.languageId !== LANG) return;
  if (!vscode.workspace.getConfiguration("mmix", doc).get<boolean>("diagnostics.enable", true)) {
    col.delete(doc.uri);
    return;
  }
  col.set(
    doc.uri,
    computeProblems(parsed(doc)).map((pr) => {
      const d = new vscode.Diagnostic(
        range(pr.span),
        pr.message,
        pr.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
      );
      d.source = "mmix";
      return d;
    }),
  );
}

export function activate(context: vscode.ExtensionContext) {
  const diags = vscode.languages.createDiagnosticCollection(LANG);
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const schedule = (doc: vscode.TextDocument) => {
    const key = doc.uri.toString();
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => refreshDiagnostics(doc, diags), 200));
  };

  context.subscriptions.push(
    diags,
    vscode.languages.registerHoverProvider(selector, hoverProvider),
    vscode.languages.registerDefinitionProvider(selector, definitionProvider),
    vscode.languages.registerReferenceProvider(selector, referenceProvider),
    vscode.languages.registerDocumentHighlightProvider(selector, highlightProvider),
    vscode.languages.registerRenameProvider(selector, renameProvider),
    vscode.languages.registerDocumentSymbolProvider(selector, symbolProvider),
    vscode.languages.registerCompletionItemProvider(selector, completionProvider),
    vscode.languages.registerColorProvider(selector, noColorProvider),
    vscode.languages.registerFoldingRangeProvider(selector, foldingProvider),
    vscode.workspace.onDidOpenTextDocument((d) => refreshDiagnostics(d, diags)),
    vscode.workspace.onDidChangeTextDocument((e) => schedule(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => diags.delete(d.uri)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("mmix")) vscode.workspace.textDocuments.forEach((d) => refreshDiagnostics(d, diags));
    }),
  );
  vscode.workspace.textDocuments.forEach((d) => refreshDiagnostics(d, diags));
}

export function deactivate() {}
