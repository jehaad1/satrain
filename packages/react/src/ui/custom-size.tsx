import { type FormEvent, useEffect, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useActiveState } from "../hooks/use-editor-state.ts";
import { Popover } from "./popover.tsx";
import { Button } from "./primitives.tsx";
import { isCustomSize } from "./style-choices.ts";

/** The field for a size of one's own: opened from a list, applied to the words that were selected then. */
export function useCustomSize(anchor: () => Element | null): {
  readonly ask: () => void;
  readonly field: React.JSX.Element;
} {
  const { editor } = useEditorContext();
  const current = useActiveState().textStyle.size ?? "";
  const [open, setOpen] = useState(false);
  const range = useRef({ from: 0, to: 0 });
  return {
    ask: () => {
      const { from, to } = editor.selection.get();
      range.current = { from, to }; // focus leaves the editor while the field is used
      setOpen(true);
    },
    field: (
      <CustomSize
        open={open}
        anchor={anchor()}
        initial={isCustomSize(current) ? Number.parseFloat(current) : null}
        onApply={(px) => {
          const size = `${px}px`;
          if (!editor.can().setFontSize({ size })) return false;
          editor.selection.set(range.current.from, range.current.to);
          editor.focus();
          editor.commands.setFontSize({ size });
          setOpen(false);
          return true;
        }}
        onClose={(reason) => {
          setOpen(false);
          if (reason !== "outside") editor.focus();
        }}
      />
    ),
  };
}

/** A pixel-size field in a small popover (the sizes between the scale tokens); the editor decides what is valid. */
function CustomSize({
  open,
  anchor,
  initial,
  onApply,
  onClose,
}: {
  readonly open: boolean;
  readonly anchor: Element | null;
  readonly initial: number | null;
  readonly onApply: (px: number) => boolean;
  readonly onClose: (reason?: string) => void;
}): React.JSX.Element | null {
  const { editor, memory } = useEditorContext();
  const t = editor.t;
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (open) {
      setValue(memory?.drafts.get("size") ?? (initial === null ? "" : String(initial)));
      setInvalid(false);
    }
  }, [open, initial, memory]);
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const px = Number(value.replace(",", "."));
    if (!Number.isFinite(px) || px <= 0 || !onApply(px)) setInvalid(true);
    else memory?.drafts.delete("size");
  };
  return (
    <Popover
      open={open}
      anchor={anchor}
      onDismiss={onClose}
      placement="bottom-start"
      label={t.t("style.customSize")}
    >
      <form className="satrain-field" onSubmit={submit} noValidate>
        <div className="satrain-row">
          <input
            className="satrain-input"
            type="text"
            inputMode="decimal"
            dir="ltr"
            autoComplete="off"
            aria-label={t.t("style.customSizeLabel")}
            aria-invalid={invalid}
            aria-describedby={invalid ? "satrain-size-error" : undefined}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              memory?.drafts.set("size", e.target.value);
              setInvalid(false);
            }}
          />
          <Button type="submit" variant="primary">
            {t.t("common.confirm")}
          </Button>
        </div>
        {invalid ? (
          <div id="satrain-size-error" className="satrain-field-error" role="alert">
            {t.t("style.customSizeInvalid")}
          </div>
        ) : null}
      </form>
    </Popover>
  );
}
