import { STAR } from "./star-icon.ts";

/** One star of a rating (drawn here: a page rendered on the server has it too). */
export function Star({ on }: { readonly on: boolean }): React.JSX.Element {
  return (
    <svg
      className="satrain-db-star"
      viewBox="0 0 24 24"
      aria-hidden="true"
      {...(on ? { "data-on": "" } : {})}
    >
      <path d={STAR} />
    </svg>
  );
}
