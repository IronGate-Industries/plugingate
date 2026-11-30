const MAX_JAR_BYTES = 20 * 1024 * 1024;
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const JAR_NAME = /^[a-z0-9][a-z0-9._ -]{0,119}\.jar$/i;
const MANIFEST = 'META-INF/MANIFEST.MF';

export function hasJarManifest(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22 || view.getUint32(0, true) !== 0x04034b50) return false;
  const endLimit = Math.max(0, bytes.length - 22 - 65535);
  for (let end = bytes.length - 22; end >= endLimit; end--) {
    if (view.getUint32(end, true) !== 0x06054b50 || end + 22 + view.getUint16(end + 20, true) !== bytes.length) continue;
    const entries = view.getUint16(end + 10, true);
    let offset = view.getUint32(end + 16, true);
    if (view.getUint32(end + 4, true) !== 0 || view.getUint16(end + 8, true) !== entries
        || offset + view.getUint32(end + 12, true) !== end) return false;
    let manifest = false;
    for (let i = 0; i < entries; i++) {
      if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) return false;
      const nameLength = view.getUint16(offset + 28, true);
      const next = offset + 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
      const local = view.getUint32(offset + 42, true);
      if (next > end || local + 30 > end || view.getUint32(local, true) !== 0x04034b50) return false;
      if (nameLength === MANIFEST.length
          && bytes.subarray(offset + 46, offset + 46 + nameLength).every((byte, index) => byte === MANIFEST.charCodeAt(index))) {
        manifest = true;
      }
      offset = next;
    }
    return manifest && offset === end;
  }
  return false;
}

export async function handlePluginJar(req, env, uid, { checkRepositoryModeration, fail, json }) {
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) fail(405, 'Method not allowed.');
  const params = new URL(req.url).searchParams;
  const id = params.get('repositoryId');
  if (!id || !ID.test(id)) fail(400, 'Invalid repository ID.');
  if (!env.DB || !env.DOCUMENTS) fail(503, 'Package storage unavailable.');
  const writing = req.method !== 'GET';
  await checkRepositoryModeration(env.DB, id, uid, writing);
  const key = 'plugin-jars/v1/' + id.toLowerCase() + '/package.jar';
  if (req.method !== 'POST') {
    const stored = await env.DOCUMENTS.head(key);
    const exists = Boolean(stored?.size);
    if (!writing) {
      return json(req, { package: exists ? { name: stored.customMetadata.name, size: stored.size, etag: stored.etag } : null });
    }
    if (!exists || stored.etag !== params.get('etag')) fail(409, 'The JAR changed or was removed. Reopen it first.');
    // R2 deletes are unconditional. Replace with an empty object only if the displayed JAR still matches.
    await checkRepositoryModeration(env.DB, id, uid, true);
    const removed = await env.DOCUMENTS.put(key, new Uint8Array(0), { onlyIf: { etagMatches: stored.etag } });
    if (!removed) fail(409, 'The JAR changed. Reopen it before deleting.');
    return json(req, { package: null });
  }

  const name = params.get('name') ?? '';
  if (!JAR_NAME.test(name)) fail(400, 'Choose a .jar file with a valid filename.');
  const size = Number(req.headers.get('Content-Length'));
  if (size > MAX_JAR_BYTES) fail(413, 'JAR files must be 20 MB or smaller.');
  if (!req.body) fail(400, 'Choose a JAR to upload.');
  const reader = req.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_JAR_BYTES) {
        await reader.cancel();
        fail(413, 'JAR files must be 20 MB or smaller.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (!hasJarManifest(bytes)) fail(400, 'Upload a valid Java JAR containing META-INF/MANIFEST.MF.');
  await checkRepositoryModeration(env.DB, id, uid, true);
  await env.DOCUMENTS.put(key, bytes, {
    httpMetadata: { contentType: 'application/java-archive' },
    customMetadata: { name }
  });
  return json(req, { package: { name, size: total } }, 201);
}
