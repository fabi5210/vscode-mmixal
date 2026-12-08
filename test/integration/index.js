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

    // ---- formatting ----
    const messy = await vscode.workspace.openTextDocument({ language: "mmix", content: "Main LDA $255,Msg   % load\n  trap 0,Halt,0\n" });
    const edits = await vscode.commands.executeCommand("vscode.executeFormatDocumentProvider", messy.uri, { insertSpaces: false, tabSize: 8 });
    const we = new vscode.WorkspaceEdit();
    we.set(messy.uri, edits);
    await vscode.workspace.applyEdit(we);
    check("format document", messy.getText() === "Main\tLDA\t$255,Msg\t\t% load\n\tTRAP\t0,Halt,0\n", JSON.stringify(messy.getText()));

    // ---- completion: opcode snippet with operand placeholders ----
    const blank = await vscode.workspace.openTextDocument({ language: "mmix", content: "Main\tSWYM\n\tAD" });
    const c1 = await vscode.commands.executeCommand("vscode.executeCompletionItemProvider", blank.uri, new vscode.Position(1, 3));
    const add = c1.items.find((i) => i.label === "ADD");
    const snip = add && add.insertText && add.insertText.value;
    check("opcode completion inserts operand snippet", snip === "ADD\t${1:\\$X},${2:\\$Y},${3:\\$Z|Z}", snip);

    // ---- completion: context-aware operands ----
    const ctxDoc = await vscode.workspace.openTextDocument({ language: "mmix", content: "1H\tSWYM\nLoop\tSWYM\nData\tOCTA\t5\n\tJMP\t\n\tGET\t$1,\n\tTRAP\t0,\n" });
    const top = async (line, col) => {
      const r = await vscode.commands.executeCommand("vscode.executeCompletionItemProvider", ctxDoc.uri, new vscode.Position(line, col));
      return r.items.slice().sort((a, b) => (a.sortText || a.label).localeCompare(b.sortText || b.label)).slice(0, 3).map((i) => i.label);
    };
    const jmpTop = await top(3, 5);
    check("JMP suggests code labels and local refs first", jmpTop.slice(0, 2).sort().join() === "1B,Loop", jmpTop);
    const getTop = await top(4, 8);
    check("GET suggests special registers", getTop.every((l) => /^r[A-Z]+$/.test(l)), getTop);
    const trapTop = await top(5, 8);
    check("TRAP suggests trap codes", trapTop.every((l) => ["Fclose","Fgets","Fgetws","Fopen","Fputs","Fputws","Fread","Fseek","Ftell","Fwrite","Halt"].includes(l)), trapTop);

    // ---- signature help ----
    const sh = await vscode.commands.executeCommand("vscode.executeSignatureHelpProvider", ctxDoc.uri, new vscode.Position(4, 8));
    check("signature help", sh && sh.signatures[0].label.startsWith("GET") && sh.activeParameter === 1, sh && [sh.signatures[0].label, sh.activeParameter]);

    // ---- templates in an empty file ----
    const empty = await vscode.workspace.openTextDocument({ language: "mmix", content: "" });
    const c2 = await vscode.commands.executeCommand("vscode.executeCompletionItemProvider", empty.uri, new vscode.Position(0, 0));
    const tpl = c2.items.filter((i) => String(i.label).startsWith("template:"));
    check("empty file offers templates", tpl.length >= 5, tpl.map((i) => i.label));
    const cmds = await vscode.commands.getCommands(true);
    check("template commands registered", cmds.includes("mmix.newFromTemplate") && cmds.includes("mmix.insertTemplate"), null);

    // ---- file icon setting ----
    const manifestPath = path.join(__dirname, "..", "..", "package.json");
    const iconIs = (light, dark) => { const i = JSON.parse(fs.readFileSync(manifestPath, "utf8")).contributes.languages[0].icon; return i.light === light && i.dark === dark; };
    const waitFor = async (pred) => { for (let i = 0; i < 40 && !pred(); i++) await new Promise((r) => setTimeout(r, 100)); return pred(); };
    const mmixCfg = () => vscode.workspace.getConfiguration("mmix");
    await mmixCfg().update("fileIcon", "knuth", vscode.ConfigurationTarget.Global);
    check("fileIcon knuth", await waitFor(() => iconIs("./icons/file/knuth.svg", "./icons/file/knuth.svg")), null);
    await mmixCfg().update("fileIcon", "violet", vscode.ConfigurationTarget.Global);
    check("fileIcon violet", await waitFor(() => iconIs("./icons/file/default-light.svg", "./icons/file/default-dark.svg")), null);
    await mmixCfg().update("fileIcon", undefined, vscode.ConfigurationTarget.Global);
    check("fileIcon default is MMIX logo", await waitFor(() => iconIs("./icons/file/mmix-logo.svg", "./icons/file/mmix-logo.svg")), null);
  } catch (e) {
    check("exception", false, String(e && e.stack));
  }
  fs.writeFileSync(process.env.MMIX_ITEST_OUT, JSON.stringify(results, null, 2));
};
