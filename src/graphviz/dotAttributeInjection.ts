import { DotLayoutOptions, sanitizeDotLayoutOptions } from "./dotOptions";

function formatDotValue(value: string | number | boolean): string {
  return String(value);
}

function formatAttribute(name: string, value: string | number | boolean, suffix: "," | "" = ",") {
  return `    ${name}=${formatDotValue(value)}${suffix}`;
}

export function buildDotAttributeBlock(input: DotLayoutOptions): string {
  const options = sanitizeDotLayoutOptions(input);

  return [
    "  graph [",
    formatAttribute("rankdir", options.rankdir),
    formatAttribute("ranksep", options.ranksep),
    formatAttribute("nodesep", options.nodesep),
    formatAttribute("splines", options.splines),
    formatAttribute("concentrate", options.concentrate, ""),
    "  ];",
    "",
    "  node [",
    formatAttribute("fontsize", options.nodeFontSize, ""),
    "  ];",
    "",
    "  edge [",
    formatAttribute("arrowsize", options.edgeArrowSize, ""),
    "  ];",
    "",
  ].join("\n");
}

export interface DotInjectionResult {
  dotSource: string;
  injected: boolean;
}

export function injectDotLayoutAttributes(
  dotSource: string,
  options: DotLayoutOptions,
): DotInjectionResult {
  const match = dotSource.match(/\b(?:strict\s+)?(?:di)?graph\b(?:\s+("[^"]+"|[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*|\d+))?\s*\{/i);

  if (!match || match.index === undefined) {
    throw new Error("Unable to find a graph, digraph, or strict digraph declaration for DOT option injection.");
  }

  const insertAt = match.index + match[0].length;
  const before = dotSource.slice(0, insertAt);
  const after = dotSource.slice(insertAt);
  const lineBreak = after.startsWith("\r\n") ? "\r\n" : "\n";
  const attributeBlock = buildDotAttributeBlock(options);

  // The generated attributes are inserted at the start of the graph body.
  // DOT attributes declared later by the user's source can still override them.
  return {
    dotSource: `${before}${lineBreak}${attributeBlock}${after}`,
    injected: true,
  };
}
