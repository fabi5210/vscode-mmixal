# MMIX Assembly (MMIXAL) for VS Code

Language support for Donald Knuth's **MMIX** assembly language (`.mms`, `.mmix`, `.mmixal`).
The rules follow Knuth's own assembler, `mmixal.w`.

## Features

### Column-aware syntax highlighting
MMIXAL lines have a fixed structure: `LABEL  OPCODE  OPERANDS  comment`. The grammar uses that
structure instead of matching keywords anywhere on the line. As a result:

- **Opcodes are colored only in the opcode field.** A label named `SET`, or an operand named
  `ADD`, is not mistaken for an instruction.
- **Opcodes are colored by category**: load, store, arithmetic, bitwise, wyde-immediate,
  floating point, conditional, branch, jump and system. Pseudo-ops (`IS GREG LOC BYTE WYDE TETRA
  OCTA PREFIX LOCAL BSPEC ESPEC`) get their own color.
- **Trailing comments work the way mmixal reads them.** Everything after the first blank following
  the operand field is a comment, even without `%`. A `;` after the operands starts a new statement,
  as it does in mmixal.
- **Registers:** `$0`–`$255`. `$256` and up are flagged as invalid. Special registers `rA` … `rZZ`
  and all predefined symbols (`Halt`, `Fputs`, `StdOut`, `Data_Segment`, `ROUND_NEAR`, …) are
  highlighted too.
- **Local labels:** `2H` definitions and `2B`/`2F` references.
- **Strings, character constants (`' '`), `@`, and all operators** (`<< >> // % & | ^ ~`).
- **Errors are marked:** unknown opcodes (including lowercase `add`), malformed hex such as `#FG`,
  and invalid labels.

### `#FF` is a number, not a color
In MMIXAL, `#` starts a hexadecimal constant. This extension makes sure VS Code never shows a color
swatch or color picker for it:
- Hex numbers use `constant.numeric.hex`.
- `editor.colorDecorators` and `editor.defaultColorDecorators` are turned off for `[mmix]`.
- An empty color provider suppresses VS Code's built-in hex-color detection.

### Language features
- **Hover documentation for all 256 opcodes**: operand format, opcode bytes, semantics in Knuth's
  notation, a description, and running time (υ/μ). Hover also explains pseudo-ops, special
  registers and predefined symbols.
- **Number hover**: `#FF` shows `= 255`, its binary form, its signed value and its ASCII character.
- **Completion**: opcodes in the opcode field, and labels, special registers and predefined symbols
  in the operand field.
- **Go to Definition, Find References, Rename and highlighting** for labels. `2B`/`2F` jump to the
  matching `2H`.
- **Outline / breadcrumbs**: all labels, grouped as constants (`IS`), registers (`GREG`), data
  (`BYTE`…`OCTA`) and code.
- **Diagnostics**: unknown opcodes (with a hint when only the case is wrong), `$256`+, bad hex,
  undefined or duplicate labels, and unresolved `nB`/`nF`. Turn them off with
  `mmix.diagnostics.enable`.
- **Folding** for comment blocks and `% region` / `% endregion`.
- **Snippets**: `main`, `puts`, `halt`, `loop`, `sub`, `call`, `rj`, `ifz`, `greg`, `is`.
- **File icon** for MMIX sources, and editor defaults that suit MMIXAL's tab-aligned columns.

## Comparison

| | this extension | Porrapat.vscode-mmix |
|---|---|---|
| Opcodes colored only in the opcode field | ✅ | ❌ (anywhere after whitespace) |
| Category-specific opcode colors | ✅ | ❌ |
| Trailing comments without `%` | ✅ | ❌ |
| `2B` / `2F` local references | ✅ | ❌ |
| Labels with `_` / `:` | ✅ | ❌ |
| `$256` flagged | ✅ | ❌ |
| `#FF` never shown as a color | ✅ | ❌ |
| Hover docs, completion, outline, go-to-definition, rename, diagnostics | ✅ | ❌ |
| File icon, snippets | ✅ | ❌ |

## Development

```sh
npm install
npm test          # grammar tests (vscode-textmate + oniguruma, the same engine VS Code uses) and unit tests
./scripts/integration.sh  # end-to-end checks in a real VS Code (isolated profile): hover, definition, diagnostics, no color swatches
npm run package   # builds dist/ and a .vsix
code --install-extension vscode-mmixal-*.vsix
```

The grammar is generated from `scripts/build-grammar.mjs`. The opcode reference data is in
`data/mmix.json`.

## License

MIT
