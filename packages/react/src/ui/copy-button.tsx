import { useEffect, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { Icon } from "./icon.tsx";

/** Props of {@link CopyButton}. */
export interface CopyButtonProps {
  /** Asked for when it is pressed. */
  readonly text: () => string;
  /** What it is called, and what it says when that is done. */
  readonly label: string;
  readonly done: string;
}

/** Copies, and says so in its own place: the two sheets become a tick for a moment. */
export function CopyButton({ text, label, done }: CopyButtonProps): React.JSX.Element {
  const { editor, announce } = useEditorContext();
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (words: string): void => {
    setSaid(words);
    announce(words);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), words === done ? 1600 : 5000);
  };
  const copy = async (): Promise<void> => {
    if (editor.policy.check({ action: "copy", detail: "text" }) !== true)
      return say(editor.t.tx("copy.denied"));
    try {
      await navigator.clipboard.writeText(text());
    } catch {
      return say(editor.t.tx("copy.failed"));
    }
    say(done);
  };
  const failed = said !== null && said !== done;
  return (
    <button
      type="button"
      className="satrain-btn satrain-copy"
      data-variant="ghost"
      data-icon-only=""
      data-done={said === done || undefined}
      data-failed={failed || undefined}
      aria-label={said ?? label}
      data-tip={said ?? label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void copy()}
    >
      <Icon name="copy" />
      <Icon name={failed ? "x" : "check"} />
    </button>
  );
}
