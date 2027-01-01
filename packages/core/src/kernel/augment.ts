import "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    satrain: { [name: string]: (...args: never[]) => ReturnType };
  }
}
