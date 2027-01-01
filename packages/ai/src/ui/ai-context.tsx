import { createContext, useContext } from "react";

/** What UI parts can ask of the surrounding `<AIAssistant>`. */
export interface AIAssistantControls {
  /** Open the AI actions menu at the selection (`Mod-j`). */
  openMenu(): void;
  /** Open the agent panel (`Mod-Shift-j`). */
  openAgent(): void;
  /** Whether the agent is offered. */
  readonly agentEnabled: boolean;
  /**
   * Whether the AI menu, or what it led to (a question, an answer), is open.
   *
   * @since 0.1.0
   */
  readonly open?: boolean;
}

/** React context of {@link AIAssistantControls}. */
export const AIAssistantContext: React.Context<AIAssistantControls | null> =
  createContext<AIAssistantControls | null>(null);

/**
 * The controls of the nearest `<AIAssistant>`; throws outside one.
 * @example
 * ```tsx
 * import { useAI } from "@satrain/ai";
 *
 * export const Ask = () => <button type="button" onClick={useAI().openMenu}>Ask AI</button>;
 * ```
 */
export function useAI(): AIAssistantControls {
  const ctx = useContext(AIAssistantContext);
  if (!ctx) throw new Error("useAI() needs an <AIAssistant> above it.");
  return ctx;
}
