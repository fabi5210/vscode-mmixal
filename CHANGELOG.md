# Changelog

## 0.3.2

- Removed the comparison table from the README.

## 0.3.1

- The M from the official MMIX logo (black on white) is now the default file icon. The violet tile is still available as `violet`.
- The extension icon is now the M from the MMIX logo as well.

## 0.3.0

- New setting `mmix.fileIcon` and command *MMIX: Choose File Icon…*. The file icon can be the violet MMIX tile, the black M from the official MMIX logo on white, or a photo of Donald Knuth. After a change the extension offers a window reload.

## 0.2.0

- Code formatter: column alignment for Format Document, Format Selection and (optionally) format-on-type. Configurable columns, tabs or spaces, opcode case fixing.
- Smarter autocomplete: opcode snippets with operand placeholders, context-aware operand suggestions, `$` register completion and signature help.
- Program templates: *MMIX: New File from Template…*, *MMIX: Insert Template…*, and template suggestions in empty files.
- More snippets.
- New test suites for the formatter and cursor context; more integration checks in a real VS Code.

## 0.1.0

- Initial release: column-aware MMIXAL grammar, hover docs for all 256 opcodes, completion, snippets, outline, go-to-definition, references, rename, diagnostics, file icon. `#FF` is a hex number, never a color.
