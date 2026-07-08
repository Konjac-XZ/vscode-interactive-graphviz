export const graphvizEngines = [
  "dot",
  "neato",
  "fdp",
  "circo",
  "osage",
  "patchwork",
  "twopi",
] as const;

export type GraphvizEngine = typeof graphvizEngines[number];

export function isGraphvizEngine(value: unknown): value is GraphvizEngine {
  return typeof value === "string" && graphvizEngines.includes(value as GraphvizEngine);
}
