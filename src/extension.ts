import * as vscode from "vscode";
import * as path from "path";
import { promises as fsp } from "fs";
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
import { createCompletionProvider, signatureHelpProvider } from "./completion";
import { FormatOptions, formatLine } from "./formatter";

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

// ---- formatting --------------------------------------------------------------
function formatOptions(doc: vscode.TextDocument, o: vscode.FormattingOptions): FormatOptions {
  const c = vscode.workspace.getConfiguration("mmix.format", doc);
  return {
    useTabs: !o.insertSpaces,
    tabSize: o.tabSize,
    opcodeColumn: c.get("opcodeColumn", 8),
    operandColumn: c.get("operandColumn", 16),
    commentColumn: c.get("commentColumn", 40),
    alignComments: c.get("alignComments", true),
    uppercaseOpcodes: c.get("uppercaseOpcodes", true),
  };
}

function formatLines(doc: vscode.TextDocument, from: number, to: number, o: vscode.FormattingOptions): vscode.TextEdit[] {
  const opts = formatOptions(doc, o);
  const edits: vscode.TextEdit[] = [];
  for (let i = from; i <= to; i++) {
    const line = doc.lineAt(i);
    const formatted = formatLine(line.text, opts);
    if (formatted !== line.text) edits.push(vscode.TextEdit.replace(line.range, formatted));
  }
  return edits;
}

const formattingProvider: vscode.DocumentFormattingEditProvider & vscode.DocumentRangeFormattingEditProvider & vscode.OnTypeFormattingEditProvider = {
  provideDocumentFormattingEdits: (doc, o) => formatLines(doc, 0, doc.lineCount - 1, o),
  provideDocumentRangeFormattingEdits: (doc, r, o) => formatLines(doc, r.start.line, r.end.line, o),
  // On Enter, align the line that was just finished (requires editor.formatOnType).
  provideOnTypeFormattingEdits: (doc, pos, _ch, o) => (pos.line > 0 ? formatLines(doc, pos.line - 1, pos.line - 1, o) : []),
};

// ---- templates -------------------------------------------------------------------
interface Template {
  title: string;
  description: string;
  body: string;
}
let templateCache: Template[] | undefined;
async function loadTemplates(extUri: vscode.Uri): Promise<Template[]> {
  if (templateCache) return templateCache;
  const dir = vscode.Uri.joinPath(extUri, "templates");
  const out: Template[] = [];
  try {
    for (const [name, type] of await vscode.workspace.fs.readDirectory(dir)) {
      if (type !== vscode.FileType.File || !name.endsWith(".mms")) continue;
      const text = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(dir, name)));
      const [first, ...rest] = text.split(/\r?\n/);
      const m = /^%\s*Template:\s*(.+?)\s*[—–-]\s*(.*)$/.exec(first);
      out.push(m ? { title: m[1], description: m[2], body: rest.join("\n") } : { title: name, description: "", body: text });
    }
  } catch {
    /* no templates shipped */
  }
  out.sort((a, b) => a.title.localeCompare(b.title));
  return (templateCache = out);
}

async function pickTemplate(extUri: vscode.Uri): Promise<Template | undefined> {
  const templates = await loadTemplates(extUri);
  const pick = await vscode.window.showQuickPick(
    templates.map((t) => ({ label: t.title, detail: t.description, t })),
    { placeHolder: "Choose an MMIX program template", matchOnDetail: true },
  );
  return pick?.t;
}

// ---------- file icon ----------
// VS Code reads a language's icon only from package.json, so there is no API to change it. The
// extension rewrites the icon path in its own package.json and asks for a window reload. Each choice
// is a separate file, so the image URL changes and VS Code does not show a cached copy.
const FILE_ICONS: Record<string, { label: string; detail: string; light: string; dark: string }> = {
  mmixLogo: { label: "MMIX logo", detail: "Black M from the official MMIX logo on white", light: "mmix-logo.svg", dark: "mmix-logo.svg" },
  violet: { label: "MMIX (violet)", detail: "Violet tile with a white M", light: "default-light.svg", dark: "default-dark.svg" },
  knuth: { label: "Donald Knuth", detail: "Photo by Alex Handy, CC BY-SA 2.0", light: "knuth.svg", dark: "knuth.svg" },
};

/** Points the mmix language icon in package.json at the configured file. Returns true when it changed. */
export async function applyFileIcon(extUri: vscode.Uri): Promise<boolean> {
  const choice = vscode.workspace.getConfiguration("mmix").get<string>("fileIcon", "mmixLogo");
  const icon = FILE_ICONS[choice] ?? FILE_ICONS.mmixLogo;
  const want = { light: `./icons/file/${icon.light}`, dark: `./icons/file/${icon.dark}` };
  const manifestUri = vscode.Uri.joinPath(extUri, "package.json");
  const text = Buffer.from(await vscode.workspace.fs.readFile(manifestUri)).toString("utf8");
  const manifest = JSON.parse(text);
  const lang = manifest.contributes.languages.find((l: { id: string }) => l.id === LANG);
  if (lang.icon?.light === want.light && lang.icon?.dark === want.dark) return false;
  lang.icon = want;
  await vscode.workspace.fs.writeFile(manifestUri, Buffer.from(JSON.stringify(manifest, null, 2) + "\n", "utf8"));
  // VS Code caches the manifests of installed extensions and only rescans them when the mtime of
  // extensions.json in the extensions folder changes. Touch that file (its content stays the same)
  // so that a single reload shows the new icon.
  if (extUri.scheme === "file") {
    const now = new Date();
    await fsp.utimes(path.join(path.dirname(extUri.fsPath), "extensions.json"), now, now).catch(() => undefined);
  }
  return true;
}

async function syncFileIcon(extUri: vscode.Uri) {
  try {
    if (!(await applyFileIcon(extUri))) return;
  } catch (e) {
    vscode.window.showWarningMessage(`MMIX: could not change the file icon (${e instanceof Error ? e.message : e}).`);
    return;
  }
  const reload = "Reload Window";
  if ((await vscode.window.showInformationMessage("MMIX: reload the window to show the new file icon.", reload)) === reload)
    vscode.commands.executeCommand("workbench.action.reloadWindow");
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
    vscode.languages.registerCompletionItemProvider(
      selector,
      createCompletionProvider({
        parsed,
        opcodeDoc,
        templates: () => loadTemplates(context.extensionUri),
        operandColumn: () => vscode.workspace.getConfiguration("mmix.format").get("operandColumn", 16),
      }),
      "$",
      ",",
    ),
    vscode.languages.registerSignatureHelpProvider(selector, signatureHelpProvider, { triggerCharacters: [",", " ", "\t"], retriggerCharacters: [","] }),
    vscode.languages.registerDocumentFormattingEditProvider(selector, formattingProvider),
    vscode.languages.registerDocumentRangeFormattingEditProvider(selector, formattingProvider),
    vscode.languages.registerOnTypeFormattingEditProvider(selector, formattingProvider, "\n"),
    vscode.commands.registerCommand("mmix.newFromTemplate", async () => {
      const t = await pickTemplate(context.extensionUri);
      if (!t) return;
      const doc = await vscode.workspace.openTextDocument({ language: LANG, content: t.body });
      await vscode.window.showTextDocument(doc);
    }),
    vscode.commands.registerCommand("mmix.insertTemplate", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) return;
      const t = await pickTemplate(context.extensionUri);
      if (t) await editor.edit((e) => e.insert(editor.selection.active, t.body));
    }),
    vscode.languages.registerColorProvider(selector, noColorProvider),
    vscode.languages.registerFoldingRangeProvider(selector, foldingProvider),
    vscode.workspace.onDidOpenTextDocument((d) => refreshDiagnostics(d, diags)),
    vscode.workspace.onDidChangeTextDocument((e) => schedule(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => diags.delete(d.uri)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("mmix.fileIcon")) syncFileIcon(context.extensionUri);
      if (e.affectsConfiguration("mmix")) vscode.workspace.textDocuments.forEach((d) => refreshDiagnostics(d, diags));
    }),
    vscode.commands.registerCommand("mmix.chooseFileIcon", async () => {
      const current = vscode.workspace.getConfiguration("mmix").get<string>("fileIcon", "mmixLogo");
      const pick = await vscode.window.showQuickPick(
        Object.entries(FILE_ICONS).map(([id, i]) => ({
          id,
          label: i.label,
          detail: i.detail,
          description: id === current ? "current" : undefined,
          iconPath: vscode.Uri.joinPath(context.extensionUri, "icons", "file", i.light),
        })),
        { placeHolder: "Icon for MMIX files" },
      );
      if (pick) await vscode.workspace.getConfiguration("mmix").update("fileIcon", pick.id, vscode.ConfigurationTarget.Global);
    }),
  );
  syncFileIcon(context.extensionUri);
  vscode.workspace.textDocuments.forEach((d) => refreshDiagnostics(d, diags));
}

export function deactivate() {}
