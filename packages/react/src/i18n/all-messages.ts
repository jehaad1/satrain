import type { Translator } from "@satrain/core";
import { hasAllMessages } from "./has-all.ts";
import { MORE_MESSAGES } from "./more.ts";

/**
 * For a part that a host may use without any lazy part: its words are there from the start. Lazy parts do not need it,
 * they wait for the words (`lazyPart`). Checked by `npm run lint:scripts` (first-messages).
 */
export function withAllMessages(t: Translator): Translator {
  if (!hasAllMessages(t)) t.extend(MORE_MESSAGES);
  return t;
}
