import {
  GraphvizRenderOptions,
  sanitizeGraphvizRenderOptions,
} from "./dotOptions";
import { injectDotLayoutAttributes } from "./dotAttributeInjection";

export interface PreparedGraphvizRender {
  dotSource: string;
  options: GraphvizRenderOptions;
  warning?: string;
}

export function prepareGraphvizRender(
  dotSource: string,
  options?: Partial<GraphvizRenderOptions>,
): PreparedGraphvizRender {
  const renderOptions = sanitizeGraphvizRenderOptions(options);

  if (renderOptions.engine !== "dot") {
    return {
      dotSource,
      options: renderOptions,
    };
  }

  try {
    return {
      dotSource: injectDotLayoutAttributes(dotSource, renderOptions.dot).dotSource,
      options: renderOptions,
    };
  } catch (err) {
    return {
      dotSource,
      options: renderOptions,
      warning: err instanceof Error ? err.message : String(err),
    };
  }
}
