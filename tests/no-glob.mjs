import { register } from 'node:module';

/**
 * For a test of a module that Vite bundles: `import.meta.glob` (the files a build finds for itself)
 * finds none in node, and a picture, a model or a sound that is imported is its own address. Import
 * this first, then the module with `await import(…)`.
 */
globalThis.__noGlob = () => ({});
register('data:text/javascript,' + encodeURIComponent(`
export async function load(url, ctx, next) {
  if (/\\.(glb|png|jpe?g|webp|mp3|ogg|hdr|dem)(\\?.*)?$/.test(url)) return { format: 'module', source: 'export default ' + JSON.stringify(url), shortCircuit: true };
  const r = await next(url, ctx);
  if (!r.source || !/\\/src\\//.test(url)) return r;
  const s = r.source.toString();
  return s.includes('import.meta.glob') ? { ...r, source: s.replaceAll('import.meta.glob', 'globalThis.__noGlob') } : r;
}`));
