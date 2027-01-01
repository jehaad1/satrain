import { memo, type RefObject } from "react";
import type { Field, Row } from "../../model.ts";
import { Card } from "../card.tsx";
import { type CardKeys, onCardKey } from "./keys.ts";

/** What the cards of a board call. Read when something happens, so new functions draw no card again. */
export interface CardActs {
  readonly keys: CardKeys;
  readonly focus: (id: string) => void;
  readonly edit: (id: string | null) => void;
  readonly press: (id: string, from: string | null, e: React.PointerEvent<HTMLElement>) => void;
  readonly open: (id: string) => void;
}

/** A card of the board. Drawn again only when something in it changed: a drag over a full board moves cards, no more. */
export const BoardCard: React.NamedExoticComponent<{
  readonly row: Row;
  readonly from: string | null;
  readonly title: Field | undefined;
  readonly fields: readonly Field[];
  readonly cover: string | null;
  readonly focused: boolean;
  readonly editing: boolean;
  readonly acts: RefObject<CardActs>;
}> = memo(function BoardCard({ row, from, title, fields, cover, focused, editing, acts }) {
  return (
    <Card
      row={row}
      title={title}
      fields={fields}
      cover={cover}
      focused={focused}
      editingTitle={editing}
      onFocusCard={() => acts.current.focus(row.id)}
      onEditTitle={(on) => acts.current.edit(on ? row.id : null)}
      onPointerDown={(e) => acts.current.press(row.id, from, e)}
      onKeyDown={(e) => onCardKey(e, row, from, acts.current.keys)}
      onOpen={() => acts.current.open(row.id)}
      onMenu={(anchor) => acts.current.keys.menu(row, from, anchor)}
    />
  );
});
