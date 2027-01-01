import { Icon } from "@satrain/react";
import { useState } from "react";
import type { FileRef } from "../model.ts";
import { isImage, pictureUrl } from "../view/file-url.ts";
import { SignedImage } from "./signed-image.tsx";

/** A file as a small picture: the picture itself, or a sheet for anything else. */
export function FileThumb({ file }: { readonly file: FileRef }): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  const picture = isImage(file.url, file.mime) ? pictureUrl(file.url) : null;
  return picture && !failed ? (
    <SignedImage
      className="satrain-db-thumb"
      src={picture}
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
    />
  ) : (
    <Icon name="file" />
  );
}
