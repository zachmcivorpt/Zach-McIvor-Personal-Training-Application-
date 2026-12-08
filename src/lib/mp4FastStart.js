// #352 (owner, 2026-12-08): "fast start" an MP4 / MOV without holding the
// video in memory. iPhone clips come with their index (the `moov` box) at the
// END, so a player must download the whole file before it can play (#129).
// The old fix re-packaged the whole clip in memory (the file plus its copy —
// up to 500MB on a 250MB clip): the first upload survived, the next one ran
// the iPhone's web view out of memory and it went white.
//
// This is what qt-faststart / Trainerize-style uploaders do: read only the
// box headers and the small `moov` (a few hundred KB), move it in front of
// the video data, and add its size to every chunk offset (`stco` / `co64`)
// that pointed into the moved data. The new file is a Blob made of slices of
// the original — WebKit references them, nothing big is copied. Anything
// unusual (fragmented MP4, offsets that would overflow, a huge moov) returns
// null and the original clip is sent as it is.

const MAX_MOOV_BYTES = 32 * 1024 * 1024;
const MAX_TOP_BOXES = 256;
// Boxes that hold the chunk-offset tables, down from moov.
const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl"]);

async function readBytes(file, start, end) {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

function typeAt(bytes, i) {
  return String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
}

// Top-level boxes: { type, start, end }. null if the layout can't be read.
export async function topLevelBoxes(file) {
  const boxes = [];
  let offset = 0;
  while (offset < file.size) {
    if (boxes.length >= MAX_TOP_BOXES || offset + 8 > file.size) return null;
    const head = await readBytes(file, offset, Math.min(file.size, offset + 16));
    const view = new DataView(head.buffer);
    let size = view.getUint32(0);
    const type = typeAt(head, 4);
    if (size === 1) {
      if (head.length < 16) return null;
      size = Number(view.getBigUint64(8));
    } else if (size === 0) {
      size = file.size - offset; // runs to the end of the file
    }
    if (size < 8 || offset + size > file.size) return null;
    boxes.push({ type, start: offset, end: offset + size });
    offset += size;
  }
  return boxes;
}

// Adds `shift` to every chunk offset in [from, to) inside moov (in place).
// false when an offset would no longer fit a 32-bit stco.
function patchChunkOffsets(moov, from, to, shift) {
  const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const walk = (start, end) => {
    let i = start;
    while (i + 8 <= end) {
      let size = view.getUint32(i);
      const type = typeAt(moov, i + 4);
      let header = 8;
      if (size === 1) {
        if (i + 16 > end) return false;
        size = Number(view.getBigUint64(i + 8));
        header = 16;
      } else if (size === 0) {
        size = end - i;
      }
      if (size < header || i + size > end) return false;
      if (CONTAINERS.has(type)) {
        if (!walk(i + header, i + size)) return false;
      } else if (type === "stco" || type === "co64") {
        const wide = type === "co64";
        const count = view.getUint32(i + header + 4);
        const first = i + header + 8;
        if (first + count * (wide ? 8 : 4) > i + size) return false;
        for (let k = 0; k < count; k++) {
          const at = first + k * (wide ? 8 : 4);
          const value = wide ? Number(view.getBigUint64(at)) : view.getUint32(at);
          if (value < from || value >= to) continue;
          const moved = value + shift;
          if (wide) view.setBigUint64(at, BigInt(moved));
          else if (moved > 0xffffffff) return false;
          else view.setUint32(at, moved);
        }
      }
      i += size;
    }
    return true;
  };
  return walk(0, moov.length);
}

// A fast-start copy of `file` built from slices of it, or null when it's
// already fast start or can't be done safely.
export async function fastStartByReference(file) {
  try {
    if (!/^video\/(mp4|quicktime)$/.test(file?.type || "")) return null;
    const boxes = await topLevelBoxes(file);
    if (!boxes) return null;
    if (boxes.some((b) => b.type === "moof")) return null; // fragmented: plays as it streams
    const moovIndex = boxes.findIndex((b) => b.type === "moov");
    const firstMdat = boxes.findIndex((b) => b.type === "mdat");
    if (moovIndex < 0 || firstMdat < 0 || moovIndex < firstMdat) return null;
    const moovBox = boxes[moovIndex];
    const moovSize = moovBox.end - moovBox.start;
    if (moovSize > MAX_MOOV_BYTES) return null;
    const insertAt = boxes[firstMdat].start;
    const moov = await readBytes(file, moovBox.start, moovBox.end);
    // Everything between the new moov position and the old one moves down
    // by the moov's size; what came after the old moov doesn't move.
    const moovHeader = new DataView(moov.buffer).getUint32(0) === 1 ? 16 : 8;
    if (!patchChunkOffsets(moov.subarray(moovHeader), insertAt, moovBox.start, moovSize)) return null;
    const parts = [file.slice(0, insertAt), moov, file.slice(insertAt, moovBox.start)];
    if (moovBox.end < file.size) parts.push(file.slice(moovBox.end));
    // Labelled MP4 as before (#129): an iPhone .mov is the same layout, and
    // browsers play it as MP4.
    const name = file.name.replace(/\.[^.]+$/, "") + ".mp4";
    return new File(parts, name, { type: "video/mp4" });
  } catch {
    return null;
  }
}
