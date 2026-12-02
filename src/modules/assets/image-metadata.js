/**
 * Image dimension sniffing from raw bytes — no decode, no native deps.
 * Reads only the header blocks of PNG / JPEG / WEBP (VP8, VP8L, VP8X) / AVIF
 * (ispe box). Returns { width, height } or null when the format is unknown
 * or the buffer is truncated.
 */
export function readImageMetadata(buffer, mime) {
  if (!buffer || buffer.length < 12) return null;
  try {
    if (mime === "image/png" || buffer.readUInt32BE(0) === 0x89504e47) return readPng(buffer);
    if (mime === "image/jpeg" || buffer[0] === 0xff && buffer[1] === 0xd8) return readJpeg(buffer);
    if (mime === "image/webp" || (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP")) {
      return readWebp(buffer);
    }
    if (mime === "image/avif" || buffer.toString("ascii", 4, 12).includes("ftyp")) return readAvif(buffer);
  } catch {
    /* malformed header — treat as unknown */
  }
  return null;
}

function readPng(buf) {
  // 8-byte signature, then IHDR chunk: length(4) "IHDR"(4) width(4) height(4)
  if (buf.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function readJpeg(buf) {
  let offset = 2; // skip SOI
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) { offset += 1; continue; }
    const marker = buf[offset + 1];
    // SOF0..SOF15, excluding DHT(C4), JPG(C8), DAC(CC)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
    }
    if ([0xd8, 0x01, ...Array.from({ length: 0x0d }, (_, i) => 0xd0 + i)].includes(marker)) {
      offset += 2; // standalone markers carry no length
      continue;
    }
    const length = buf.readUInt16BE(offset + 2);
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}

function readWebp(buf) {
  const fourcc = buf.toString("ascii", 12, 16);
  if (fourcc === "VP8X") {
    // canvas width-1/height-1 as 24-bit LE at payload offsets 4/7
    return {
      width: 1 + buf.readUIntLE(24, 3),
      height: 1 + buf.readUIntLE(27, 3),
    };
  }
  if (fourcc === "VP8 ") {
    // bitstream: frame tag(3) + start code 0x9d012a + 14-bit w/h
    const idx = buf.indexOf(Buffer.from([0x9d, 0x01, 0x2a]), 20);
    if (idx === -1 || idx + 7 > buf.length) return null;
    return { width: buf.readUInt16LE(idx + 3) & 0x3fff, height: buf.readUInt16LE(idx + 5) & 0x3fff };
  }
  if (fourcc === "VP8L") {
    // signature 0x2f then 14-bit width-1 and height-1 packed in 4 bytes LE
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

function readAvif(buf) {
  // Walk top-level ISO-BMFF boxes looking for meta(iinf…infe(iprp…ipco(ispe))).
  // Simplified: scan for the fourcc sequence "ispe" and read the two 32-bit
  // BE dimensions after version/flags. AVIF always carries ispe for the image.
  const idx = buf.lastIndexOf(Buffer.from("ispe", "ascii"));
  if (idx === -1 || idx + 12 > buf.length) return null;
  const width = buf.readUInt32BE(idx + 8);
  const height = buf.readUInt32BE(idx + 12);
  if (width === 0 || height === 0) return null;
  return { width, height };
}
