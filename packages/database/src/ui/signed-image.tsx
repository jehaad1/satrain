import { useContext, useEffect, useMemo, useState } from "react";
import { DatabaseUIContext } from "./context.tsx";

/**
 * The picture of a row (a cover, a file). One in a private store gets its signed address from the editor first
 * (EC-MED-55); until then the picture has none, so nothing asks the store for the bare one.
 */
export function SignedImage({
  src,
  ...rest
}: Omit<React.ComponentProps<"img">, "src" | "alt"> & { readonly src: string }): React.JSX.Element {
  const uploads = useContext(DatabaseUIContext)?.editor.uploads;
  const address = useMemo(() => uploads?.addressOf(src, "image") ?? src, [uploads, src]);
  const [late, setLate] = useState<{ readonly of: unknown; readonly url: string } | null>(null);
  useEffect(() => {
    if (typeof address === "string") return;
    let gone = false;
    address.then(
      (url) => {
        if (!gone) setLate({ of: address, url });
      },
      () => {
        if (!gone) setLate({ of: address, url: src }); // it fails as any other picture does
      },
    );
    return () => {
      gone = true;
    };
  }, [address, src]);
  const url = typeof address === "string" ? address : late?.of === address ? late.url : undefined;
  return <img alt="" {...rest} {...(url ? { src: url } : {})} />;
}
