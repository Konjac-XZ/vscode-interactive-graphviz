/**
 * @author github.com/tintinweb
 * @license GPLv3
 *
* */

/** imports */
import * as vscode from "vscode";
import { Utils } from "vscode-uri";
import { TextEncoder } from "text-encoding";
import { isObject } from "lodash";
import {
  GraphvizRenderOptions,
  GraphvizRenderOptionsInput,
} from "../graphviz/dotOptions";
import PreviewPanel from "./previewPanel";
import prepareHTML from "../prepareHTML";
import { log } from "../logger";

const webviewPanelContent = require("../../content/index.html").default;

const previewPanelViewType = "graphvizPreview";

export interface PreviewPanelState {
  uri?: string;
  title?: string;
  content?: string;
  search?: unknown;
  renderOptions?: GraphvizRenderOptionsInput;
}

/** global vars */

/** classdecs */

export default class InteractiveWebviewGenerator {
  private context: vscode.ExtensionContext;

  private webviewPanels: Map<string, PreviewPanel>;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
    this.webviewPanels = new Map();
  }

  private static getPanelKey(uri: vscode.Uri | undefined) {
    return uri?.toString();
  }

  private attachPreviewPanel(previewPanel: PreviewPanel) {
    const key = InteractiveWebviewGenerator.getPanelKey(previewPanel.uri);

    if (key) {
      this.webviewPanels.set(key, previewPanel);
    }

    previewPanel.getPanel().onDidDispose(() => {
      log(`webview disposed uri=${previewPanel.uri?.toString() ?? "none"}`);
      previewPanel.dispose();
      if (key) {
        this.webviewPanels.delete(key);
      }
    }, undefined, this.context.subscriptions);

    previewPanel.getPanel().onDidChangeViewState(
      () => {
        log(`webview viewState changed uri=${previewPanel.uri?.toString() ?? "none"} visible=${previewPanel.getPanel().visible} active=${previewPanel.getPanel().active} needsRebuild=${previewPanel.getNeedsRebuild()}`);
        this.rebuild();
      },
      undefined,
      this.context.subscriptions,
    );

    previewPanel.getPanel().webview.onDidReceiveMessage(
      (e: any) => this.handleMessage(previewPanel, e),
      undefined,
      this.context.subscriptions,
    );

    return previewPanel;
  }

  setNeedsRebuild(uri: vscode.Uri, needsRebuild: boolean) {
    log(`setNeedsRebuild uri=${uri.toString()} needsRebuild=${needsRebuild}`);
    const panel = this.webviewPanels.get(uri.toString());

    if (panel) {
      panel.setNeedsRebuild(needsRebuild);
      this.rebuild();
    }
  }

  getPanel(uri: vscode.Uri) {
    return this.webviewPanels.get(uri.toString());
  }

  // eslint-disable-next-line class-methods-use-this
  dispose() {
  }

  rebuild() {
    this.webviewPanels.forEach((panel) => {
      log(`rebuild check uri=${panel.uri?.toString() ?? "none"} visible=${panel.getPanel().visible} needsRebuild=${panel.getNeedsRebuild()}`);
      if (panel.getNeedsRebuild() && panel.getPanel().visible) {
        this.refreshPanel(panel);
      }
    });
  }

  private static getOpenDocumentContent(previewPanel: PreviewPanel) {
    return vscode.workspace.textDocuments.find(
      (doc) => doc.uri.toString() === previewPanel.uri?.toString(),
    )?.getText();
  }

  private refreshPanel(previewPanel: PreviewPanel) {
    const dotSource = InteractiveWebviewGenerator.getOpenDocumentContent(previewPanel)
      ?? previewPanel.getLatestDotSource();

    log(`refreshPanel uri=${previewPanel.uri?.toString() ?? "none"} hasDot=${dotSource !== undefined}`);
    if (dotSource !== undefined) {
      previewPanel.prepareForRefresh(dotSource);
    }

    this.updateContent(previewPanel);
  }

  async restorePreviewPanel(
    webviewPanel: vscode.WebviewPanel,
    state: PreviewPanelState | undefined,
  ): Promise<PreviewPanel> {
    const uri = state?.uri ? vscode.Uri.parse(state.uri) : undefined;
    const restoredWebviewPanel = webviewPanel;
    const previewPanel = this.attachPreviewPanel(new PreviewPanel(uri, webviewPanel));
    log(`restorePreviewPanel uri=${uri?.toString() ?? "none"} hasStateContent=${state?.content !== undefined}`);

    restoredWebviewPanel.iconPath = Utils.joinPath(
      this.context.extensionUri,
      "content",
      "icon.png",
    );
    if (state?.title) {
      restoredWebviewPanel.title = state.title;
    }

    if (state?.search != null) {
      previewPanel.search = state.search as PreviewPanel["search"];
    }

    if (state?.renderOptions) {
      previewPanel.updateRenderOptions(state.renderOptions);
    }

    if (state?.content !== undefined) {
      previewPanel.prepareForRefresh(state.content);
    } else if (uri) {
      try {
        const doc = await vscode.workspace.openTextDocument(uri);
        previewPanel.prepareForRefresh(doc.getText());
      } catch {
        previewPanel.prepareForRefresh();
      }
    }

    this.updateContent(previewPanel);
    return previewPanel;
  }

  async revealOrCreatePreview(
    displayColumn: vscode.ViewColumn | {
      viewColumn: vscode.ViewColumn;
      preserveFocus?: boolean | undefined;
    },
    uri: vscode.Uri | undefined,
    options: { allowMultiplePanels?: boolean; title?: string; },
  ): Promise<PreviewPanel> {
    const that = this;

    return new Promise((resolve, reject) => {
      let previewPanel = (uri) ? that.webviewPanels.get(uri.toString()) : undefined;
      log(`revealOrCreatePreview uri=${uri?.toString() ?? "none"} existing=${previewPanel !== undefined} allowMultiple=${options.allowMultiplePanels === true}`);

      if (previewPanel && !options.allowMultiplePanels) {
        if (!isObject(displayColumn)) {
          previewPanel.reveal(displayColumn);
        } else {
          previewPanel.reveal(displayColumn.viewColumn, displayColumn.preserveFocus);
        }
      } else {
        previewPanel = that.createPreviewPanel(uri, displayColumn, options.title);

        if (!previewPanel) {
          reject();
          return;
        }
      }

      that.updateContent(previewPanel);
      resolve(previewPanel);
    });
  }

  // eslint-disable-next-line class-methods-use-this
  saveFile(data: string, fileType: string) {
    let filter;
    if (fileType === "dot") {
      filter = { "Graphviz Dot Files": ["dot"] };
    } else if (fileType === "svg") {
      filter = { Images: ["svg"] };
    } else {
      vscode.window.showErrorMessage("Unknown file type for saving!");
      return;
    }
    vscode.window.showSaveDialog({
      saveLabel: "export",
      filters: filter,
    })
      .then((fileUri) => {
        if (fileUri) {
          try {
            const te = new TextEncoder();
            vscode.workspace.fs.writeFile(fileUri, te.encode(data))
              .then(() => {
                console.log("File Saved");
              }, (err: any) => {
                vscode.window.showErrorMessage(`Error on writing file: ${err}`);
              });
          } catch (err) {
            vscode.window.showErrorMessage(`Error on writing file: ${err}`);
          }
        }
      });
  }

  handleMessage(
    previewPanel: PreviewPanel,
    message: {
      command: string;
      value: {
        data: string;
        err: any;
        options?: Partial<GraphvizRenderOptions>;
        type: string;
      };
    },
  ) {
    console.log(`Message received from the webview: ${message.command}`);
    log(`handleMessage command=${message.command} uri=${previewPanel.uri?.toString() ?? "none"} valueKeys=${message.value ? Object.keys(message.value).join(",") : "none"}`);

    switch (message.command) {
    case "renderLog":
      log(`webview ${JSON.stringify(message.value)}`);
      break;
    case "onRenderFinished":
      previewPanel.onRenderFinished(message.value.err);
      break;
    case "onPageLoaded":
      previewPanel.onPageLoaded();
      break;
    case "renderOptionsChanged":
      previewPanel.updateRenderOptions(message.value.options ?? {});
      break;
    case "message":
      if (message.value.type === "error") {
        vscode.window.showErrorMessage(message.value.data);
      } else {
        vscode.window.showInformationMessage(message.value.data);
      }
      break;
    case "onClick":
      // not implemented
      // console.debug(message);
      previewPanel.handleMessage(message); // just forward the event for now
      break;
    case "onDblClick":
      // not implemented
      // console.log("dblclick --> navigate to code location");
      previewPanel.handleMessage(message); // just forward the event for now
      break;
    case "saveAs":
      this.saveFile(message.value.data, message.value.type);
      break;
    default:
      previewPanel.handleMessage(message);
      // forward unhandled messages to previewpanel
    }
  }

  createPreviewPanel(
    uri: vscode.Uri | undefined,
    displayColumn: vscode.ViewColumn | {
      viewColumn: vscode.ViewColumn;
      preserveFocus?: boolean | undefined;
    },
    title: string | undefined,
  ) {
    const previewTitle = title || `Preview: '${uri ? Utils.basename(uri) : "Unnamed"}'`;

    const webViewPanel = vscode.window.createWebviewPanel(
      previewPanelViewType,
      previewTitle,
      displayColumn,
      {
        enableFindWidget: false,
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          Utils.joinPath(this.context.extensionUri, "content"),
        ],
      },
    );

    webViewPanel.iconPath = Utils.joinPath(this.context.extensionUri, "content", "icon.png");

    return this.attachPreviewPanel(new PreviewPanel(uri, webViewPanel));
  }

  updateContent(previewPanel: PreviewPanel): void {
    const webviewPanel: vscode.WebviewPanel = previewPanel.getPanel();
    log(`updateContent uri=${previewPanel.uri?.toString() ?? "none"} hadHtml=${!!webviewPanel.webview.html}`);
    if (!webviewPanel.webview.html) {
      webviewPanel.webview.html = "Please wait...";
    }
    previewPanel.prepareForWebviewReload();
    previewPanel.setNeedsRebuild(false);
    webviewPanel.webview.html = prepareHTML(webviewPanelContent, this.context, "content", webviewPanel);
  }
}
