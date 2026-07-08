/* eslint-env mocha */
import * as assert from "assert";
import {
  resolveDotDensityPreset,
  sanitizeDotLayoutOptions,
} from "../graphviz/dotOptions";
import {
  buildDotAttributeBlock,
  injectDotLayoutAttributes,
} from "../graphviz/dotAttributeInjection";

describe("dot layout option injection", () => {
  it("injects graph attributes into a digraph", () => {
    const result = injectDotLayoutAttributes("digraph G {\n  A -> B;\n}", {
      ...resolveDotDensityPreset("normal"),
      rankdir: "LR",
    });

    assert.ok(result.dotSource.includes("graph [\n    rankdir=LR"));
    assert.ok(result.dotSource.includes("  A -> B;"));
  });

  it("injects graph attributes into a strict digraph", () => {
    const result = injectDotLayoutAttributes("strict digraph G {\n  A -> B;\n}", {
      ...resolveDotDensityPreset("normal"),
      rankdir: "LR",
    });

    assert.ok(result.dotSource.startsWith("strict digraph G {\n  graph ["));
  });

  it("injects graph attributes into an undirected graph", () => {
    const result = injectDotLayoutAttributes("graph G {\n  A -- B;\n}", {
      ...resolveDotDensityPreset("normal"),
      rankdir: "LR",
    });

    assert.ok(result.dotSource.startsWith("graph G {\n  graph ["));
    assert.ok(result.dotSource.includes("  A -- B;"));
  });

  it("formats attributes deterministically", () => {
    const options = {
      ...resolveDotDensityPreset("compact"),
      rankdir: "RL" as const,
      splines: "ortho" as const,
    };

    assert.strictEqual(buildDotAttributeBlock(options), buildDotAttributeBlock(options));
  });
});

describe("dot layout option sanitization", () => {
  it("clamps ranksep below the minimum", () => {
    assert.strictEqual(sanitizeDotLayoutOptions({ ranksep: 0 }).ranksep, 0.2);
  });

  it("clamps nodesep above the maximum", () => {
    assert.strictEqual(sanitizeDotLayoutOptions({ nodesep: 5 }).nodesep, 1);
  });

  it("clamps fontsize outside the supported range", () => {
    assert.strictEqual(sanitizeDotLayoutOptions({ nodeFontSize: 100 }).nodeFontSize, 16);
  });
});

describe("dot density presets", () => {
  it("resolves compact values", () => {
    const options = resolveDotDensityPreset("compact");

    assert.strictEqual(options.ranksep, 0.4);
    assert.strictEqual(options.nodesep, 0.12);
    assert.strictEqual(options.nodeFontSize, 8);
    assert.strictEqual(options.edgeArrowSize, 0.5);
    assert.strictEqual(options.concentrate, true);
  });

  it("resolves normal values", () => {
    const options = resolveDotDensityPreset("normal");

    assert.strictEqual(options.ranksep, 0.7);
    assert.strictEqual(options.nodesep, 0.25);
    assert.strictEqual(options.nodeFontSize, 10);
    assert.strictEqual(options.edgeArrowSize, 0.6);
    assert.strictEqual(options.concentrate, false);
  });

  it("resolves loose values", () => {
    const options = resolveDotDensityPreset("loose");

    assert.strictEqual(options.ranksep, 1.0);
    assert.strictEqual(options.nodesep, 0.4);
    assert.strictEqual(options.nodeFontSize, 11);
    assert.strictEqual(options.edgeArrowSize, 0.7);
    assert.strictEqual(options.concentrate, false);
  });
});
