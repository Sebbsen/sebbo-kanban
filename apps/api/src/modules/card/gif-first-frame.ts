import type { Readable } from "node:stream";

const GIF_TRAILER = Buffer.from([0x3b]);

// GIF image data and extensions are stored as sequences of length-prefixed
// blocks. Keep the header, palettes, transparency, and first image intact.
export async function gifFirstFrame(stream: Readable): Promise<Buffer | null> {
  const paletteLength = (flags: number) =>
    flags & 0x80 ? 3 * (2 << (flags & 7)) : 0;
  const source = stream[Symbol.asyncIterator]() as AsyncIterator<
    Buffer,
    undefined
  >;
  const captured: Buffer[] = [];
  let chunk: Buffer = Buffer.alloc(0);

  const take = async (length: number) => {
    const parts: Buffer[] = [];
    let remaining = length;
    while (remaining > 0) {
      if (chunk.length === 0) {
        const next = await source.next();
        if (next.done) return null;
        chunk = next.value;
      }
      const size = Math.min(remaining, chunk.length);
      const part = chunk.subarray(0, size);
      parts.push(part);
      captured.push(part);
      chunk = chunk.subarray(size);
      remaining -= size;
    }
    return parts.length === 1
      ? (parts[0] ?? null)
      : Buffer.concat(parts, length);
  };

  const takeBlocks = async () => {
    for (let length = await take(1); length; length = await take(1)) {
      const size = length.readUInt8(0);
      if (size === 0) return true;
      if (!(await take(size))) return false;
    }
    return false;
  };

  try {
    const header = await take(13);
    const signature = header?.toString("ascii", 0, 6);
    if (!header || (signature !== "GIF87a" && signature !== "GIF89a"))
      return null;
    if (!(await take(paletteLength(header.readUInt8(10))))) return null;

    for (let marker = await take(1); marker; marker = await take(1)) {
      if (marker[0] === 0x21) {
        if (!(await take(1)) || !(await takeBlocks())) return null;
        continue;
      }
      if (marker[0] !== 0x2c) return null;
      const image = await take(9);
      if (
        !image ||
        !(await take(paletteLength(image.readUInt8(8)))) ||
        !(await take(1)) ||
        !(await takeBlocks())
      )
        return null;
      return Buffer.concat([...captured, GIF_TRAILER]);
    }
    return null;
  } finally {
    stream.destroy();
  }
}
