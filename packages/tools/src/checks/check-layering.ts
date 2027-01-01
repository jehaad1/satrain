import { type Finding, isTestFile, listFiles, read, rel } from "../finding.ts";

/** Allowed workspace dependencies per package (dependency direction). */
const ALLOWED: Record<string, readonly string[]> = {
  core: [],
  styles: [],
  react: ["core"],
  collab: ["core", "react"],
  ai: ["core", "react"],
  database: ["core", "react"],
  element: ["core", "react", "styles", "database"],
  shadow: ["core", "element"],
  expo: ["core", "react"],
  export: ["core"],
  testing: ["core"],
  locales: ["core"],
  tools: [],
};
/** The one way back: the full editor of `react` fetches the views of the databases, late and from this file only. */
const LATE = { file: "packages/react/src/databases/load.ts", spec: "@satrain/database" };
const IMPORT_RE =
  /(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;

/**
 * Enforces package dependency direction and the kernel seam: `@tiptap/*` and `prosemirror-*`
 * may only be imported from a `kernel/` directory (ADR-25); `core` never imports React.
 */
export function checkLayering(root: string): Finding[] {
  const findings: Finding[] = [];
  const files = listFiles(root, /\.(ts|tsx)$/).filter((f) =>
    /packages[\\/][^\\/]+[\\/]src[\\/]/.test(f),
  );
  for (const file of files) {
    const pkgMatch = /packages[\\/]([^\\/]+)[\\/]src/.exec(file);
    const pkg = pkgMatch?.[1] ?? "";
    const inKernel = /[\\/]kernel[\\/]/.test(file);
    const text = read(file);
    text.split("\n").forEach((line, i) => {
      IMPORT_RE.lastIndex = 0;
      let m: RegExpExecArray | null = IMPORT_RE.exec(line);
      while (m !== null) {
        const spec = m[1] ?? m[2] ?? m[3] ?? "";
        const add = (message: string) =>
          findings.push({
            check: "layering",
            file: rel(root, file),
            line: i + 1,
            message,
            severity: "error",
          });
        const isEngine = /^(@tiptap\/|prosemirror-)/.test(spec);
        if (isEngine && !inKernel && !isTestFile(file))
          add(`\`${spec}\` may only be imported from a kernel/ directory (kernel seam, ADR-25).`);
        if (pkg === "core" && /^react(-dom)?(\/|$)/.test(spec))
          add("`core` must not import React.");
        const ws = /^@satrain\/([^/]+)/.exec(spec);
        const late = m[2] === LATE.spec && rel(root, file) === LATE.file;
        if (
          !late &&
          ws?.[1] &&
          pkg in ALLOWED &&
          ws[1] !== pkg &&
          !(ALLOWED[pkg] ?? []).includes(ws[1])
        ) {
          add(`Package \`${pkg}\` must not depend on \`@satrain/${ws[1]}\`.`);
        }
        m = IMPORT_RE.exec(line);
      }
    });
  }
  return findings;
}
