import { type ReactNode, useRef, useState } from "react";
import { Icon } from "../ui/icon.tsx";
import { Overlay } from "../ui/overlay.tsx";
import { Tooltip } from "../ui/tooltip.tsx";

/** The way to the history where it does not fit beside the words: a button in the corner of the page, a sheet on a phone. */
export function HistoryButton({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Tooltip label={label}>
        <button
          ref={button}
          type="button"
          className="satrain-page-button satrain-history-button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((now) => !now)}
        >
          <Icon name="history" />
          <span className="satrain-sr-only">{label}</span>
        </button>
      </Tooltip>
      <Overlay
        open={open}
        anchor={button.current}
        className="satrain-popover satrain-versions satrain-versions-pop"
        role="dialog"
        label={label}
        placement="bottom-end"
        offset={6}
        sheet
        manageFocus
        onDismiss={() => setOpen(false)}
      >
        {/* Opened to read: the caret in the field for a name would bring up a keyboard over the list. */}
        <div className="satrain-versions__start" tabIndex={-1} data-first="">
          {children}
        </div>
      </Overlay>
    </>
  );
}
