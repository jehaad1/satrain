import type { DatabaseBlocks, DatabaseBlocksProps } from "@satrain/database";
import { useEditorContext } from "@satrain/react/plain";
import { useEffect, useState } from "react";

/**
 * Databases from the app's own store, or none (`off`). `<Editor>` has databases of its own, kept in the document and
 * fetched when the first one is needed; they stand back for these.
 */
export function Databases({
  off = false,
  ...props
}: DatabaseBlocksProps & { readonly off?: boolean }): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const { databases } = editor;
  const [Blocks, setBlocks] = useState<typeof DatabaseBlocks | null>(null);
  useEffect(() => databases.take(), [databases]);
  useEffect(() => {
    if (off || Blocks) return;
    let on = true;
    const fetch = (): void => {
      import("@satrain/database").then(
        (m) => {
          if (on) setBlocks(() => m.DatabaseBlocks);
        },
        (error: unknown) => editor.diagnostics.report(error),
      );
    };
    fetch();
    // Without a network the block shows its name, and is filled when the network is back.
    window.addEventListener("online", fetch);
    return () => {
      on = false;
      window.removeEventListener("online", fetch);
    };
  }, [off, Blocks, editor]);
  return Blocks && !off ? <Blocks {...props} /> : null;
}
