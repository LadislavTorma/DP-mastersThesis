import { ToolGroupManager } from "@cornerstonejs/tools";
import type { Tool, ToolGroupInit } from "../DCMviewer/ToolTypes";
import type { SetToolBindingsType } from "@cornerstonejs/tools/types";

type ActiveToolListener = () => void;
const activeToolListeners = new Map<string, Set<ActiveToolListener>>();

function notifyActiveToolChanged(toolGroupId: string) {
  const listeners = activeToolListeners.get(toolGroupId);
  if (!listeners?.size) return;
  listeners.forEach((listener) => listener());
}

export function subscribeActiveToolChanges(
  toolGroupId: string,
  listener: ActiveToolListener
) {
  const existing = activeToolListeners.get(toolGroupId) ?? new Set<ActiveToolListener>();
  existing.add(listener);
  activeToolListeners.set(toolGroupId, existing);

  return () => {
    const bucket = activeToolListeners.get(toolGroupId);
    if (!bucket) return;
    bucket.delete(listener);
    if (!bucket.size) {
      activeToolListeners.delete(toolGroupId);
    }
  };
}

export function createToolGroup({ toolGroupId, tools }: ToolGroupInit, volumeId: string) {
  const existing = ToolGroupManager.getToolGroup(toolGroupId);
  if (existing) return existing;

  const toolGroup = ToolGroupManager.createToolGroup(toolGroupId);
  if (!toolGroup) return;

  tools.forEach((tool: Tool) => {
    if (tool.parentTool) {
      toolGroup.addTool(tool.parentTool, { volumeId, ...tool.options });
      toolGroup.addToolInstance(tool.key, tool.parentTool, tool.options);
    } else {
      toolGroup.addTool(tool.key, { volumeId, ...tool.options });
    }

    switch (tool.tooltype) {
      case "active":
        toolGroup.setToolActive(tool.key, tool.options as SetToolBindingsType);
        break;
      case "disabled":
        toolGroup.setToolDisabled(tool.key);
        break;
      case "passive":
        toolGroup.setToolPassive(tool.key);
        break;
      case "enabled":
        toolGroup.setToolEnabled(tool.key);
        break;
    }
  });

  return toolGroup;
}

export function activateTool(toolGroupId: string, toolKey: string) {
  const toolGroup = ToolGroupManager.getToolGroup(toolGroupId);
  if (!toolGroup) return;
  try {
    toolGroup.setActivePrimaryTool(toolKey);
    notifyActiveToolChanged(toolGroupId);
  } catch {
    // Tool may not exist in this tool group (e.g., Brush in STACK toolgroup).
  }
}

export function deactivateTool(toolGroupId: string, toolKey: string) {
  const toolGroup = ToolGroupManager.getToolGroup(toolGroupId);
  if (!toolGroup) return;

  const current = toolGroup.currentActivePrimaryToolName;
  const prev = toolGroup.prevActivePrimaryToolName;

  if (current === toolKey && prev) {
    toolGroup.setActivePrimaryTool(prev);
  }

  try {
    toolGroup.setToolPassive(toolKey);
    notifyActiveToolChanged(toolGroupId);
  } catch {
    // ignore
  }
}

export function isToolActive(toolGroupId: string, toolKey: string): boolean {
  const toolGroup = ToolGroupManager.getToolGroup(toolGroupId);
  if (!toolGroup) return false;

  try {
    const inst = toolGroup.getToolInstance(toolKey);
    return inst?.mode === "Active";
  } catch {
    return false;
  }
}
