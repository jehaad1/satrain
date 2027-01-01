/** A person: the first letter in a circle, and the name. */
export function Person({
  id,
  name,
}: {
  readonly id: string;
  readonly name: string;
}): React.JSX.Element {
  return (
    <span
      className="satrain-db-person"
      dir="auto"
      data-person={id}
      data-initial={name.slice(0, 1).toLocaleUpperCase()}
    >
      {name}
    </span>
  );
}
