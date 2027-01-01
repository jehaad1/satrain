// A page without a build tool needs one folder beside it. This puts it there: dist/ is what you would upload.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "dist");
const editor = dirname(fileURLToPath(import.meta.resolve("@satrain/element/standalone")));
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync(join(here, "index.html"), join(out, "index.html"));
cpSync(editor, join(out, "satrain"), { recursive: true });
