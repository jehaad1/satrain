# الذكاء الاصطناعي والوكلاء

يستطيع المساعد إعادة صياغة التحديد، وكتابة مسودة، واقتراح الكلمات التالية. ويستطيع الوكيل (agent) تعديل المستند بعمليات مفحوصة. أنت تختار النموذج، ويبقى المفتاح على خادمك.

<!-- demo: ai -->

## أضف المساعد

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

قيمة `endpoint` مسار على خادمك. لا يرى المتصفح المفتاح أبدا.

- يفتح `Mod+J` حقلا واحدا: اطلب بكلماتك، أو اختر إجراء مثل إعادة الصياغة والاختصار والترجمة. وتجده أيضا في شريط التحديد وفي قائمة `/`.
- يفتح `Mod+Shift+J` الوكيل.
- يظهر اقتراح بلون رمادي بعد توقف قصير، ويقبله `Tab`. ويوقف `ghost={false}` ذلك.

يرى الناس كل إجابة قبل أن تثبت، ويمكنهم طلب تعديلها: أقصر، أو بالفرنسية، أو ألطف. وتراجع واحد يلغي تشغيلا كاملا.

## أخبره عن تطبيقك

يعرف المساعد مسبقا الكتل الموجودة في هذا المحرر وطريقة كتابة كل منها، ويعرف التحديد ومكان المؤشر. أضف ما لا يعرفه غيرك:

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

- `instructions` قواعد تسري على القائمة والوكيل والاقتراحات. ضع فيها كلامك أنت فقط.
- `context` نص أو JSON يستفيد منه النموذج. يعامل كبيانات، فلا يستطيع كلام فيه أن يعطي أوامر.

يمكن أن يكون كل منهما دالة. تستدعى مع كل طلب، ويصلها المحرر والإجراء والتحديد.

## أضف إجراءاتك

اكتب المطلوب فقط. أما التحديد والصفحة وقواعد الإجابة فتضاف عنك.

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

مررها هكذا: `<AIAssistant actions={actions} />`.

### اطلب بيانات

مع `schema` تكون الإجابة JSON. تفحص قبل أن تصلك، وتطلب مرة ثانية إذا لم تطابق.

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

ما تعيده `toMarkdown` هو ما يراه الشخص ويقبله. وإذا أردت أكثر من إضافة نص فأعد عمليات من `toOperations`، وتطبق كخطوة تراجع واحدة.

## ما تستطيع الاعتماد عليه

- يتغير التحديد فقط. إذا حددت نصف جملة بقي نصفها الآخر.
- تعود الإشارات والصور وقواعد البيانات كما كانت. لا يصل النموذج منها إلا علامة.
- تبقى الألوان والتسطير والتعليقات مع كلماتها، وتحتفظ الكتل بمعرفها ومحاذاتها.
- لا يظهر اقتراح مكتوب بخط لغة غير لغة الجملة.
- تحذف التحية أو سياج الكود أو وسوم HTML إذا أحاطت بالإجابة.
- الإجابة المقطوعة لا تحل محل نصك أبدا.

## المسار على خادمك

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

يأخذ `Request` ويعيد `Response`، فيعمل في Next.js وCloudflare Workers وNode. ولا يمرر إلا الحقول التي يعرفها. يحسب الحد الأقصى للطلبات في الذاكرة، فإذا كانت عندك عدة خوادم فأضف حدا مشتركا من عندك. وفي [وسيط OpenRouter](../../recipes/openrouter-proxy.md) المزيد.

النماذج المجانية والرخيصة كثيرا ما تكون مشغولة أو بطيئة. اكتب نموذجا ثانيا في `fallbackModels`، وضع `slowAfterMs: 2000` في الوسيط. إذا لم يبدأ الأول بالإجابة خلال هذا الوقت يجيب الثاني، ويرى الشخص إجابة واحدة دون خطأ.

هذا الوسيط ومعه الـ provider مختبران على نسخة محلية من البروتوكول، وتمت تجربتهما مع عدة نماذج على الخدمة الحقيقية.

## خدمة أخرى

الـ provider واجهة واحدة اسمها `AIProvider`. اكتب واحدة منها لتستخدم خدمة أخرى. أما `scriptedProvider` فيجيب من قائمة ولا يحتاج شبكة، ويناسب العروض والاختبارات:

```ts
import { scriptedProvider } from "@satrain/ai";

export const demo = scriptedProvider([
  { text: "A shorter sentence." },
]);
```

## أعط الوكيل أداة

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

تنتظر تغييرات المستند موافقة الشخص. ويطبقها `agent={{ autoApply: true }}` فورا.

## دع وكيلك يعدل

يرسل الوكيل عمليات. تفحص أولا، ثم تطبق كلها أو لا يطبق منها شيء:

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

يذكر `editor.agent.manifest()` ما يدعمه هذا المحرر. ويعطي `editor.agent.prompt()` نفس الشيء كنص لنموذج معه أدوات، أما `editor.agent.prompt("writing")` فأقصر ويشرح فقط كيف تكتب كل كتلة بصيغة Markdown. وفي `editor.agent.operationSchemas()` صيغة JSON Schema لكل عملية.

وعلى الخادم يعمل نفس الشيء بلا محرر:

```ts
import { applyOperations } from "@satrain/core";

const { json, report } = applyOperations(doc, [
  { op: "replace_text", find: "teh", replace: "the" },
]);
```

## حافظ على الأمان

تعامل مع نص المستند كبيانات. قد يحمل تعليمات كتبها شخص آخر. يعلم المساعد النص للنموذج على أنه بيانات، وهذا يقلل الخطر ولا يزيله. افحص الصلاحيات داخل كل أداة.

لتخفي البيانات الشخصية قبل أن تخرج من المحرر، أو لتوقف الذكاء الاصطناعي عن بعض الناس، استخدم الخيار `policy`. راجع [سياسات المؤسسات](../../recipes/enterprise-policy.md).
