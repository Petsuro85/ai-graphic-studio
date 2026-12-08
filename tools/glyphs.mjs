// 文字の輪郭（パス）を書体から取り出す（opentype.js 2.0.0・wawoff2 2.0.1。Windows / Mac 共通）
// lib.mjs の renderDesign が、組み立ての前に呼ぶ。文字の並び（縮み・詰め・弧）はブラウザが決め、
// 「文字の形で切り抜く」所（文字の中の写真 fill.image・台紙のくり抜き knockout）だけ、1文字ずつこの輪郭に置き換える
// 理由：Chrome は文字そのものを切り抜きの形として PDF に書くが、Mac のプレビューではその一部が四角のまま出る（2026-11-05 に確認）。
//       輪郭のパスで切り抜けば、どの閲覧ソフトでも同じに出る
// 戻り値 { "<書体>/<太さ>/<文字>": "<1000 の大きさ・原点はベースラインの左端の SVG の d>" }。入っていない文字は含めない
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { ROOT } from "./lib.mjs";

const require = createRequire(import.meta.url);
export const GLYPH_SIZE = 1000;

// fonts.css から、書体・太さ・ファイル・入っている文字の範囲（unicode-range）を読む
let FACES = null;
function faces() {
  if (FACES) return FACES;
  const css = readFileSync(join(ROOT, "fonts", "fonts.css"), "utf8");
  const range = (r) => { const [a, z] = r.trim().replace(/^U\+/i, "").split("-"); return [parseInt(a.replace(/\?/g, "0"), 16), parseInt((z ?? a).replace(/\?/g, "F"), 16)]; };
  FACES = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, b]) => ({
    family: (b.match(/font-family:\s*['"]?([^;'"]+)/) || [])[1], weight: +(b.match(/font-weight:\s*(\d+)/) || [])[1],
    url: (b.match(/url\(['"]?([^)'"]+)/) || [])[1], ranges: ((b.match(/unicode-range:\s*([^;]+)/) || [])[1] || "U+0-10FFFF").split(",").map(range),
  }));
  return FACES;
}
const faceFor = (family, weight, ch) => { const cp = ch.codePointAt(0); return faces().find((f) => f.family === family && f.weight === weight && f.ranges.some(([a, z]) => cp >= a && cp <= z)); };

// 文字の形で切り抜く要素（fill.image・knockout）が出す文字と書体を集める
export function glyphNeeds(design) {
  const need = new Map();   // "書体/太さ" → Set(文字)
  const get = (path) => path.split(".").reduce((o, k) => o?.[k], design);
  for (const e of (design.layers || []).flatMap((l) => l.elements || [])) {
    if (!(e.fill?.image || e.knockout)) continue;
    const v = e.text ?? (e.bind ? get(e.bind) : "");
    const str = Array.isArray(v) ? v.join(e.joiner ?? "　") : String(v ?? "");
    const f = design.fonts?.[e.font];
    if (!f) continue;
    const key = `${f.family}/${f.weight}`;
    if (!need.has(key)) need.set(key, new Set());
    for (const ch of str) if (!/\s/.test(ch)) need.get(key).add(ch);
  }
  return need;
}

export async function glyphsFor(design) {
  const need = glyphNeeds(design), out = {};
  if (!need.size) return out;
  let opentype, wawoff2;
  try { opentype = require("opentype.js"); wawoff2 = require("wawoff2"); }
  catch { return out; }   // npm install 前：切り抜きは文字のまま（engine が注意を出す）
  const fonts = new Map();
  const fontOf = async (face) => {
    if (!fonts.has(face.url)) {
      const buf = readFileSync(join(ROOT, "fonts", face.url)), raw = face.url.endsWith(".woff2") ? await wawoff2.decompress(buf) : buf;
      fonts.set(face.url, opentype.parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
    }
    return fonts.get(face.url);
  };
  for (const [key, chars] of need) {
    const [family, w] = key.split("/"), weight = +w;
    for (const ch of chars) {
      const face = faceFor(family, weight, ch);
      if (!face) continue;
      const g = (await fontOf(face)).charToGlyph(ch);
      if (g.index === 0) continue;
      out[`${key}/${ch}`] = g.getPath(0, 0, GLYPH_SIZE).toPathData(1);
    }
  }
  return out;
}
