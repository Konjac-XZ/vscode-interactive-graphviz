/**
 * @author github.com/tintinweb
 * @license GPLv3
 *
* */
import * as vscode from "vscode";
import {
  GraphvizRenderOptions,
  GraphvizRenderOptionsInput,
  sanitizeGraphvizRenderOptions,
} from "../graphviz/dotOptions";
import { prepareGraphvizRender } from "../graphviz/render";
import diagnosticCollection from "../language/diagnosticCollection";
import * as settings from "../settings";
import { log, showLog } from "../logger";

export default class PreviewPanel {
  panel: vscode.WebviewPanel;

  uri: vscode.Uri | undefined;

  needsRebuild: boolean;

  startedRenders: number;

  renderSequence: number;

  lockRender: boolean;

  lastRender: number;

  lastRequest: number;

  waitingForRendering?: string;

  lastDotSource?: string;

  // eslint-disable-next-line no-undef
  timeoutForWaiting?: NodeJS.Timeout;

  // eslint-disable-next-line no-undef
  timeoutForRendering?: NodeJS.Timeout;

  enableRenderLock: boolean;

  renderInterval: number;

  debouncingInterval: number;

  guardInterval: number;

  renderLockTimeout: number;

  renderProgressTimeout: number;

  private initialized: boolean;

  private renderOptions: GraphvizRenderOptions;

  // eslint-disable-next-line no-unused-vars
  progressResolve?: (value?: unknown) => void;

  /**
     * Search API types
     */
  search?: {
    text: string;
    options: {
      type: "exact" | "included" | "regex", // used search function
      direction: "bidirectional" | "upstream" | "downstream" | "single",
      nodeName: boolean, // should search in node names
      nodeLabel: boolean, // should search in node labels
      edgeLabel: boolean, // should search in edge labels
    }
  };

  constructor(uri: vscode.Uri | undefined, panel: vscode.WebviewPanel) {
    this.needsRebuild = false;
    this.uri = uri;
    this.panel = panel;
    this.progressResolve = undefined;
    this.startedRenders = 0;
    this.renderSequence = 0;

    this.lockRender = false;
    this.lastRender = Date.now();
    this.lastRequest = Date.now();
    this.waitingForRendering = undefined;
    this.lastDotSource = undefined;
    this.timeoutForWaiting = undefined;
    this.timeoutForRendering = undefined;
    this.enableRenderLock = settings.extensionConfig().get("renderLock") as boolean;
    this.renderInterval = settings.extensionConfig().get("renderInterval") as number;
    this.debouncingInterval = settings.extensionConfig().get("debouncingInterval") as number;
    this.guardInterval = settings.extensionConfig().get("guardInterval") as number;

    const renderLockAdditionalTimeout = settings.extensionConfig().get("renderLockAdditionalTimeout") as number;
    const viewTransitionDelay = settings.extensionConfig().get("view.transitionDelay") as number;
    const viewTransitionaDuration = settings.extensionConfig().get("view.transitionDuration") as number;
    this.renderLockTimeout = (this.enableRenderLock && renderLockAdditionalTimeout >= 0)
      ? renderLockAdditionalTimeout + viewTransitionDelay + viewTransitionaDuration
      : 0;
    this.renderProgressTimeout = this.renderLockTimeout > 0 ? this.renderLockTimeout : 120000;

    this.initialized = false;
    this.renderOptions = settings.configuredGraphvizRenderOptions();
  }

  public reveal(displayColumn: vscode.ViewColumn, preserveFocus?: boolean) {
    this.panel.reveal(displayColumn, preserveFocus);
  }

  public setNeedsRebuild(needsRebuild: boolean) {
    this.needsRebuild = needsRebuild;
  }

  public getNeedsRebuild() {
    return this.needsRebuild;
  }

  public getPanel() {
    return this.panel;
  }

  public prepareForRefresh(dotSrc?: string) {
    log(`prepareForRefresh(uri=${this.uri?.toString() ?? "none"}, hasDot=${dotSrc !== undefined}, initialized=${this.initialized}, waiting=${this.waitingForRendering !== undefined}, last=${this.lastDotSource !== undefined})`);
    this.initialized = false;

    if (dotSrc !== undefined) {
      this.lastDotSource = dotSrc;
      this.waitingForRendering = dotSrc;
      return;
    }

    if (this.waitingForRendering === undefined && this.lastDotSource !== undefined) {
      this.waitingForRendering = this.lastDotSource;
    }
  }

  public getLatestDotSource() {
    return this.waitingForRendering ?? this.lastDotSource;
  }

  public getRenderOptions() {
    return this.renderOptions;
  }

  public updateRenderOptions(options: GraphvizRenderOptionsInput) {
    this.renderOptions = sanitizeGraphvizRenderOptions({
      ...this.renderOptions,
      ...options,
      dot: {
        ...this.renderOptions.dot,
        ...options.dot,
      },
      view: {
        ...this.renderOptions.view,
        ...options.view,
      },
    });
    log(`updateRenderOptions engine=${this.renderOptions.engine} dotPreset=${this.renderOptions.dot.densityPreset} viewMode=${this.renderOptions.view.mode}`);
    const latestDotSource = this.getLatestDotSource();
    if (latestDotSource !== undefined) {
      this.requestRender(latestDotSource);
    }
  }

  public prepareForWebviewReload(dotSrc?: string) {
    log(`prepareForWebviewReload(uri=${this.uri?.toString() ?? "none"}, hasDot=${dotSrc !== undefined}, started=${this.startedRenders}, locked=${this.lockRender}, hasProgress=${this.progressResolve !== undefined})`);
    this.prepareForRefresh(dotSrc);
    this.resetRenderStateAfterWebviewReload();
  }

  private resetRenderStateAfterWebviewReload() {
    if (this.timeoutForWaiting) {
      clearTimeout(this.timeoutForWaiting);
      this.timeoutForWaiting = undefined;
    }
    if (this.timeoutForRendering) {
      clearTimeout(this.timeoutForRendering);
      this.timeoutForRendering = undefined;
    }
    this.lockRender = false;
    this.startedRenders = 0;
    if (this.progressResolve) {
      this.progressResolve();
      this.progressResolve = undefined;
    }
  }

  // the following functions do not use any locking/synchronization mechanisms,
  // so it may behave weirdly in edge cases

  public requestRender(dotSrc: string) {
    const now = Date.now();
    const sinceLastRequest = now - this.lastRequest;
    const sinceLastRender = now - this.lastRender;
    this.lastRequest = now;
    this.lastDotSource = dotSrc;
    log(`requestRender(uri=${this.uri?.toString() ?? "none"}, chars=${dotSrc.length}, initialized=${this.initialized}, started=${this.startedRenders}, locked=${this.lockRender})`);

    // save the latest content
    this.waitingForRendering = dotSrc;

    if (!this.initialized) {
      log("requestRender queued because webview is not initialized");
      return;
    }

    // hardcoded:
    // why: to filter out double-events on-save on-change etc, while preserving
    // the ability to monitor fast-changing files etc.
    // what: it delays first render after a period of inactivity (this.guardInterval) has passed
    // how: this is effectively an anti-debounce, it will only pass-through
    // events that come fast enough after the last one,
    //      and delays all others
    const waitFilterFirst = this.guardInterval < sinceLastRequest ? this.guardInterval : 0;
    // will be >0 if there if debouncing is enabled
    const waitDebounce = this.debouncingInterval;
    // will be >0 if there is need to wait bcs. of inter-renderding interval settings
    const waitRenderInterval = this.renderInterval - sinceLastRender;

    const waitBeforeRendering = Math.max(waitFilterFirst, waitDebounce, waitRenderInterval);

    // schedule the last blocked request after the current rendering is
    // finished or when the interval elapses
    if (waitBeforeRendering > 0) {
      // schedule a timeout to render that content later
      // if timeout is already set, we might need to reset it,
      // because we are sharing one timeout for
      // 1) debouncing (**needs** to be delayed everytime),
      // 2) inter-rednering (does not need to be delayed)
      if (waitDebounce > 0 || !this.timeoutForWaiting) {
        if (this.timeoutForWaiting) {
          clearTimeout(this.timeoutForWaiting);
        }
        this.timeoutForWaiting = setTimeout(
          () => this.renderWaitingContent(),
          waitBeforeRendering,
        );
      }
      // scheduled, now return
      console.log(`requestRender() scheduling bcs interval, wait: ${waitBeforeRendering}`);
      log(`requestRender scheduled wait=${waitBeforeRendering}ms debounce=${waitDebounce} renderIntervalWait=${waitRenderInterval} guardWait=${waitFilterFirst}`);
      return;
    }

    console.log("requestRender() calling renderWaitingContent");
    log("requestRender calling renderWaitingContent immediately");
    this.renderWaitingContent();
  }

  // Renders content which has been put in the waiting quue
  private renderWaitingContent() {
    // clear the timeout and null it's handle, we are rendering any waiting content now!
    if (this.timeoutForWaiting) {
      console.log("renderWaitingContent() clearing existing timeout");
      log("renderWaitingContent clearing pending wait timeout");
      clearTimeout(this.timeoutForWaiting);
      this.timeoutForWaiting = undefined;
    }

    if (this.waitingForRendering !== undefined) {
      // if lock-on-active-rendering is enabled, and it is "locked",
      // return and wait to be called from onRenderFinished
      if (this.enableRenderLock && this.lockRender) {
        console.log("renderWaitingContent() with content, now is locked");
        log("renderWaitingContent deferred because render lock is active");
        return;
      }
      const dotSrc = this.waitingForRendering;
      this.waitingForRendering = undefined;
      console.log("renderWaitingContent() with content, calling renderNow");
      log(`renderWaitingContent rendering queued content chars=${dotSrc.length}`);
      this.renderNow(dotSrc);
    } else {
      console.log("renderWaitingContent() no content");
      log("renderWaitingContent no queued content");
    }
  }

  /**
     * Sends the DOT source to the rendering panel
     * @param dotSrc DOT source
     */
  private renderNow(dotSrc: string) {
    console.log("renderNow()");
    this.renderSequence += 1;
    const renderId = this.renderSequence;
    log(`renderNow#${renderId} start chars=${dotSrc.length} startedBefore=${this.startedRenders} lockedBefore=${this.lockRender} timeout=${this.renderProgressTimeout}`);
    this.lockRender = true;
    this.lastRender = Date.now();

    // Create the progress resolver before posting to the webview. Fast renders can
    // finish before postMessage returns, so creating progress afterwards can leave
    // the notification unresolved forever.
    this.startedRenders += 1;
    this.ensureProgress();

    if (this.renderProgressTimeout > 0) {
      this.timeoutForRendering = setTimeout(
        () => {
          console.log("unlocking rendering bcs. of timeout");
          log(`renderNow#${renderId} timeout after ${this.renderProgressTimeout}ms`);
          this.finishStartedRender(`timeout#${renderId}`);
          this.restartRender();
          vscode.window.showWarningMessage("Graphviz render lock timed out! Maybe change the settings.", "Settings").then((answer) => {
            if (answer === "Settings") {
              vscode.commands.executeCommand("workbench.action.openSettings", "graphviz-interactive-preview.renderLockAdditionalTimeout");
            }
          });
        },
        this.renderProgressTimeout,
      );
    }

    // Send the message to the renderer
    const preparedRender = prepareGraphvizRender(dotSrc, this.renderOptions);
    this.renderOptions = preparedRender.options;
    if (preparedRender.warning) {
      vscode.window.showWarningMessage(
        `Graphviz layout options could not be applied. Rendering the original DOT source instead. ${preparedRender.warning}`,
      );
    }

    log(`renderNow#${renderId} postMessage renderDot`);
    this.panel.webview.postMessage({
      command: "renderDot",
      value: dotSrc,
      render: {
        dotSrc: preparedRender.dotSource,
        engine: preparedRender.options.engine,
        options: preparedRender.options,
      },
      search: this.search,
      title: this.panel.title,
      uri: this.uri?.toString(),
    }).then((posted) => {
      log(`renderNow#${renderId} postMessage resolved posted=${posted}`);
      if (!posted) {
        console.log("renderNow() failed to post render message");
        this.finishStartedRender(`postMessageFalse#${renderId}`);
        this.restartRender();
      }
    }, (err) => {
      console.log(`renderNow() failed to post render message: ${err}`);
      log(`renderNow#${renderId} postMessage rejected err=${err}`);
      this.finishStartedRender(`postMessageRejected#${renderId}`);
      this.restartRender();
    });
  }

  private ensureProgress() {
    if (!this.progressResolve) {
      log(`ensureProgress creating progress started=${this.startedRenders}`);
      showLog();
      vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Rendering Graphviz View",
        cancellable: false,
      }, () => new Promise((resolve) => {
        log(`ensureProgress resolver ready started=${this.startedRenders}`);
        this.progressResolve = resolve;
        this.resolveProgressIfIdle();
      }));
    } else {
      log(`ensureProgress reusing progress started=${this.startedRenders}`);
    }
  }

  private resolveProgressIfIdle() {
    if (this.progressResolve && this.startedRenders === 0) {
      log("resolveProgressIfIdle resolving progress");
      this.progressResolve();
      this.progressResolve = undefined;
    }
  }

  private finishStartedRender(reason: string) {
    this.startedRenders = Math.max(0, this.startedRenders - 1);
    console.log(`started renders:${this.startedRenders}`);
    log(`finishStartedRender reason=${reason} started=${this.startedRenders}`);
    this.resolveProgressIfIdle();
  }

  // eslint-disable-next-line class-methods-use-this
  public handleMessage(message: {
    command: any; value?: {
      err: any; // save the latest content
      // save the latest content
      type: string;
      data: string;
    };
  }) {
    /**
         * Dev: handle messages emitted by the graphviz view
         */
    switch (message.command) {
    /*
                case 'onClick':
                   //do something
                    break;
                case 'onDblClick':
                    //do something
                    break;
                */
    default:
      console.warn(`Unexpected command: ${JSON.stringify(message)}`);
    }
  }

  /**
     * Restarts the renderWaiting function after the render lock has
     * timed out.
     */
  private restartRender() {
    log(`restartRender locked=${this.lockRender} waiting=${this.waitingForRendering !== undefined} started=${this.startedRenders}`);
    if (this.timeoutForRendering) {
      clearTimeout(this.timeoutForRendering);
      this.timeoutForRendering = undefined;
    }
    this.lockRender = false;
    this.renderWaitingContent();
  }

  /**
     * Callback from the WebviewPanel after a render has been finished
     * @param err
     */
  // eslint-disable-next-line no-undef
  public onRenderFinished(err?: string) {
    log(`onRenderFinished err=${err ?? "none"} started=${this.startedRenders} locked=${this.lockRender} waiting=${this.waitingForRendering !== undefined}`);
    diagnosticCollection.clear();
    if (err) {
      console.log(`rendering failed: ${err}`);

      const m = err.match(/syntax error in line (\d+)/);
      if (m) {
        const line = parseInt(m[1], 10) - 1;
        if (this.uri) {
          diagnosticCollection.set(this.uri, [
            new vscode.Diagnostic(
              new vscode.Range(
                new vscode.Position(line, 0),
                new vscode.Position(line, 65535),
              ),
              err,
            ),
          ]);
        }
      }
    }

    console.log(`Render duration: ${Date.now() - this.lastRender}`);

    this.finishStartedRender("onRenderFinished");
    this.restartRender();
  }

  /**
     * Called by the Webview after it has been loaded.
     */
  public onPageLoaded() {
    log(`onPageLoaded(uri=${this.uri?.toString() ?? "none"}) waiting=${this.waitingForRendering !== undefined} last=${this.lastDotSource !== undefined}`);
    this.resetRenderStateAfterWebviewReload();
    if (this.waitingForRendering === undefined && this.lastDotSource !== undefined) {
      this.waitingForRendering = this.lastDotSource;
    }
    this.initialized = true;
    log(`onPageLoaded postMessage setConfig uri=${this.uri?.toString() ?? "none"} waiting=${this.waitingForRendering !== undefined}`);
    this.panel.webview.postMessage({
      command: "setConfig",
      value: {
        transitionDelay: settings.extensionConfig().get("view.transitionDelay"),
        transitionaDuration: settings.extensionConfig().get("view.transitionDuration"),
        themeColors: settings.extensionConfig().get("view.themeColors"),
        renderOptions: this.renderOptions,
      },
    }).then((posted) => {
      log(`onPageLoaded setConfig posted=${posted} uri=${this.uri?.toString() ?? "none"}`);
    }, (err) => {
      log(`onPageLoaded setConfig rejected uri=${this.uri?.toString() ?? "none"} err=${err}`);
    });
    this.renderWaitingContent();
  }

  /**
     * Function which is called after disposing of the PreviewPanel
     * (typically after closing the tab)
     */
  public dispose() {
    log(`dispose(uri=${this.uri?.toString() ?? "none"}) started=${this.startedRenders} locked=${this.lockRender} hasProgress=${this.progressResolve !== undefined}`);
    // Resolve all remaining promises on disposal
    if (this.progressResolve) {
      this.progressResolve();
      this.progressResolve = undefined;
    }
    diagnosticCollection.clear();
  }
}
