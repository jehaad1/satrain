import {
  createPositionService,
  type EditorUI,
  IconButton,
  type OverlayProps,
  shortcutHint,
  useEditorContext,
  useEditorUI,
  useUiShortcut,
} from "@satrain/react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type AIAction, defaultActions } from "../actions.ts";
import type { BeforeAI } from "../gate.ts";
import { besidePage } from "../geometry/beside-page.ts";
import {
  createGhostController,
  type GhostController,
  type GhostOptions,
} from "../ghost-controller.ts";
import { ensureAIMessages } from "../i18n/index.ts";
import { type AIKnowledge, knowledgeOf } from "../knowledge.ts";
import type { AIProvider } from "../protocol.ts";
import { type AISession, createAIController } from "../session.ts";
import type { AgentTool } from "../tools.ts";
import { ActionIcon } from "./action-icon.tsx";
import { AgentPanel } from "./agent-panel.tsx";
import { AIAssistantContext, type AIAssistantControls, useAI } from "./ai-context.tsx";
import { AIPanel } from "./ai-panel.tsx";
import { type AskRow, actionLabel } from "./ask-rows.ts";
import { ToolbarPlace } from "./toolbar-place.tsx";
import { useLeave } from "./use-leave.ts";

type Anchor = NonNullable<OverlayProps["anchor"]>;
type UI =
  | { kind: "closed" }
  | { kind: "ask"; anchor: Anchor; actions: readonly AIAction[]; session: AISession | null }
  | { kind: "agent"; anchor: Anchor };

/** Props of {@link AIAssistant}. */
export interface AIAssistantProps extends AIKnowledge {
  readonly provider: AIProvider;
  /** Ghost text: `false` turns it off; options tune idle time, caps, … (default on when the editor has the feature). */
  readonly ghost?: boolean | Omit<GhostOptions, "provider" | "beforeAI" | keyof AIKnowledge>;
  readonly actions?: readonly AIAction[];
  /** The agent panel (`Mod-Shift-j`); `false` hides it. */
  readonly agent?:
    | boolean
    | {
        readonly autoApply?: boolean;
        readonly tools?: readonly AgentTool[];
        readonly confirm?: (call: { name: string; args: unknown }) => boolean | Promise<boolean>;
      };
  readonly beforeAI?: BeforeAI;
  readonly children?: ReactNode;
}

/** The actions that are rows of the `/` menu too: they need nothing but the page. */
const SLASH = ["continue", "summarize", "outline"];

const GhostContext = AIAssistantContext as unknown as React.Context<
  (AIAssistantControls & { ghost?: GhostController | null }) | null
>;

/**
 * Everything AI for one editor, rendered inside `<Editor>`: ghost text, the AI panel (`Mod-j`, the
 * selection toolbar, the `/` menu: ask in your own words or pick an action, see the answer before it is written, ask for
 * changes of it) and the agent (`Mod-Shift-j`). The provider talks to YOUR proxy
 * (`@satrain/ai/server`): no key ever reaches the browser. The model is told what this editor supports; `instructions`
 * and `context` add what your app knows.
 * @example
 * ```tsx
 * import { AIAssistant, openRouter } from "@satrain/ai";
 * import { Editor } from "@satrain/react";
 *
 * const provider = openRouter({ endpoint: "/api/ai", models: { default: "openrouter/auto" } });
 * export const Page = () => (
 *   <Editor preset="blocks">
 *     <AIAssistant
 *       provider={provider}
 *       instructions="Write for nurses, in short sentences."
 *       context={() => ({ clinic: "North", glossary: { triage: "first check" } })}
 *     />
 *   </Editor>
 * );
 * ```
 */
export function AIAssistant({
  provider,
  ghost = true,
  actions,
  agent = true,
  beforeAI,
  instructions,
  context,
  children,
}: AIAssistantProps): React.JSX.Element | null {
  const { editor, rootRef } = useEditorContext();
  // Asked for at each request, so writing them inline (a new function every time) starts nothing over.
  const told = useRef<AIKnowledge>({});
  told.current = knowledgeOf({
    ...(instructions !== undefined ? { instructions } : {}),
    ...(context !== undefined ? { context } : {}),
  });
  const [knowledge] = useState<AIKnowledge>(() => ({
    instructions: (info) => {
      const own = told.current.instructions;
      return typeof own === "function" ? own(info) : (own ?? null);
    },
    context: (info) => {
      const own = told.current.context;
      return typeof own === "function" ? own(info) : own;
    },
  }));
  ensureAIMessages(editor.t);
  const [ui, show] = useState<UI>({ kind: "closed" });
  /** Closed by a press beside it, with something in it: the same key or button brings it back as it was. */
  const [away, setAway] = useState(false);
  const setUi = useCallback((next: UI): void => {
    setAway(false);
    show(next);
  }, []);
  // Gone without being closed (the page changed, the editor went): nobody is left to read the answer.
  useLeave(() => {
    if (ui.kind === "ask") ui.session?.discard();
  });
  const controller = useMemo(
    () =>
      createAIController(editor, {
        provider,
        ...knowledge,
        ...(actions ? { actions } : {}),
        ...(beforeAI ? { beforeAI } : {}),
      }),
    [editor, provider, actions, beforeAI, knowledge],
  );
  const [ghostController, setGhostController] = useState<GhostController | null>(null);
  const ghostOptions = typeof ghost === "object" ? ghost : undefined;
  useEffect(() => {
    if (ghost === false || !editor.ghost.enabled) return;
    const g = createGhostController(editor, {
      provider,
      ...knowledge,
      ...(ghostOptions ?? {}),
      ...(beforeAI ? { beforeAI } : {}),
    });
    setGhostController(g);
    return () => {
      g.destroy();
      setGhostController(null);
    };
  }, [editor, provider, ghost, ghostOptions, beforeAI, knowledge]);

  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  const anchorNow = useCallback((): Anchor | null => {
    if (!editor.isMounted) return null;
    const { from, to } = editor.selection.range();
    // Under all the words it is about, unless they fill the window: then beside the first of them.
    const { height } = service.anchorRect(from, to, "union");
    const tall = height > (rootRef.current?.ownerDocument.defaultView?.innerHeight ?? 0) * 0.5;
    return service.anchorFor(from, to, tall ? "first-line" : "union");
  }, [editor, service, rootRef]);
  const agentOn = agent !== false;
  const openMenu = useCallback(() => {
    if (away && ui.kind === "ask" && ui.session) return setAway(false);
    const anchor = anchorNow();
    if (!anchor || !editor.isEditable) return;
    // Words that were typed are kept, and they are for what is selected now.
    const actions = controller.available();
    setUi({ kind: "ask", anchor, actions, session: null });
  }, [anchorNow, controller, editor, away, ui, setUi]);
  const openAgent = useCallback(() => {
    if (away && ui.kind === "agent") return setAway(false);
    const anchor = rootRef.current ? besidePage(rootRef.current) : anchorNow();
    if (agentOn && anchor && editor.isEditable) setUi({ kind: "agent", anchor });
  }, [agentOn, anchorNow, editor, rootRef, away, ui, setUi]);

  const isMenu = useUiShortcut(editor, "ai.menu", "Mod-j", "Write with AI");
  const isAgent = useUiShortcut(
    editor,
    "ai.agent",
    agentOn ? "Mod-Shift-j" : null,
    "Ask the agent",
  );
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onKey = (e: KeyboardEvent): void => {
      const act = isMenu(e) ? openMenu : isAgent(e) ? openAgent : null;
      if (!act) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    root.addEventListener("keydown", onKey, true);
    return () => root.removeEventListener("keydown", onKey, true);
  }, [rootRef, openMenu, openAgent, isMenu, isAgent]);

  const t = editor.t;
  // The menus call the newest of these; their rows stay the same while the panel opens and closes.
  const latest = useRef({ openMenu, run: (_: AIAction) => {} });
  const run = (action: AIAction, input: { params?: Record<string, string>; prompt?: string }) => {
    const anchor = ui.kind === "ask" ? ui.anchor : anchorNow();
    if (!anchor || !editor.isEditable) return;
    const actions = ui.kind === "ask" ? ui.actions : [];
    setUi({ kind: "ask", anchor, actions, session: controller.start(action.id, input) });
  };
  useEffect(() => {
    latest.current = { openMenu, run: (action) => run(action, {}) };
  });
  const rows = useMemo<EditorUI>(() => {
    const known = (actions ?? defaultActions).filter((a) => SLASH.includes(a.id));
    return {
      bubble: {
        add: [
          {
            id: "ai",
            label: t.t("ai.menu"),
            icon: "sparkles",
            shortcut: "Mod-j",
            run: () => {
              latest.current.openMenu();
              return true;
            },
          },
        ],
      },
      slash: {
        add: [
          {
            id: "ai",
            group: "ai",
            title: t.t("ai.menu"),
            icon: "sparkles",
            keywords: ["ai", "ask", "write", "generate"],
            run: () => {
              latest.current.openMenu();
              return true;
            },
          },
          ...known.map((action) => ({
            id: `ai-${action.id}`,
            group: "ai" as const,
            title: actionLabel(editor, action),
            glyph: <ActionIcon id={action.id} />,
            keywords: ["ai", action.id],
            run: () => {
              latest.current.run(action);
              return true;
            },
          })),
        ],
      },
    };
  }, [editor, t, actions]);
  useEditorUI(rows);

  const suggesting = ghostController?.enabled.getSnapshot() ?? false;
  const agentHint = shortcutHint(editor, "Mod-Shift-j");
  const more: AskRow[] = [
    ...(agentOn
      ? [{ id: "agent", icon: "agent", label: t.t("ai.agent"), hint: agentHint, run: openAgent }]
      : []),
    ...(ghostController
      ? [
          {
            id: "suggestions",
            icon: "suggestions",
            label: t.t("ai.suggestions"),
            checked: suggesting,
            run: () => {
              ghostController.setEnabled(!suggesting);
              setUi({ kind: "closed" });
              editor.focus();
            },
          },
        ]
      : []),
  ];
  const open = !away && ui.kind === "ask";
  const controls = useMemo<AIAssistantControls & { ghost: GhostController | null }>(
    () => ({ openMenu, openAgent, agentEnabled: agentOn, open, ghost: ghostController }),
    [openMenu, openAgent, agentOn, open, ghostController],
  );
  const agentOpts = typeof agent === "object" ? agent : {};
  return (
    <GhostContext.Provider value={controls}>
      {children}
      <ToolbarPlace>
        <AIToolbarButton />
      </ToolbarPlace>
      {ui.kind === "ask" ? (
        <AIPanel
          editor={editor}
          anchor={ui.anchor}
          actions={ui.actions}
          session={ui.session}
          more={more}
          open={!away}
          onRun={run}
          onAway={() => setAway(true)}
          onClose={() => setUi({ kind: "closed" })}
        />
      ) : null}
      {ui.kind === "agent" ? (
        <AgentPanel
          editor={editor}
          provider={provider}
          anchor={ui.anchor}
          open={!away}
          onAway={() => setAway(true)}
          {...knowledge}
          {...(agentOpts.autoApply !== undefined ? { autoApply: agentOpts.autoApply } : {})}
          {...(agentOpts.tools ? { tools: agentOpts.tools } : {})}
          {...(agentOpts.confirm ? { confirm: agentOpts.confirm } : {})}
          {...(beforeAI ? { beforeAI } : {})}
          onClose={() => setUi({ kind: "closed" })}
        />
      ) : null}
    </GhostContext.Provider>
  );
}

/**
 * A toolbar button that opens the AI menu. The toolbar of `<Editor>` has it by itself; a `<Toolbar>` of your own takes it
 * as a child.
 */
export function AIToolbarButton(): React.JSX.Element {
  const ai = useAI();
  const { editor } = useEditorContext();
  const hint = shortcutHint(editor, "Mod-j");
  return (
    <IconButton
      icon="sparkles"
      className="satrain-ai-button"
      label={editor.t.t("ai.menu")}
      {...(hint ? { shortcut: hint } : {})}
      aria-haspopup="dialog"
      aria-expanded={ai.open ?? false}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => ai.openMenu()}
    />
  );
}

/** The "AI suggestions" switch (status bar / settings): turns ghost text on or off for this editor. */
export function AISuggestionsToggle(): React.JSX.Element | null {
  const ctx = useAI() as AIAssistantControls & { ghost?: GhostController | null };
  const { editor } = useEditorContext();
  const ghost = ctx.ghost ?? null;
  const on = useSyncExternalStore(
    ghost?.enabled.subscribe ?? (() => () => undefined),
    ghost?.enabled.getSnapshot ?? (() => false),
    () => false,
  );
  if (!ghost) return null;
  return (
    <label className="satrain-ai-toggle">
      <input type="checkbox" checked={on} onChange={(e) => ghost.setEnabled(e.target.checked)} />
      <span>{editor.t.t("ai.suggestions")}</span>
    </label>
  );
}
