// Tokenizes MMIX source with the same engine VS Code uses (vscode-textmate + oniguruma).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vsctm from "vscode-textmate";
import oniguruma from "vscode-oniguruma";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const wasm = readFileSync(require.resolve("vscode-oniguruma/release/onig.wasm")).buffer;
await oniguruma.loadWASM(wasm);

const registry = new vsctm.Registry({
  onigLib: Promise.resolve({
    createOnigScanner: (p) => new oniguruma.OnigScanner(p),
    createOnigString: (s) => new oniguruma.OnigString(s),
  }),
  loadGrammar: async () =>
    vsctm.parseRawGrammar(readFileSync(join(root, "syntaxes/mmix.tmLanguage.json"), "utf8"), "mmix.json"),
});
const grammar = await registry.loadGrammar("source.mmix");

/** @returns {Array<Array<{text:string, scopes:string[]}>>} tokens per line */
export function tokenize(src) {
  let state = vsctm.INITIAL;
  return src.split("\n").map((line) => {
    const r = grammar.tokenizeLine(line, state);
    state = r.ruleStack;
    return r.tokens.map((t) => ({ text: line.slice(t.startIndex, t.endIndex), scopes: t.scopes.slice(1) }));
  });
}

/** Scope (innermost) of the first token whose text equals `text` on the given line. */
export function scopeOf(line, text) {
  const toks = tokenize(line)[0];
  const t = toks.find((t) => t.text === text);
  if (!t) throw new Error(`token ${JSON.stringify(text)} not found in ${JSON.stringify(toks.map((t) => t.text))}`);
  return t.scopes[t.scopes.length - 1];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const src = readFileSync(process.argv[2], "utf8");
  for (const toks of tokenize(src))
    console.log(toks.map((t) => `${JSON.stringify(t.text)}:${t.scopes.at(-1) ?? "-"}`).join("  "));
}
