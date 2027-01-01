// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  build,
  composePolicies,
  createEditor,
  createPolicyGuard,
  createRedactor,
  type EditorOptions,
  PII_RULES,
  type Policy,
  type SatrainEditor,
} from "../src/index.ts";

const made: SatrainEditor[] = [];
afterEach(() => {
  for (const e of made.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
function make(options: EditorOptions): SatrainEditor {
  const e = createEditor({ preset: "blocks", ...options });
  made.push(e);
  const el = document.createElement("div");
  document.body.append(el);
  e.mount(el);
  return e;
}

/** The policies of docs/recipes/enterprise-policy.md, word for word. */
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
    if (action === "upload" && size > LARGEST) return { deny: "Files over 20 MB are not allowed." };
    if (action === "embed" && !YOUTUBE.test(detail))
      return { deny: "Only YouTube embeds are allowed." };
    return true;
  },
  audit: ({ at, action, allowed, reason }) => {
    const row = JSON.stringify({ at, action, allowed, reason });
    navigator.sendBeacon("/audit", row);
  },
};

describe("docs/recipes/enterprise-policy.md", () => {
  it("the three policies together stop, record without text, and hide on the way out", () => {
    const rows: string[] = [];
    vi.stubGlobal("navigator", {
      ...navigator,
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      sendBeacon: (_: string, row: string) => rows.push(row) > 0,
    });
    const redaction = createRedactor(PII_RULES, ["ai", "export", "log"]);
    const policy = composePolicies(noOutsidePaste, limits, redaction);
    const editor = make({
      policy,
      content: build.doc(build.p(build.text("write to ada@example.com"))),
    });
    for (const out of [editor.getHTML(), editor.getMarkdown().output, editor.getText()])
      expect(out).not.toContain("ada@example.com");
    expect(JSON.stringify(editor.getJSON())).toContain("ada@example.com");

    const guard = createPolicyGuard(policy);
    expect(guard.check({ action: "paste", detail: "html" })).toBeTruthy();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.join("")).not.toContain("ada");
    expect(rows.join("")).toContain("You cannot paste from outside here.");
  });

  it("the test of the recipe prints a refusal with the reason", () => {
    const policy: Policy = {
      decide: (ctx) => (ctx.action === "export" ? { deny: "Exports are off" } : true),
    };
    expect(JSON.stringify(createPolicyGuard(policy).check({ action: "export" }))).toContain(
      "Exports are off",
    );
  });
});

describe("docs/recipes/observability.md", () => {
  it("events, counts, the mount measure and a log without text", () => {
    const heard: string[] = [];
    const editor = make({
      content: build.doc(build.p(build.text("secretword"))),
      onEvent: (name) => void heard.push(name),
    });
    editor.commands.insertText("otherword");
    const metrics = editor.diagnostics.metrics();
    expect([metrics.readyMs, metrics.blocks, metrics.errors, metrics.uploads.failed]).toEqual([
      expect.any(Number),
      1,
      0,
      0,
    ]);
    expect(performance.getEntriesByName("satrain:mount", "measure").length).toBeGreaterThan(0);
    expect(heard.length).toBeGreaterThan(0);
    expect(JSON.stringify(editor.diagnostics.exportLog())).not.toMatch(/secretword|otherword/);
    expect(JSON.stringify(editor.diagnostics.exportLog({ includeContent: true }))).toContain(
      "otherword",
    );
  });
});
