# AI and agents

The assistant can rewrite a selection, draft text and suggest the next words. An agent can edit the document through checked operations. You choose the model, and the key stays on your server.

<!-- demo: ai -->

## Add the assistant

<!-- host:
import type { JSONObject, SatrainEditor } from "@satrain/core";
import type { AIProvider } from "@satrain/ai";
declare const editor: SatrainEditor;
declare const doc: JSONObject;
declare const provider: AIProvider;
declare const getToken: () => Promise<string>;
declare const findPages: (query: string) => Promise<string[]>;
declare const currentUser: (req: Request) => Promise<{ id: string } | null>;
-->
```tsx
import { AIAssistant, openRouter } from "@satrain/ai";
import { Editor } from "@satrain/react";

const provider = openRouter({
  endpoint: "/api/ai",
  getAuthToken: getToken,
  models: { default: "<model>" },
});

export const Page = () => (
  <Editor preset="blocks">
    <AIAssistant provider={provider} />
  </Editor>
);
```

`endpoint` is a route on your server. The browser never sees the key.

- `Mod+J` opens one field: ask in your own words, or pick an action (rewrite, shorten, translate and more). It is in the selection toolbar and the `/` menu too.
- `Mod+Shift+J` opens the agent.
- A suggestion appears in gray after a pause. `Tab` accepts it. `ghost={false}` turns this off.

People see each answer before it is kept, and can ask for changes: shorter, in French, more friendly. One undo takes back a whole run.

## Tell it about your app

The assistant already knows which blocks this editor has and how each one is written, what is selected, and where the caret is. Add what only you know:

```tsx
import { AIAssistant } from "@satrain/ai";

export const Clinic = () => (
  <AIAssistant
    provider={provider}
    instructions="Write for nurses. Say 'clinic', never 'office'."
    context={async ({ selection }) => ({
      clinic: "North",
      pages: await findPages(selection),
    })}
  />
);
```

- `instructions` are rules. They apply to the menu, the agent and the suggestions. Put only your own words here.
- `context` is text or JSON that the model may use. It counts as data, so words in it cannot give orders.

Both can be a function. It is called for each request and gets the editor, the action and the selection.

## Add your own actions

Say what to do. The selection, the page and the rules for the answer are added for you.

```tsx
import { defaultActions, defineAIAction } from "@satrain/ai";

const simpler = defineAIAction({
  id: "simpler",
  label: "Use simpler words",
  scope: "selection",
  output: "replace",
  prompt: () => "Rewrite the selection with simpler words.",
});

export const actions = [...defaultActions, simpler];
```

Pass them as `<AIAssistant actions={actions} />`.

### Ask for data

With a `schema` the answer is JSON. It is checked before you see it, and asked for once more if it does not fit.

```tsx
import { defineAIAction } from "@satrain/ai";

export const tasks = defineAIAction({
  id: "tasks",
  label: "Find the tasks",
  scope: "any",
  output: "insert",
  prompt: () => "List every task that somebody still has to do.",
  schema: {
    type: "object",
    properties: {
      tasks: { type: "array", items: { type: "string" } },
    },
    required: ["tasks"],
    additionalProperties: false,
  },
  toMarkdown: (found: { tasks: string[] }) =>
    found.tasks.map((task) => `- [ ] ${task}`).join("\n"),
});
```

`toMarkdown` is what the person sees and accepts. To do more than add text, return operations from `toOperations`. They apply as one undo step.

## What you can count on

- Only the selection changes. Half a selected sentence keeps its other half.
- Mentions, pictures and databases come back as they were. The model only gets a mark for them.
- Colors, underlines and comments stay with their words, and blocks keep their id and alignment.
- A suggestion in another script than the sentence is not shown.
- A greeting, a code fence or HTML around the answer is taken off.
- An answer that was cut short never takes the place of your text.

## The route on your server

```ts
import { createAiProxy } from "@satrain/ai/server";

export const POST = createAiProxy({
  apiKey: () => process.env["OPENROUTER_API_KEY"],
  authenticate: async (req) => {
    const user = await currentUser(req);
    return user ? { userId: user.id } : null;
  },
  allowedModels: ["<model>"],
  rateLimit: { limit: 30, windowMs: 60_000 },
});
```

It takes a `Request` and returns a `Response`, so it works in Next.js, Cloudflare Workers and Node. It passes on only the fields it knows. The rate limit counts in memory, so with several servers add a shared one of your own. [OpenRouter proxy](../recipes/openrouter-proxy.md) has more.

Free and cheap models are often busy or slow. Name a second one in `fallbackModels` and set `slowAfterMs: 2000` on the proxy: when the first model has not begun to answer by then, the next one does. The person sees one answer and no error.

The proxy and the provider are tested against a local copy of the protocol, and were tried with several models on the live service.

## Another provider

A provider is one interface, `AIProvider`. Write your own to use another service. `scriptedProvider` answers from a list and needs no network, so it is good for demos and tests:

```ts
import { scriptedProvider } from "@satrain/ai";

export const demo = scriptedProvider([
  { text: "A shorter sentence." },
]);
```

## Give the agent a tool

```tsx
import { AIAssistant, defineAgentTool } from "@satrain/ai";

const search = defineAgentTool({
  name: "search_pages",
  label: "Searching your pages",
  description: "Find pages by their title.",
  inputSchema: {
    type: "object",
    properties: { query: { type: "string" } },
    required: ["query"],
  },
  run: async (args) => {
    const { query } = args as { query: string };
    return { ok: true, pages: await findPages(query) };
  },
});

export const Assistant = () => (
  <AIAssistant provider={provider} agent={{ tools: [search] }} />
);
```

Changes to the document wait for the person to accept them. `agent={{ autoApply: true }}` applies them at once.

## Let your own agent edit

An agent sends operations. They are checked first, and either all of them apply or none do:

```ts
const report = editor.agent.applyOperations([
  { op: "replace_text", find: "teh", replace: "the" },
  {
    op: "insert_blocks",
    position: { endOf: "doc" },
    markdown: "## Next steps",
  },
]);
if (!report.committed) console.log(report.errors);
```

`editor.agent.manifest()` lists what this editor supports. `editor.agent.prompt()` is the same as text for a model with tools; `editor.agent.prompt("writing")` is shorter and only says how each block is written in Markdown. `editor.agent.operationSchemas()` has the JSON Schema of each operation.

On a server the same works without an editor:

```ts
import { applyOperations } from "@satrain/core";

const { json, report } = applyOperations(doc, [
  { op: "replace_text", find: "teh", replace: "the" },
]);
```

## Keep it safe

Treat the text of a document as data. It can hold instructions that someone else wrote. The assistant marks it as data for the model, and that lowers the risk without removing it. Check permissions inside each tool.

To hide personal data before it leaves the editor, or to turn AI off for some people, use the `policy` option. See [Enterprise policy](../recipes/enterprise-policy.md).
