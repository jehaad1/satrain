import type { EditorProps } from "./editor.tsx";

/**
 * What stands in for the editor in a browser, should something in it have to wait: its place on the page. The readable
 * document comes from the server (`editor-before.tsx`) and stays on the page until the editor is there.
 */
export function EditorBefore({ preset = "blocks" }: EditorProps): React.JSX.Element {
  return <div className="satrain-editor" data-preset={preset} data-frame="none" />;
}
