// PNG の読み書き（Node だけで動く。8bit の RGBA で書き、8bit の グレー・RGB・RGBA（インターレースなし）を読む）
// gen.stipple（写真から点描）・gen.texture（紙の質感）と tools/generate.mjs が使う
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";

// CRC32（zlib.crc32 がない古い Node でも動くように自前で持つ）
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

// rgba：w×h×4 の Buffer か Uint8Array。戻り値は PNG の Buffer
export function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h), src = Buffer.from(rgba.buffer ?? rgba, rgba.byteOffset ?? 0, w * h * 4);
  for (let y = 0; y < h; y++) src.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, "ascii"); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
export const writePng = (file, w, h, rgba) => writeFileSync(file, encodePng(w, h, rgba));

// 戻り値 { w, h, data（w×h×4 の RGBA） }。読めない形は日本語のエラー
export const readPng = (file) => decodePng(readFileSync(file), file);
// PNG の Buffer を読む（画面を撮った画像など、ファイルにしないもの）。name はエラーの文に出す名前
export function decodePng(b, file = "画像") {
  if (b.subarray(1, 4).toString("ascii") !== "PNG") throw new Error(`${file} は PNG ではありません。写真・下絵は PNG で使います（JPG・WebP なら PNG に保存し直してください）`);
  let i = 8, w, h, type, depth;
  const idat = [];
  while (i < b.length) {
    const len = b.readUInt32BE(i), t = b.subarray(i + 4, i + 8).toString("ascii"), d = b.subarray(i + 8, i + 8 + len);
    if (t === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; if (d[12]) throw new Error(`${file} はインターレースの PNG なので読めません`); }
    if (t === "IDAT") idat.push(d);
    i += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[type];
  if (depth !== 8 || !ch) throw new Error(`${file} は読めない形の PNG です（8bit のグレー・RGB・RGBA だけ）`);
  const raw = inflateSync(Buffer.concat(idat)), stride = w * ch, out = Buffer.alloc(w * h * 4), prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0, up = prev[x], c = x >= ch ? prev[x - ch] : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      cur[x] = (line[x] + [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][f]) & 255;
    }
    for (let x = 0; x < w; x++) {
      const s = x * ch, o = (y * w + x) * 4;
      if (ch <= 2) { out[o] = out[o + 1] = out[o + 2] = cur[s]; out[o + 3] = ch === 2 ? cur[s + 1] : 255; }
      else { out[o] = cur[s]; out[o + 1] = cur[s + 1]; out[o + 2] = cur[s + 2]; out[o + 3] = ch === 4 ? cur[s + 3] : 255; }
    }
    prev.set(cur);
  }
  return { w, h, data: out };
}
