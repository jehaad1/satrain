import { type SatrainEditor, SatrainError } from "@satrain/core";

/** Host veto before any request leaves the editor (`hooks.beforeAI`). */
export type BeforeAI = (info: {
  readonly feature: "ghost" | "menu" | "agent";
  readonly action?: string;
}) => boolean | Promise<boolean>;

/**
 * Compliance gate shared by every AI entry point: the host policy (`action: "ai"`) and the optional `beforeAI` hook can
 * refuse. Returns the error to surface, or `null` when the request may go on. Never contains document content.
 */
export async function gateAI(
  editor: SatrainEditor,
  info: { readonly feature: "ghost" | "menu" | "agent"; readonly action?: string },
  beforeAI?: BeforeAI,
): Promise<SatrainError | null> {
  const decision = editor.policy.check({ action: "ai", detail: info.feature });
  if (decision !== true)
    return new SatrainError("E_POLICY", decision.deny, { action: "ai", feature: info.feature });
  if (beforeAI && (await beforeAI(info)) === false)
    return new SatrainError("E_POLICY", "AI is disabled for this content.", {
      action: "ai",
      feature: info.feature,
    });
  return null;
}
