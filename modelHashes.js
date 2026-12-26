import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";

/**
 * Content hash of every model (with the .json beside it, for rigs), by its path under assets/models.
 * @returns {Record<string, string>}
 */
export function modelHashes() {
  const root = new URL("public/assets/models/", import.meta.url);
  const hashes = {};
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".glb")) continue;
    const hash = createHash("sha256").update(readFileSync(new URL(file, root)));
    const meta = new URL(file.replace(/\.glb$/, ".json"), root);
    if (existsSync(meta)) hash.update(readFileSync(meta));
    hashes[file.replaceAll("\\", "/")] = hash.digest("hex").slice(0, 10);
  }
  return hashes;
}
