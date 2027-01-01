import { callCommand, canLeaveItem, closeGroupFor, type TiptapEditor } from "../kernel/index.ts";
import type { CanCommands, ChainCommands, SatrainCommands } from "./types.ts";

type AnyFn = (...args: readonly unknown[]) => unknown;
type Table = Readonly<Record<string, AnyFn | undefined>>;

/** Typed facades over the engine's command tables (names come from enabled features). */
export interface CommandFacades {
  readonly commands: SatrainCommands;
  chain(): ChainCommands;
  can(): CanCommands;
}

/** Build `commands` / `chain()` / `can()` facades; the typing lives in `SatrainCommandArgs`. */
export function createCommandFacades(
  tiptap: TiptapEditor,
  isAllowed: (name: string) => boolean,
  stats: { readonly attempted: number; readonly applied: number },
): CommandFacades {
  const names = (): string[] => Object.keys(tiptap.commands as unknown as Table); // as-ok: dynamic command table
  const direct: Record<string, AnyFn> = {};
  for (const name of names()) {
    direct[name] = (...args) => {
      if (!isAllowed(name)) return false;
      closeGroupFor(tiptap, name); // before the table is read: a command belongs to the state it was read from
      const attempted = stats.attempted;
      const applied = stats.applied;
      const result = callCommand(tiptap, name, args) ?? false;
      // A plugin (mode guard, limits) may have vetoed the transaction: report that honestly.
      return stats.attempted > attempted && stats.applied === applied ? false : result;
    };
  }
  return {
    commands: direct as unknown as SatrainCommands, // as-ok: typed by SatrainCommandArgs
    chain() {
      const raw = tiptap.chain() as unknown as Table & { run(): boolean }; // as-ok: dynamic chain table
      const wrapped: Record<string, unknown> = {};
      for (const name of names()) {
        wrapped[name] = (...args: readonly unknown[]) => {
          raw[name]?.(...args);
          return wrapped;
        };
      }
      wrapped["run"] = () => {
        const attempted = stats.attempted;
        const applied = stats.applied;
        const result = Boolean(raw.run());
        return stats.attempted > attempted && stats.applied === applied ? false : result;
      };
      return wrapped as unknown as ChainCommands; // as-ok: typed by SatrainCommandArgs
    },
    can() {
      const raw = tiptap.can() as unknown as Table; // as-ok: dynamic can table
      const out: Record<string, AnyFn> = {};
      for (const name of names())
        out[name] = (...args) =>
          isAllowed(name) && (canLeaveItem(tiptap, name) || Boolean(raw[name]?.(...args)));
      return out as unknown as CanCommands; // as-ok: typed by SatrainCommandArgs
    },
  };
}
