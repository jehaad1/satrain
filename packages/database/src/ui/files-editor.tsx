import { formatBytes, isAllowedUrl } from "@satrain/core";
import { Icon, IconButton } from "@satrain/react";
import { useRef, useState, useSyncExternalStore } from "react";
import type { Field, FileRef, Row } from "../model.ts";
import { fileUrl } from "../view/file-url.ts";
import { saveInView } from "../view/saves.ts";
import { AddButton } from "./add-button.tsx";
import { useDatabaseUI } from "./context.tsx";
import { FileThumb } from "./file-thumb.tsx";
import { useFocusOnMount } from "./hooks.ts";
import { Panel } from "./panel.tsx";
import { filesOf } from "./use-attach.ts";

/** The name in an address: its last part, or its host. */
function nameOf(url: string): string {
  const { pathname, hostname } = new URL(url);
  const last = pathname.split("/").filter(Boolean).at(-1);
  try {
    return last ? decodeURIComponent(last) : hostname;
  } catch {
    return last ?? hostname;
  }
}

/** Files dropped on, or pasted into, an element. */
export const filesFrom = (data: DataTransfer | null): readonly File[] =>
  data ? [...data.files] : [];

/**
 * The files of a cell: open, add (picked, dropped, pasted, or by an address) and remove. Every change is saved at once
 * and is one step to undo; what is still being sent shows how far it is.
 */
export function FilesEditor({
  field,
  row,
  anchor,
  onClose,
}: {
  readonly field: Field;
  readonly row: Row;
  readonly anchor: HTMLElement | null;
  readonly onClose: () => void;
}): React.JSX.Element {
  const { t, ctx, dir, attach, history, editor } = useDatabaseUI();
  const files = filesOf(row.values[field.id]);
  const pending = attach.pending(row.id, field.id);
  const records = useSyncExternalStore(
    (cb) => editor.on("upload", cb),
    () => editor.uploads.list(),
    () => editor.uploads.list(),
  );
  const input = useRef<HTMLInputElement>(null);
  const [first, setFirst] = useState<HTMLElement | null>(null);
  const [url, setUrl] = useState("");
  const [over, setOver] = useState(false);
  useFocusOnMount(first, true);
  const save = (next: readonly FileRef[]): void =>
    saveInView(history.updateRow(row, { [field.id]: next.length > 0 ? next : null }));
  const take = (list: readonly File[]): void => attach.add(row, field, list);
  const link = (): void => {
    const s = url.trim();
    const full = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
    if (s === "" || !URL.canParse(full) || !isAllowedUrl(full, { allowRelative: false })) return;
    save([...files, { name: nameOf(full), url: full }]);
    setUrl("");
  };
  return (
    <Panel anchor={anchor} dir={dir} label={field.name} onDismiss={onClose}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: files can be dropped anywhere on it; the button does the same */}
      <div
        className="satrain-db-files"
        data-over={over ? "" : undefined}
        onDragOver={(e) => {
          if (!attach.enabled || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          if (!attach.enabled) return;
          e.preventDefault();
          e.stopPropagation();
          take(filesFrom(e.dataTransfer));
        }}
        onPaste={(e) => {
          const pasted = filesFrom(e.clipboardData);
          if (pasted.length === 0 || !attach.enabled) return;
          e.preventDefault();
          e.stopPropagation();
          take(pasted);
        }}
      >
        {files.length + pending.length > 0 ? (
          <ul className="satrain-db-files__list">
            {files.map((f, i) => (
              <li key={`${f.url.slice(-64)}:${f.name}`} className="satrain-db-files__one">
                <a
                  className="satrain-db-files__open"
                  href={fileUrl(f.url) ?? undefined}
                  {...(f.url.startsWith("data:")
                    ? { download: f.name }
                    : { target: "_blank", rel: "noopener noreferrer" })}
                  onClick={(e) => editor.uploads.follow(e, e.currentTarget, "file")}
                >
                  <FileThumb file={f} />
                  <bdi className="satrain-db-files__name">{f.name}</bdi>
                  {f.size ? (
                    <span className="satrain-db-files__size">
                      {formatBytes(f.size, ctx.locale)}
                    </span>
                  ) : null}
                </a>
                <IconButton
                  icon="x"
                  label={t("database.files.remove", { name: f.name })}
                  onClick={() => save(files.filter((_, k) => k !== i))}
                />
              </li>
            ))}
            {pending.map((p) => {
              const record = records.find((r) => r.id === p.uploadId);
              const failed = record?.status === "failed";
              return (
                <li
                  key={p.uploadId}
                  className="satrain-db-files__one"
                  data-failed={failed ? "" : undefined}
                >
                  <span className="satrain-db-files__open">
                    <Icon name="upload" />
                    <bdi className="satrain-db-files__name">{p.name}</bdi>
                    {failed ? (
                      <span className="satrain-db-files__size">{t("upload.error")}</span>
                    ) : (
                      <progress
                        max={record?.total || 1}
                        value={record?.loaded ?? 0}
                        aria-label={`${t("upload.uploading")} ${p.name}`}
                      />
                    )}
                  </span>
                  {failed ? (
                    <IconButton
                      icon="refresh"
                      label={t("upload.retry")}
                      onClick={() => editor.uploads.retry(p.uploadId)}
                    />
                  ) : null}
                  <IconButton
                    icon="x"
                    label={t("upload.cancel")}
                    onClick={() => attach.drop(p.uploadId)}
                  />
                </li>
              );
            })}
          </ul>
        ) : null}
        {attach.enabled ? (
          <>
            <AddButton
              label={t("database.files.add")}
              buttonRef={setFirst}
              onClick={() => input.current?.click()}
            />
            <input
              ref={input}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                take([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </>
        ) : null}
        <input
          ref={attach.enabled ? undefined : setFirst}
          type="url"
          className="satrain-db-input"
          placeholder={t("database.files.link")}
          aria-label={t("database.files.link")}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            link();
          }}
        />
      </div>
    </Panel>
  );
}
