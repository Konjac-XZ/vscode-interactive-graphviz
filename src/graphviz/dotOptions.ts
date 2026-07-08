import { GraphvizEngine, isGraphvizEngine } from "./engines";

export type DotRankDirection = "TB" | "BT" | "LR" | "RL";
export type DotSplines = true | false | "polyline" | "ortho" | "curved";
export type DotDensityPreset = "compact" | "normal" | "loose";
export type SvgViewMode = "actual-size" | "fit-width" | "fit-height" | "fit-window";

export interface DotLayoutOptions {
  rankdir: DotRankDirection;
  ranksep: number;
  nodesep: number;
  splines: DotSplines;
  concentrate: boolean;
  nodeFontSize: number;
  edgeArrowSize: number;
  densityPreset: DotDensityPreset;
}

export interface SvgViewOptions {
  mode: SvgViewMode;
}

export interface GraphvizRenderOptions {
  engine: GraphvizEngine;
  dot: DotLayoutOptions;
  view: SvgViewOptions;
}

export interface GraphvizRenderOptionsInput {
  engine?: unknown;
  dot?: Partial<DotLayoutOptions>;
  view?: Partial<SvgViewOptions>;
}

export const dotOptionRanges = {
  ranksep: { min: 0.2, max: 2 },
  nodesep: { min: 0.05, max: 1 },
  nodeFontSize: { min: 6, max: 16 },
  edgeArrowSize: { min: 0.3, max: 1.2 },
} as const;

export type DotDensityPresetOptions = Pick<
  DotLayoutOptions,
  "ranksep" | "nodesep" | "nodeFontSize" | "edgeArrowSize" | "concentrate"
>;

export const dotDensityPresets: Record<DotDensityPreset, DotDensityPresetOptions> = {
  compact: {
    ranksep: 0.4,
    nodesep: 0.12,
    nodeFontSize: 8,
    edgeArrowSize: 0.5,
    concentrate: true,
  },
  normal: {
    ranksep: 0.7,
    nodesep: 0.25,
    nodeFontSize: 10,
    edgeArrowSize: 0.6,
    concentrate: false,
  },
  loose: {
    ranksep: 1.0,
    nodesep: 0.4,
    nodeFontSize: 11,
    edgeArrowSize: 0.7,
    concentrate: false,
  },
};

export const defaultDotLayoutOptions: DotLayoutOptions = {
  rankdir: "TB",
  ranksep: dotDensityPresets.normal.ranksep,
  nodesep: dotDensityPresets.normal.nodesep,
  splines: "polyline",
  concentrate: dotDensityPresets.normal.concentrate,
  nodeFontSize: dotDensityPresets.normal.nodeFontSize,
  edgeArrowSize: dotDensityPresets.normal.edgeArrowSize,
  densityPreset: "normal",
};

export const defaultSvgViewOptions: SvgViewOptions = {
  mode: "fit-window",
};

export const defaultGraphvizRenderOptions: GraphvizRenderOptions = {
  engine: "dot",
  dot: defaultDotLayoutOptions,
  view: defaultSvgViewOptions,
};

export function isDotDensityPreset(value: unknown): value is DotDensityPreset {
  return value === "compact" || value === "normal" || value === "loose";
}

function isDotRankDirection(value: unknown): value is DotRankDirection {
  return value === "TB" || value === "BT" || value === "LR" || value === "RL";
}

function isDotSplines(value: unknown): value is DotSplines {
  return value === true
    || value === false
    || value === "polyline"
    || value === "ortho"
    || value === "curved";
}

function isSvgViewMode(value: unknown): value is SvgViewMode {
  return value === "actual-size"
    || value === "fit-width"
    || value === "fit-height"
    || value === "fit-window";
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, parsed));
}

export function sanitizeDotLayoutOptions(input?: Partial<DotLayoutOptions>): DotLayoutOptions {
  const inputPreset = input?.densityPreset;
  const preset = isDotDensityPreset(inputPreset)
    ? inputPreset
    : defaultDotLayoutOptions.densityPreset;
  const presetOptions = dotDensityPresets[preset];
  const base = {
    ...defaultDotLayoutOptions,
    ...presetOptions,
    densityPreset: preset,
    ...input,
  };

  return {
    rankdir: isDotRankDirection(base.rankdir) ? base.rankdir : defaultDotLayoutOptions.rankdir,
    ranksep: clampNumber(
      base.ranksep,
      dotOptionRanges.ranksep.min,
      dotOptionRanges.ranksep.max,
      presetOptions.ranksep,
    ),
    nodesep: clampNumber(
      base.nodesep,
      dotOptionRanges.nodesep.min,
      dotOptionRanges.nodesep.max,
      presetOptions.nodesep,
    ),
    splines: isDotSplines(base.splines) ? base.splines : defaultDotLayoutOptions.splines,
    concentrate: typeof base.concentrate === "boolean" ? base.concentrate : presetOptions.concentrate,
    nodeFontSize: clampNumber(
      base.nodeFontSize,
      dotOptionRanges.nodeFontSize.min,
      dotOptionRanges.nodeFontSize.max,
      presetOptions.nodeFontSize,
    ),
    edgeArrowSize: clampNumber(
      base.edgeArrowSize,
      dotOptionRanges.edgeArrowSize.min,
      dotOptionRanges.edgeArrowSize.max,
      presetOptions.edgeArrowSize,
    ),
    densityPreset: preset,
  };
}

export function resolveDotDensityPreset(preset: DotDensityPreset): DotLayoutOptions {
  return sanitizeDotLayoutOptions({
    ...defaultDotLayoutOptions,
    ...dotDensityPresets[preset],
    densityPreset: preset,
  });
}

export function sanitizeGraphvizRenderOptions(
  input?: GraphvizRenderOptionsInput,
): GraphvizRenderOptions {
  const inputEngine = input?.engine;
  const inputViewMode = input?.view?.mode;

  return {
    engine: isGraphvizEngine(inputEngine) ? inputEngine : defaultGraphvizRenderOptions.engine,
    dot: sanitizeDotLayoutOptions(input?.dot),
    view: {
      mode: isSvgViewMode(inputViewMode) ? inputViewMode : defaultGraphvizRenderOptions.view.mode,
    },
  };
}
