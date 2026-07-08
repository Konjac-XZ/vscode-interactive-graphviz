/**
 * @author github.com/tintinweb
 * @license GPLv3
 *
  * */

/** imports */
import * as vscode from "vscode";
import {
  defaultGraphvizRenderOptions,
  DotLayoutOptions,
  DotSplines,
  GraphvizRenderOptions,
  sanitizeGraphvizRenderOptions,
} from "./graphviz/dotOptions";

/** globals */
export const languageId = "dot";
export const docSelector = {
  language: languageId,
};
export const fileExtension = ".dot";

export function extensionConfig() {
  return vscode.workspace.getConfiguration("graphviz-interactive-preview");
}

export function extensionBaseConfig(id: string) {
  return vscode.workspace.getConfiguration(id);
}

export function extension() {
  return vscode.extensions.getExtension("tintinweb.graphviz-interactive-preview");
}

function graphvizConfigValue<T>(key: string, fallback: T): T {
  return extensionConfig().get<T>(key, fallback);
}

function parseSplineSetting(value: unknown): DotSplines | unknown {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}

function hasConfiguredValue(key: string): boolean {
  const inspected = extensionConfig().inspect(key);
  return inspected?.globalValue !== undefined
    || inspected?.workspaceValue !== undefined
    || inspected?.workspaceFolderValue !== undefined;
}

function configuredDotOption<T extends keyof DotLayoutOptions>(
  key: string,
  option: T,
): Pick<DotLayoutOptions, T> | Record<string, never> {
  if (hasConfiguredValue(key)) {
    return {
      [option]: extensionConfig().get(key) as DotLayoutOptions[T],
    } as Pick<DotLayoutOptions, T>;
  }
  return {};
}

export function configuredGraphvizRenderOptions(): GraphvizRenderOptions {
  const dotOptions: Partial<DotLayoutOptions> = {
    rankdir: graphvizConfigValue("render.dot.rankdir", defaultGraphvizRenderOptions.dot.rankdir),
    densityPreset: graphvizConfigValue(
      "render.dot.densityPreset",
      defaultGraphvizRenderOptions.dot.densityPreset,
    ),
    splines: parseSplineSetting(graphvizConfigValue(
      "render.dot.splines",
      defaultGraphvizRenderOptions.dot.splines,
    )) as DotSplines,
    ...configuredDotOption("render.dot.ranksep", "ranksep"),
    ...configuredDotOption("render.dot.nodesep", "nodesep"),
    ...configuredDotOption("render.dot.concentrate", "concentrate"),
    ...configuredDotOption("render.dot.nodeFontSize", "nodeFontSize"),
    ...configuredDotOption("render.dot.edgeArrowSize", "edgeArrowSize"),
  };

  return sanitizeGraphvizRenderOptions({
    engine: graphvizConfigValue("render.engine", defaultGraphvizRenderOptions.engine),
    dot: dotOptions,
    view: {
      mode: graphvizConfigValue("view.mode", defaultGraphvizRenderOptions.view.mode),
    },
  });
}
