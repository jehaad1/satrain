# Enterprise policy

The `policy` option can stop an action, record it and hide personal data. It has three functions, and each one you leave out allows everything.

```ts
import {
  composePolicies,
  createRedactor,
  PII_RULES,
  type Policy,
} from "@satrain/core";
import { Editor } from "@satrain/react";

const noOutsidePaste: Policy = {
  decide: ({ action, detail }) =>
    (action === "paste" || action === "drop") && detail !== "satrain"
      ? { deny: "You cannot paste from outside here." }
      : true,
};

const LARGEST = 20 * 1024 * 1024;
const YOUTUBE = /^https:\/\/(www\.)?youtube\.com\//;

const limits: Policy = {
  decide: ({ action, size = 0, detail = "" }) => {
    if (action === "upload" && size > LARGEST)
      return { deny: "Files over 20 MB are not allowed." };
    if (action === "embed" && !YOUTUBE.test(detail))
      return { deny: "Only YouTube embeds are allowed." };
    return true;
  },
  // Holds no text of the document. Send it to your log.
  audit: ({ at, action, allowed, reason }) => {
    const row = JSON.stringify({ at, action, allowed, reason });
    navigator.sendBeacon("/audit", row);
  },
};

// Hides email addresses, card numbers, IBANs and phone numbers
const redaction = createRedactor(PII_RULES, ["ai", "export", "log"]);

<Editor
  policy={composePolicies(noOutsidePaste, limits, redaction)}
/>;
```

## Stop an action

`decide` is asked before `copy`, `cut`, `paste`, `export`, `drop`, `upload`, `embed` and `ai`. `detail` is the format of an export or a copy, the type of a file, the address of an embed, or the kind of what is pasted: `satrain`, `html`, `text`, `markdown`, `code`, `images`, `links` or `files`. `size` is in bytes. The document itself is never passed in.

What was copied in another Satrain editor counts as inside. Plain text that is pasted into a code block counts as outside.

`embed` is asked when a person makes an embed from an address. A document that is loaded, or HTML that is pasted, can bring embeds with it, so name the providers you allow in the `frame-src` of your page too.

Return `true`, or `{ deny: "a reason" }`. The person sees the reason.

## Record it

`audit` receives each decision with a time. It holds no text of the document. For an embed, `detail` is its address. What happens to the record is up to you.

## Hide personal data

`redact` changes text on its way out:

- For `export`, it is used by `getHTML()`, `getMarkdown()` and `getText()`. `getJSON()` is your stored document and stays exact. Use `redactDoc` on it before you make a Word file.
- For `ai`, it is used on what is sent to the model, and on the answers of tools.
- For `log`, it is used on diagnostics.

Copying is not changed, because a cut and a paste inside the editor must not lose text.

## Several policies

`composePolicies(a, b)` joins them. Everyone must allow an action, and the changes of `redact` run in order.

## What it cannot do

It runs in the browser. It helps people keep the rules, and does not stop someone who wants to break them. It does not look inside uploaded files. Do that where you sign the upload. [Security](../guide/security.md) has what the server must check.

## Test it

A policy is a plain object:

```ts
import { createPolicyGuard, type Policy } from "@satrain/core";

const policy: Policy = {
  decide: (ctx) =>
    ctx.action === "export" ? { deny: "Exports are off" } : true,
};
console.log(createPolicyGuard(policy).check({ action: "export" }));
```
