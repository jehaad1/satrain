import type { SatrainEditor } from "@satrain/core";
import { type AIAction, ONLY_OUTPUT } from "./actions.ts";
import { buildContext } from "./context.ts";
import { asData, CARET } from "./framing.ts";
import type { AIKnowledge } from "./knowledge.ts";
import { resolveKnowledge } from "./knowledge.ts";
import type { AIMessage } from "./protocol.ts";
import { structuredRule } from "./structured.ts";
import type { AITarget } from "./target.ts";

/** What came after the first answer: a wish, or a complaint about its form. */
export interface FollowUp {
  readonly about: string;
  readonly say: string;
}

/** Everything the messages of one menu request are made of. */
export interface MenuRequest {
  readonly editor: SatrainEditor;
  readonly action: AIAction;
  readonly output: AIAction["output"];
  readonly target: AITarget;
  readonly params: Readonly<Record<string, string>>;
  readonly prompt: string;
  readonly knowledge: AIKnowledge;
  readonly budgetTokens?: number;
}

/** Where the answer goes decides what it may look like. */
function rules({ action, output, target }: MenuRequest): string {
  const { read, language } = target;
  const out: string[] = [];
  if (action.schema) out.push(structuredRule(action.schema));
  else if (read?.shape === "code" && output === "replace")
    out.push(
      `The selection is ${language ? `${language} ` : ""}code. Answer with ONLY the code that takes its place: no fence, no explanation.`,
    );
  else if (output === "panel")
    out.push(
      "Your answer is shown beside the page and not written into it. Answer in Markdown, short and clear.",
    );
  else {
    if (output === "insert")
      out.push(
        read
          ? "Your answer goes into the page right below the selection, which stays as it is."
          : `Your answer goes into the page right where ${CARET} stands. Do not repeat what the page already says.`,
      );
    else if (read?.shape === "inline")
      out.push(
        "Your answer takes the place of the selection, which is part of one line. Answer with words for that place; use several blocks (a list, a heading) only when the task asks for them.",
      );
    else
      out.push(
        "Your answer takes the place of the selection. Keep its headings, lists, links and formatting unless the task says otherwise.",
      );
    out.push(ONLY_OUTPUT);
  }
  if (target.kept.length > 0)
    out.push(
      "A mark like ⟦1: name⟧ stands for something in the page that is not text (a person, a picture). Copy each one exactly as it is to where it belongs in your answer.",
    );
  return out.join("\n");
}

/** The conversation for one action: the page and what is selected as data, then the task, then what may come back. */
export async function menuMessages(
  request: MenuRequest,
  followUps: readonly FollowUp[],
): Promise<readonly AIMessage[]> {
  const { editor, action, target } = request;
  const selection = asData(target.markdown);
  const known = await resolveKnowledge(request.knowledge, {
    editor,
    feature: "menu",
    action: action.id,
    selection,
  });
  const page = buildContext(editor, {
    feature: "menu",
    markers: "caret",
    instructions: known.instructions,
    ...(request.budgetTokens ? { budgetTokens: request.budgetTokens } : {}),
  });
  const task = action.prompt({
    selection,
    params: request.params,
    userPrompt: request.prompt,
  });
  const content = [
    page.document,
    known.context,
    target.read ? `<selection>\n${selection}\n</selection>` : "",
    `Task: ${task}`,
    rules(request),
  ];
  return [
    { role: "system", content: page.system },
    { role: "user", content: content.filter(Boolean).join("\n\n") },
    ...followUps.flatMap(({ about, say }): AIMessage[] => [
      { role: "assistant", content: editor.policy.redact(about, "ai") },
      { role: "user", content: say },
    ]),
  ];
}
