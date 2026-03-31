import { activateTool, isToolActive } from "../../viewer/DCMviewer/ToolService";
import type { ToolButton } from "./toolbarPrimitives";
import { toolbarBtnActive, toolbarBtnBase } from "./toolbarPrimitives";
import { useActiveToolSync } from "./useActiveToolSync";

export default function ToolButtonsColumn({
  toolGroupId,
  tools,
  disabled = false,
}: {
  toolGroupId: string;
  tools: ToolButton[];
  disabled?: boolean;
}) {
  useActiveToolSync(toolGroupId);

  return (
    <>
      {tools.map(({ key, label, Icon }) => {
        const active = isToolActive(toolGroupId, key);
        return (
          <button
            key={key}
            type="button"
            title={disabled ? "Start the task to enable tools" : label}
            className={
              (active ? toolbarBtnActive : toolbarBtnBase) +
              (disabled ? " opacity-40 cursor-not-allowed" : "")
            }
            onClick={() => {
              if (disabled) return;
              activateTool(toolGroupId, key);
            }}
            disabled={disabled}
            aria-pressed={active}
            aria-label={label}
          >
            <Icon className="h-4 w-4" />
          </button>
        );
      })}
    </>
  );
}