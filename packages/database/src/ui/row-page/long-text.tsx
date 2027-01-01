import { useEffect, useState } from "react";
import { useFocusOnMount } from "../hooks.ts";

/**
 * A text that is always ready to type in and grows with what it holds. Enter and leaving it save, Shift+Enter starts a
 * new line, `Esc` takes the change back (and only then closes what it is in).
 */
export function LongText({
  value,
  label,
  placeholder,
  className,
  readOnly,
  start = false,
  onSave,
  onDone,
}: {
  readonly value: string;
  readonly label: string;
  readonly placeholder: string;
  readonly className: string;
  readonly readOnly: boolean;
  /** Ready to be typed in at once. */
  readonly start?: boolean;
  readonly onSave: (next: string) => void;
  /** Enter is the end of it: the text is saved, and what it is in closes. */
  readonly onDone?: () => void;
}): React.JSX.Element {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const [field, setField] = useState<HTMLTextAreaElement | null>(null);
  useFocusOnMount(field, start);
  return (
    // The copy behind the field gives it its height: no measuring, and no jump between typing and saving.
    <div
      className={`satrain-db-grow ${className}`}
      data-value={`${draft || placeholder} `}
      dir="auto"
    >
      <textarea
        ref={setField}
        rows={1}
        dir="auto"
        value={draft}
        readOnly={readOnly}
        aria-label={label}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== value) onSave(draft);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (onDone) {
              e.currentTarget.blur(); // saved by leaving it
              onDone();
              return;
            }
            // Saved by leaving it; the focus stays in the page, so that its keys go on working.
            e.currentTarget.closest<HTMLElement>(".satrain-db-page__in")?.focus();
          } else if (e.key === "Escape" && draft !== value) {
            e.preventDefault();
            e.stopPropagation();
            setDraft(value);
          }
        }}
      />
    </div>
  );
}
