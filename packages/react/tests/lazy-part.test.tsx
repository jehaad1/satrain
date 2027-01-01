import { act, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { EditorProvider, useCreateEditor } from "../src/index.ts";
import { lazyPart } from "../src/lazy/lazy-part.tsx";

it("EC-RCT-11 a part is drawn in the turn in which its code arrives, and at once when it is here", async () => {
  let arrive: () => void = () => undefined;
  const Panel = ({ name }: { name: string }): React.JSX.Element => <p>{`panel ${name}`}</p>;
  const Lazy = lazyPart<{ name: string }>(
    () =>
      new Promise((resolve) => {
        arrive = () => resolve(Panel);
      }),
  );
  function Page({ name }: { name: string }): React.JSX.Element {
    const editor = useCreateEditor({ preset: "mini" });
    return (
      <EditorProvider editor={editor}>
        <Lazy name={name} waiting={<p>soon</p>} />
      </EditorProvider>
    );
  }
  const first = render(<Page name="one" />);
  expect(screen.getByText("soon")).toBeDefined();
  // Words and drawings are loaded with it; both are here before the part is let go.
  await import("../src/i18n/more.ts");
  const before = performance.now();
  await act(async () => {
    arrive();
    await new Promise((r) => setTimeout(r, 20));
  });
  expect(screen.getByText("panel one")).toBeDefined();
  expect(performance.now() - before).toBeLessThan(250); // React holds a revealed fallback for 300 ms
  first.unmount();
  render(<Page name="two" />);
  expect(screen.getByText("panel two")).toBeDefined();
  expect(screen.queryByText("soon")).toBeNull();
});
