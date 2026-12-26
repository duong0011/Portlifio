// GitHub Pages lets a browser keep a file for ten minutes under the same name: after a deploy it would run the new code
// with the old model. Each model's address carries a hash of its content (vite.config.ts), so a changed one is fetched
// again and the others stay cached.

declare const __MODEL_HASH__: Record<string, string>;

/** @param file path under assets/models, e.g. "studio.glb" */
export function modelUrl(file: string) {
  const hash = __MODEL_HASH__[file];
  return `assets/models/${file}${hash ? `?v=${hash}` : ""}`;
}
