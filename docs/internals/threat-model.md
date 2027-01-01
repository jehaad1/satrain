# Threat model

What could be attacked, what the code does about it, and what is left. This is a review by the project itself. There has been no independent security review.

## 1. What is trusted

| Trusted | Not trusted |
| --- | --- |
| Your page and your adapters | Stored documents, pasted and imported content |
| | What adapters return: remote steps, search results, link previews |
| | Text and tool calls from a model |

The library holds no long-lived keys. It sends nothing over the network except through the adapters that you configure.

## 2. Content that comes in

| Threat | Protection | Tests |
| --- | --- | --- |
| Scripts and event handlers in HTML | The schema is an allow list. Unknown elements and attributes are dropped. Every pasted slice is cleaned | `EC-SEC-01` |
| `javascript:` and similar links | One rule for all addresses, at load, paste, import and output. Character references are decoded first | `EC-LNK-02`, `EC-SEC-03` |
| Styles in colors, sizes and fonts | Strict formats. Nothing reaches `style` unchecked | `EC-SEC-02`, `EC-SEC-14` |
| Very large or deep input | Limits for size, depth, blocks and marks. What is nested too deep is cut or refused with `E_LIMIT` | `EC-SEC-05`, `EC-SEC-15`, `EC-LOD-06` |
| Zip and XML bombs in DOCX and XLSX | Limits for entries, size and depth. Document types and entities are refused, and so are paths that leave the archive | `EC-DCX-03` |
| Files somebody else made | An archive cannot unpack to more than it is, and a language or a direction cannot end a tag | `EC-SEC-17` |
| Formulas in exported tables | Cells that start like a formula are escaped, and cells with any separator are quoted | `EC-DCX-04`, `EC-SEC-18` |
| Formulas of a database | A language of its own with limits for steps, depth and the length of a text. A mistake is a value of its cell | `EC-SEC-18` |
| Words of a document in exported HTML and Markdown | They are written as words, in every attribute too | `EC-SEC-13`, `EC-SEC-25` |
| Stored drafts, versions, journals and comments | Checked when they are read. One that is damaged costs only itself | `EC-SEC-20`, `EC-SEC-21`, `EC-SEC-22` |
| `__proto__` and similar keys | Attributes are copied through allow lists | `EC-LOD-07` |
| Slow regular expressions | A linear engine for the patterns a person writes. What the Markdown reader may read again is limited; beyond it the signs of an emphasis stay as they are written, in that paragraph only | `EC-FND-10`, `EC-SEC-24` |

## 3. The page around the editor

| Threat | Protection | Tests |
| --- | --- | --- |
| HTML sinks | A check refuses `innerHTML`, `eval` and `srcdoc` in library code | `EC-SEC-07` |
| Embedded pages | A list of providers, `sandbox` and a referrer policy. Other addresses become links | `EC-SEC-04`, `EC-EMB-15` |
| New tabs | `rel="noopener noreferrer"` | `EC-SEC-12` |
| Rules of the host | `policy` is asked for each file and each embedded page, with its type, size or address | `EC-SEC-23` |
| Content in logs | Events carry no text unless you ask for it | `EC-SEC-10` |

The [CSP recipe](../recipes/csp.md) lists what a strict policy needs. Trusted Types have not been tested in a real app.

## 4. Uploads

The type is read from the bytes and not from the name. SVG is shown only as a picture, and one with active content is refused. Names are for display. Your server chooses the storage key and signs every file. Checking files for malware is up to you. (`EC-SEC-09`, `EC-MED-06`)

## 5. AI

The key is only in your proxy. The proxy forwards known fields only. Text from the document is marked as data. Words of the document cannot end the place for data. The arguments of tools are checked against their schemas and cannot name another operation, results pass through the document schema, and edits wait for approval by default. There are limits for calls, turns and edits. `beforeAI` and `policy.redact` run before anything is sent. (`EC-SEC-08`, `EC-AIX`)

The preview of an answer loads nothing from an address that the document does not have already: such a picture is shown as a link until somebody accepts it. An agent with `autoApply` writes without asking, so nobody looks first. (`EC-AIX-39`)

Prompt injection becomes less likely this way. It does not become impossible. Treat what a model writes as a suggestion. The rate limit of the proxy counts every request before it is sent on, also many at once. It works per process, so use a shared store in production.

## 6. Live editing

Remote steps must fit the schema. What arrives live is checked again where it is drawn. A client with an older schema becomes read-only. `commentOnly` lets only the comment mark through. These are rules inside a browser that the user controls: your server must check who may read, write and comment.

A malicious server is not covered.

## 7. Expo

Six named functions cross the bridge, and the page can run only commands from a list. Properties are checked to be JSON. The behavior in real web views has not been tested. (`EC-EXP-01`, `EC-EXP-03`)

## 8. Dependencies

A lockfile, a limit on the number of runtime packages, a check of licenses, local `npm audit` checks and a list of components (`npm run sbom`).

## 9. Where a review should start

1. The readers for DOCX, XLSX and zip files. They are our own code.
2. The paste cleaners, in Safari and Firefox.
3. The proxy in `@satrain/ai/server` and the upload recipe, behind a real gateway.
4. A strict content security policy with Trusted Types.

Report a problem in private. See [`SECURITY.md`](../../SECURITY.md).
