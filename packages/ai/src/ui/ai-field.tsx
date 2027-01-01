import { Icon } from "@satrain/react";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import { ActionIcon } from "./action-icon.tsx";

/** The drawings of the round button: send upward, and stop. */

/** Props of {@link AIField}. */
export interface AIFieldProps {
  /** The name of the field for screen readers. */
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSend: () => void;
  readonly sendLabel: string;
  /** Something runs: the button stops it. */
  readonly onStop?: (() => void) | undefined;
  readonly stopLabel?: string;
  /** What stands before the words (default: the sparkles). */
  readonly lead?: ReactNode;
  /** The panel gives it the focus when it opens. */
  readonly first?: boolean;
  readonly fieldRef?: Ref<HTMLTextAreaElement>;
  /** Keys before `Enter` sends; prevent the default to keep one. */
  readonly onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  /** The list under the field, and its marked row. */
  readonly list?: { readonly id: string; readonly active: string | undefined };
}

/**
 * Where a person tells the AI something: one line that grows with the words, `Enter` sends, `Shift-Enter` makes a new
 * line, and one round button that is there when there is something to send and turns into "stop" while the AI writes.
 */
export function AIField({
  label,
  placeholder,
  value,
  onChange,
  onSend,
  sendLabel,
  onStop,
  stopLabel,
  lead,
  first,
  fieldRef,
  onKeyDown,
  list,
}: AIFieldProps): React.JSX.Element {
  const ready = value.trim() !== "";
  return (
    <div className="satrain-ai-field">
      <span className="satrain-ai-field__lead" data-busy={onStop ? "" : undefined}>
        {lead ?? <Icon name="sparkles" />}
      </span>
      {/* The words are drawn a second time, unseen, behind the field: the taller of both is the height of the row. */}
      <span className="satrain-ai-field__grow" data-words={`${value} `}>
        <textarea
          ref={fieldRef}
          rows={1}
          // Empty, it reads as the page does: the placeholder is in the language of the panel.
          {...(value === "" ? {} : { dir: "auto" })}
          aria-label={label}
          placeholder={placeholder}
          value={value}
          enterKeyHint="send"
          {...(first ? { "data-first": "" } : {})}
          {...(list
            ? {
                "aria-controls": list.id,
                "aria-autocomplete": "list",
                "aria-activedescendant": list.active,
              }
            : {})}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return; // the Enter of an input method picks a word
            onKeyDown?.(e);
            if (e.defaultPrevented || e.key !== "Enter" || e.shiftKey) return;
            e.preventDefault();
            if (ready && !onStop) onSend();
          }}
        />
      </span>
      <button
        type="button"
        className="satrain-ai-send"
        data-shown={onStop || ready ? "" : undefined}
        data-stop={onStop ? "" : undefined}
        aria-label={onStop ? stopLabel : sendLabel}
        data-tip={onStop ? stopLabel : sendLabel}
        disabled={!onStop && !ready}
        onClick={onStop ?? onSend}
      >
        <ActionIcon id={onStop ? "stop" : "send"} />
      </button>
    </div>
  );
}
