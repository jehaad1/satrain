import {
  Children,
  cloneElement,
  type FocusEvent,
  isValidElement,
  type PointerEvent,
  type ReactElement,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { keyMoves } from "./key-moves.ts";
import { Overlay } from "./overlay.tsx";

/** Props of {@link Tooltip}. */
export interface TooltipProps {
  /** What the control does. Tooltips are supplementary: the control keeps its own accessible name. */
  readonly label: string;
  /** Keyboard hint shown next to the label ("Ctrl+B"). */
  readonly shortcut?: string | undefined;
  readonly placement?: "top" | "bottom";
  /** Hover delay in ms (default 500); keyboard focus shows it at once. */
  readonly delayMs?: number;
  /** The one element the tooltip describes. */
  readonly children: ReactElement<Record<string, unknown>>;
}

/** Quiet time after the pointer left before the tooltip hides: lets it reach the tooltip itself (WCAG 1.4.13). */
const LEAVE_MS = 120;

type Handler<E> = ((e: E) => void) | undefined;

/**
 * A tooltip that follows WCAG 1.4.13: shown on hover (after a delay) and on keyboard focus (`:focus-visible`),
 * **hoverable** (the pointer may move onto it), **dismissible** (`Esc`, a press or a click elsewhere) and persistent
 * while it is hovered or focused. It never shows for touch or pen, nor for a focus that a press or a closing menu gave.
 * It describes the control through `aria-describedby`, renders
 * in the overlay host (immune to clipping and transforms) and clones its single child: no wrapper element.
 *
 * @example
 * <Tooltip label="Bold" shortcut="Ctrl+B"><button type="button">B</button></Tooltip>
 * @since 0.1.0
 */
export function Tooltip({
  label,
  shortcut,
  placement = "top",
  delayMs = 500,
  children,
}: TooltipProps): React.JSX.Element {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = (): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  const keys = useRef<ReturnType<typeof keyMoves> | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `clear` only touches a ref
  useEffect(() => {
    keys.current = keyMoves(document);
    return () => {
      keys.current?.stop();
      clear();
    };
  }, []);
  const show = (el: HTMLElement, after: number): void => {
    clear();
    if (after === 0) setAnchor(el);
    else timer.current = setTimeout(() => setAnchor(el), after);
  };
  const hide = (after: number): void => {
    clear();
    if (after === 0) setAnchor(null);
    else timer.current = setTimeout(() => setAnchor(null), after);
  };

  const child = Children.only(children);
  if (!isValidElement(child)) return <>{children}</>;
  const own = child.props as {
    "aria-describedby"?: string;
    onPointerEnter?: Handler<PointerEvent<HTMLElement>>;
    onPointerLeave?: Handler<PointerEvent<HTMLElement>>;
    onPointerDown?: Handler<PointerEvent<HTMLElement>>;
    onFocus?: Handler<FocusEvent<HTMLElement>>;
    onBlur?: Handler<FocusEvent<HTMLElement>>;
  };
  const describedBy = [own["aria-describedby"], anchor ? id : undefined].filter(Boolean).join(" ");
  const trigger = cloneElement(child, {
    ...(describedBy ? { "aria-describedby": describedBy } : {}),
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      own.onPointerEnter?.(e);
      if (e.pointerType !== "touch" && e.pointerType !== "pen") show(e.currentTarget, delayMs);
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      own.onPointerLeave?.(e);
      hide(LEAVE_MS);
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      own.onPointerDown?.(e);
      hide(0);
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      own.onFocus?.(e);
      if (e.currentTarget.matches(":focus-visible") && keys.current?.led(e.currentTarget))
        show(e.currentTarget, 0);
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      own.onBlur?.(e);
      hide(0);
    },
  });
  return (
    <>
      {trigger}
      <Overlay
        anchor={anchor}
        open={anchor !== null}
        className="satrain-tooltip"
        role="tooltip"
        id={id}
        placement={placement}
        offset={6}
        onDismiss={() => hide(0)}
      >
        <span
          className="satrain-tooltip__body"
          onPointerEnter={clear}
          onPointerLeave={() => hide(LEAVE_MS)}
        >
          {label}
          {shortcut ? (
            <kbd className="satrain-tooltip__key" dir="ltr">
              {shortcut}
            </kbd>
          ) : null}
        </span>
      </Overlay>
    </>
  );
}
