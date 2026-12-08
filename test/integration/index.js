// Runs inside a real VS Code instance (see scripts/integration.sh). Writes results to $MMIX_ITEST_OUT.
const vscode = require("vscode");
const fs = require("fs");
const path = require("path");

exports.run = async function () {
  const results = {};
  const check = (name, ok, detail) => (results[name] = { ok: !!ok, detail });
  try {
    const file = path.join(__dirname, "..", "..", "examples", "hello.mms");
    const doc = await vscode.workspace.openTextDocument(file);
    await vscode.window.showTextDocument(doc);
    check("languageId", doc.languageId === "mmix", doc.languageId);
    await new Promise((r) => setTimeout(r, 1500));

    const cfg = vscode.workspace.getConfiguration("editor", doc);
    check("colorDecorators off", cfg.get("colorDecorators") === false, cfg.get("colorDecorators"));
    check("defaultColorDecorators never", cfg.get("defaultColorDecorators") === "never", cfg.get("defaultColorDecorators"));

    const colors = await vscode.commands.executeCommand("vscode.executeDocumentColorProvider", doc.uri);
    check("no color swatches for #FF00FF", Array.isArray(colors) && colors.length === 0, colors);

    const find = (needle) => {
      const i = doc.getText().indexOf(needle);
      return doc.positionAt(i + 1);
    };
    const hoverText = async (pos) =>
      ((await vscode.commands.executeCommand("vscode.executeHoverProvider", doc.uri, pos)) || [])
        .flatMap((h) => h.contents.map((c) => (typeof c === "string" ? c : c.value)))
        .join("\n");
    const hTrap = await hoverText(find("TRAP"));
    check("hover TRAP", /trap/i.test(hTrap) && hTrap.includes("#00"), hTrap.slice(0, 120));
    const hHex = await hoverText(find("#FF00FF"));
    check("hover #FF00FF shows decimal", hHex.includes("16711935"), hHex.slice(0, 120));
    const hRj = await hoverText(find("rJ"));
    check("hover rJ", /return-jump/i.test(hRj) || /rJ/.test(hRj), hRj.slice(0, 120));

    const defs = await vscode.commands.executeCommand("vscode.executeDefinitionProvider", doc.uri, find(",Text") .translate(0, 1));
    check("definition of Text", defs && defs.length === 1 && defs[0].range.start.line === 3, defs && defs.map((d) => d.range.start.line));
    const local = await vscode.commands.executeCommand("vscode.executeDefinitionProvider", doc.uri, find("2B"));
    check("definition of 2B", local && local.length === 1 && doc.lineAt(local[0].range.start.line).text.startsWith("2H"), local && local.map((d) => d.range.start.line));

    const syms = await vscode.commands.executeCommand("vscode.executeDocumentSymbolProvider", doc.uri);
    check("outline", syms && ["Text", "Mask", "Main"].every((n) => syms.some((s) => s.name === n)), syms && syms.map((s) => s.name));

    const comp = await vscode.commands.executeCommand("vscode.executeCompletionItemProvider", doc.uri, new vscode.Position(7, 9));
    check("completion offers opcodes", comp && comp.items.some((i) => (i.label.label || i.label) === "PUSHJ"), comp && comp.items.length);

    const diags = vscode.languages.getDiagnostics(doc.uri).map((d) => `${d.range.start.line}:${doc.getText(d.range)}`);
    check("diagnostics", diags.includes("14:$256") && diags.includes("14:#1G") && diags.includes("15:FOO"), diags);
  } catch (e) {
    check("exception", false, String(e && e.stack));
  }
  fs.writeFileSync(process.env.MMIX_ITEST_OUT, JSON.stringify(results, null, 2));
};
