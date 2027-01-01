import type { SatrainEditor } from "@satrain/core";
import { type FormEvent, useState } from "react";
import { Popover } from "./popover.tsx";
import { Button } from "./primitives.tsx";

/** Alternative text in a sheet of its own: the docked bar has no room for a field, and the keyboard would cover one there. */
export function AltSheet({
  editor,
  anchor,
  value,
  decorative,
  onDecorative,
  onClose,
}: {
  readonly editor: SatrainEditor;
  readonly anchor: HTMLElement;
  readonly value: string;
  readonly decorative: boolean;
  readonly onDecorative: () => void;
  readonly onClose: (alt?: string) => void;
}): React.JSX.Element {
  const [alt, setAlt] = useState(value);
  const save = (e: FormEvent): void => {
    e.preventDefault();
    onClose(alt);
  };
  const label = editor.t.t("media.alt");
  return (
    // What is typed is written when the sheet is left; only Escape takes it back.
    <Popover
      open
      anchor={anchor}
      label={label}
      onDismiss={(reason) => onClose(reason === "escape" ? undefined : alt)}
    >
      <form className="satrain-field" onSubmit={save} noValidate>
        <div className="satrain-row">
          <input
            className="satrain-input"
            aria-label={label}
            placeholder={label}
            dir="auto"
            enterKeyHint="done"
            value={alt}
            // biome-ignore lint/a11y/noAutofocus: the user just asked to edit the alternative text
            autoFocus
            onChange={(e) => setAlt(e.target.value)}
          />
        </div>
        <div className="satrain-row">
          <Button variant="ghost" aria-pressed={decorative} onClick={onDecorative}>
            {editor.t.t("media.decorative")}
          </Button>
          <Button type="submit" variant="primary">
            {editor.t.t("common.confirm")}
          </Button>
        </div>
      </form>
    </Popover>
  );
}
