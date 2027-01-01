import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Folders of public packages, shared by the release checks, packing and dependency inventory. */
export function publishable(root: string): string[] {
  const packages = join(root, "packages");
  return readdirSync(packages)
    .filter((name) => {
      const file = join(packages, name, "package.json");
      if (!existsSync(file)) return false;
      const manifest: { private?: boolean } = JSON.parse(readFileSync(file, "utf8"));
      return !manifest.private;
    })
    .sort();
}
