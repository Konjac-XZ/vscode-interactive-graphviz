import * as vscode from "vscode";

const outputChannel = vscode.window.createOutputChannel("Graphviz Interactive Preview");

function timestamp() {
  return new Date().toISOString();
}

export function log(message: string) {
  outputChannel.appendLine(`[${timestamp()}] ${message}`);
}

export function showLog() {
  outputChannel.show(true);
}

export function disposeLog() {
  outputChannel.dispose();
}
