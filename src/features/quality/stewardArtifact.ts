const MAX_JSON_BYTES = 2 * 1024 * 1024;
const le16 = (bytes: Uint8Array, offset: number) => bytes[offset]! | (bytes[offset + 1]! << 8);
const le32 = (bytes: Uint8Array, offset: number) =>
  (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>> 0;

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("Bounded ZIP decompression is unavailable in this runtime.");
  const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_JSON_BYTES) {
        await reader.cancel();
        throw new Error(`The steward artifact JSON is larger than ${MAX_JSON_BYTES} bytes.`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

export async function extractStewardJson(
  zip: Uint8Array,
  inflate: (bytes: Uint8Array, maximum: number) => Promise<Uint8Array> = inflateRaw,
): Promise<unknown | undefined> {
  let end = -1;
  for (let offset = zip.length - 22; offset >= Math.max(0, zip.length - 65_557); offset--) {
    if (le32(zip, offset) === 0x06054b50) {
      end = offset;
      break;
    }
  }
  if (end < 0) throw new Error("The Azure DevOps artifact download is not a ZIP archive.");
  const entries = le16(zip, end + 10);
  if (entries > 1000) throw new Error("The steward archive has too many ZIP entries.");
  let cursor = le32(zip, end + 16);
  const decoder = new TextDecoder();
  for (let index = 0; index < entries; index++) {
    if (cursor + 46 > zip.length || le32(zip, cursor) !== 0x02014b50) throw new Error("The steward ZIP has an invalid central directory.");
    const flags = le16(zip, cursor + 8);
    const method = le16(zip, cursor + 10);
    const compressedSize = le32(zip, cursor + 20);
    const uncompressedSize = le32(zip, cursor + 24);
    const nameLength = le16(zip, cursor + 28);
    const extraLength = le16(zip, cursor + 30);
    const commentLength = le16(zip, cursor + 32);
    const localOffset = le32(zip, cursor + 42);
    const next = cursor + 46 + nameLength + extraLength + commentLength;
    if (next > zip.length) throw new Error("The steward ZIP directory is incomplete.");
    const name = decoder.decode(zip.slice(cursor + 46, cursor + 46 + nameLength));
    cursor = next;
    if (!/(^|\/)strideai-testplan\.json$/i.test(name)) continue;
    if (flags & 1) throw new Error("Encrypted steward artifacts cannot be read.");
    if (uncompressedSize > MAX_JSON_BYTES || localOffset + 30 > zip.length || le32(zip, localOffset) !== 0x04034b50)
      throw new Error("The steward JSON has an invalid or oversized ZIP header.");
    const start = localOffset + 30 + le16(zip, localOffset + 26) + le16(zip, localOffset + 28);
    if (start + compressedSize > zip.length) throw new Error("The steward JSON ZIP entry is incomplete.");
    const compressed = zip.slice(start, start + compressedSize);
    const data = method === 0 ? compressed : method === 8 ? await inflate(compressed, MAX_JSON_BYTES) : undefined;
    if (!data) throw new Error(`Unsupported steward ZIP compression method ${method}.`);
    if (data.byteLength > MAX_JSON_BYTES) throw new Error("The steward JSON ZIP entry is oversized.");
    return JSON.parse(decoder.decode(data)) as unknown;
  }
  return undefined;
}
