import raw from "../data/mmix.json";

export interface Instruction {
  name: string;
  opcodes: string[];
  category: string;
  operands: string;
  summary: string;
  effect: string;
  description: string;
  timing: string;
}
export interface Alias {
  name: string;
  expandsTo: string;
  category: string;
  operands: string;
  summary: string;
  description: string;
}
export interface PseudoOp {
  name: string;
  operands: string;
  summary: string;
  description: string;
}
export interface SpecialRegister {
  name: string;
  number: number;
  summary: string;
  description: string;
}
export interface PredefinedSymbol {
  name: string;
  value: string;
  summary: string;
  group: string;
}

const data = raw as {
  instructions: Instruction[];
  aliases: Alias[];
  pseudoOps: PseudoOp[];
  specialRegisters: SpecialRegister[];
  predefinedSymbols: PredefinedSymbol[];
};

const byName = <T extends { name: string }>(list: T[]) => new Map(list.map((x) => [x.name, x]));

export const instructions = byName(data.instructions);
export const aliases = byName(data.aliases);
export const pseudoOps = byName(data.pseudoOps);
export const specialRegisters = byName(data.specialRegisters);
export const predefinedSymbols = byName(data.predefinedSymbols);

export function isKnownOpcode(name: string): boolean {
  return instructions.has(name) || aliases.has(name) || pseudoOps.has(name);
}

/** Opcodes that take a label/location as a branch/jump target. */
export const TARGET_OPCODES = new Set(
  data.instructions.filter((i) => i.operands.includes("RA")).map((i) => i.name),
);
