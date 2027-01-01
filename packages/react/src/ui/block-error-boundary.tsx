import type { SatrainEditor } from "@satrain/core";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { withAllMessages } from "../i18n/all-messages.ts";

/** Props of {@link BlockErrorBoundary}. */
export interface BlockErrorBoundaryProps {
  readonly children: ReactNode;
  readonly editor: SatrainEditor;
  /** The block's own data (attributes), offered through "Copy block data" so nothing is lost. */
  readonly data: () => unknown;
}

interface State {
  readonly error: Error | null;
}

/**
 * One failing block must not take the editor down (EC-RCT-04): a React-rendered block (database, nested editor) that
 * throws is replaced by a small notice with a button that copies its raw data; the rest of the document keeps working
 * and the host's `onError` is told. The block's document node is untouched, so reloading restores it.
 */
export class BlockErrorBoundary extends Component<BlockErrorBoundaryProps, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    this.props.editor.diagnostics.report(error);
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    const { editor, data } = this.props;
    const t = withAllMessages(editor.t);
    const copy = (): void => {
      let text = "";
      try {
        text = JSON.stringify(data(), null, 2);
      } catch {
        return; // unserializable data: nothing sensible to copy
      }
      void globalThis.navigator?.clipboard?.writeText(text).catch(() => undefined);
    };
    return (
      <div role="alert" className="satrain-block-error" contentEditable={false}>
        <span>{t.t("block.failed")}</span>
        <button type="button" className="satrain-btn" data-variant="outline" onClick={copy}>
          {t.t("block.copyData")}
        </button>
      </div>
    );
  }
}
