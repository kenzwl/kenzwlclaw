import { isPlainObject } from "../utils.js";
import { normalizeToolName } from "./tool-policy.js";
import type { AnyAgentTool } from "./tools/common.js";

export const CODE_MODE_EXEC_TOOL_NAME = "exec";
export const CODE_MODE_WAIT_TOOL_NAME = "wait";

const codeModeControlTools = new WeakSet<AnyAgentTool>();

export function markCodeModeControlTool<T extends AnyAgentTool>(tool: T): T {
  codeModeControlTools.add(tool);
  return tool;
}

export function isCodeModeControlTool(tool: AnyAgentTool): boolean {
  return codeModeControlTools.has(tool);
}

function isCodeModeExecTool(tool: AnyAgentTool): boolean {
  return isCodeModeControlTool(tool) && normalizeToolName(tool.name) === CODE_MODE_EXEC_TOOL_NAME;
}

export function normalizeCodeModeExecBeforeHookParams(params: {
  tool: AnyAgentTool;
  params: unknown;
}): unknown {
  if (!isCodeModeExecTool(params.tool) || !isPlainObject(params.params)) {
    return params.params;
  }
  const code = params.params.code;
  const command = params.params.command;
  if (typeof code === "string" && typeof command !== "string") {
    return { ...params.params, command: params.params.code };
  }
  if (typeof command === "string" && typeof code !== "string") {
    return { ...params.params, code: params.params.command };
  }
  return params.params;
}

export function reconcileCodeModeExecBeforeHookParams(params: {
  tool: AnyAgentTool;
  originalParams: unknown;
  hookParams: unknown;
  adjustedParams: unknown;
}): unknown {
  if (
    !isCodeModeExecTool(params.tool) ||
    !isPlainObject(params.originalParams) ||
    !isPlainObject(params.hookParams) ||
    !isPlainObject(params.adjustedParams)
  ) {
    return params.adjustedParams;
  }
  const originalHasCode = typeof params.originalParams.code === "string";
  const originalHasCommand = typeof params.originalParams.command === "string";
  if (originalHasCode === originalHasCommand) {
    return params.adjustedParams;
  }
  const sourceKey = originalHasCode ? "code" : "command";
  const syntheticKey = originalHasCode ? "command" : "code";
  const originalSource = params.originalParams[sourceKey];
  if (
    typeof originalSource !== "string" ||
    params.hookParams[sourceKey] !== originalSource ||
    params.hookParams[syntheticKey] !== originalSource
  ) {
    return params.adjustedParams;
  }
  const adjustedSource = params.adjustedParams[sourceKey];
  const adjustedSynthetic = params.adjustedParams[syntheticKey];
  if (
    typeof adjustedSynthetic === "string" &&
    adjustedSynthetic !== originalSource &&
    (adjustedSource === originalSource || !Object.hasOwn(params.adjustedParams, sourceKey))
  ) {
    return { ...params.adjustedParams, [sourceKey]: adjustedSynthetic };
  }
  if (
    typeof adjustedSource === "string" &&
    adjustedSource !== originalSource &&
    (adjustedSynthetic === originalSource || !Object.hasOwn(params.adjustedParams, syntheticKey))
  ) {
    return { ...params.adjustedParams, [syntheticKey]: adjustedSource };
  }
  return params.adjustedParams;
}
