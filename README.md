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

### Code formatting
**Format Document** (`⇧⌥F`) and **Format Selection** align every line into MMIXAL's columns:

```
Main LDA $255,Msg   % load          →   Main    LDA     $255,Msg                % load
  trap 0,Halt,0                     →           TRAP    0,Halt,0
```

- The line is split exactly the way `mmixal` splits it, and the operand field is copied verbatim.
  Strings, character constants and expressions are never changed. Tests check that formatting
  never changes what the parser sees.
- Formatting uses tabs or spaces depending on the editor's indentation setting. Columns can be set
  with `mmix.format.opcodeColumn`, `operandColumn` (default 8/16) and `commentColumn` (default 40).
- Known opcodes written in lowercase are uppercased (`add` → `ADD`), because mmixal is
  case-sensitive. Turn this off with `mmix.format.uppercaseOpcodes`.
- `;`-separated statements on one line are kept, and so are comment lines.
- Optional format-on-type: with `"editor.formatOnType": true`, a line is aligned when you press
  Enter.

### Smart autocomplete
- **Opcode completion inserts operand placeholders.** `ADD` expands to `ADD	$X,$Y,$Z|Z`, and Tab
  moves from operand to operand. `TRAP` offers a pick list of trap codes and streams.
- **Context-aware operand suggestions**:
  - `JMP`/`Bxx`/`PUSHJ`/`GETA` suggest code labels and the `nB`/`nF` references that actually
    resolve from the current line.
  - `GET $X,` and `PUT` suggest special registers.
  - `TRAP 0,` suggests trap codes (`Fputs`, `Halt`…), and the third operand suggests `StdOut`…
  - `FIX`/`FLOT` rounding operands suggest `ROUND_*`.
  - Typing `$` suggests the registers already used in the file and the `GREG` names.
- **Signature help** shows the operand format while you type, with the current operand highlighted.

### Templates and snippets
- **MMIX: New File from Template…** (also listed under *File → New File…*) opens a complete,
  commented example program. **MMIX: Insert Template…** inserts one at the cursor.
- **In an empty `.mms` file, autocomplete offers all templates.**
- Every template was assembled with Knuth's `mmixal` and run in the `mmix` simulator.

### Language features
- **Hover documentation for all 256 opcodes**: operand format, opcode bytes, semantics in Knuth's
  notation, a description, and running time (υ/μ). Hover also explains pseudo-ops, special
  registers and predefined symbols.
- **Number hover**: `#FF` shows `= 255`, its binary form, its signed value and its ASCII character.
- **Go to Definition, Find References, Rename and highlighting** for labels. `2B`/`2F` jump to the
  matching `2H`.
- **Outline / breadcrumbs**: all labels, grouped as constants (`IS`), registers (`GREG`), data
  (`BYTE`…`OCTA`) and code.
- **Diagnostics**: unknown opcodes (with a hint when only the case is wrong), `$256`+, bad hex,
  undefined or duplicate labels, and unresolved `nB`/`nF`. Turn them off with
  `mmix.diagnostics.enable`.
- **Folding** for comment blocks and `% region` / `% endregion`.
- **Snippets**: `main`, `puts`, `halt`, `loop`, `sub`, `call`, `rj`, `ifz`, `greg`, `is`.
- **Editor defaults** that suit MMIXAL's tab-aligned columns.

### File icon
Choose the icon for MMIX files in the settings (`mmix.fileIcon`) or with **MMIX: Choose File Icon…**:

| Setting | Icon |
|---|---|
| `mmixLogo` (default) | the black M from the official MMIX logo, on white |
| `violet` | violet tile with a white M |
| `knuth` | photo of Donald Knuth |

VS Code reads file icons only once per window, so the extension offers **Reload Window** after a change.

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
| File icon, snippets, program templates | ✅ | ❌ |
| Code formatter (column alignment) | ✅ | ❌ |
| Context-aware autocomplete with operand placeholders and signature help | ✅ | ❌ |

## Development

```sh
npm install
npm test
./scripts/integration.sh
npm run package
code --install-extension vscode-mmixal-*.vsix
```

The grammar is generated from `scripts/build-grammar.mjs`. The opcode reference data is in
`data/mmix.json`.

## License

MIT, except for the images credited below.

## Image credits
- The M in `icons/file/mmix-logo.svg` and `icons/icon.svg` is traced from the MMIX logo on
  [Donald Knuth's MMIX page](https://www-cs-faculty.stanford.edu/~knuth/mmix.html).
- `icons/file/knuth.svg` contains a crop of
  [“Donald Ervin Knuth (cropped).jpg”](https://commons.wikimedia.org/wiki/File:Donald_Ervin_Knuth_(cropped).jpg)
  by Alex Handy, licensed under [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). The crop is
  shared under the same license.
