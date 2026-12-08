// design.json の中にある大きな custom の中身（svg）を、作品の assets/gen/ の SVG に移す（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/split_svg.mjs <作品名> [--min 4] [--apply]
//   --apply がなければ、移す要素と減る大きさを表示するだけ。--min は移す大きさの下限（KB。初期 4）
//   第3段階より前に作った作品を軽くするための道具。新しく生成した中身は generate.mjs が最初から assets/gen/ に書く
// - 移した後の要素は svgFile（ファイルの場所）を持ち、svg を持たない。組み立て・検査・書き出しは loadDesign が中身を読み込むので今までどおり
// - 書き込む前に、移したファイルから読み戻した中身が元と1文字も違わないことを確かめる。違えば何も書かない
// - 承認の控え（approved.json）・ほかの要素・product・store には触らない
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, fail } from "./lib.mjs";
import { GEN_DIR, genName, wrapSvg, unwrapSvg } from "./gen.mjs";

import { pageSize } from "./page.mjs";
const pageOf = (f) => pageSize(f);

export function splitSvg(dir, { min = 4, apply = false } = {}) {
  const file = join(dir, "design.json");
  if (!existsSync(file)) throw new Error(`${file} がありません`);
  const text = readFileSync(file, "utf8"), d = JSON.parse(text), [W, H] = pageOf(d.format);
  // svg と svgFile の両方がある要素（移した後に古い形のスクリプトで作り直した）は、大きさによらず新しい svg でその要素のファイルを上書きする
  const targets = (d.layers || []).flatMap((l) => l.elements || []).filter((e) => e.type === "custom" && typeof e.svg === "string" && (e.svgFile || Buffer.byteLength(e.svg) >= min * 1024));
  const files = targets.map((e) => ({ e, rel: e.svgFile || `${GEN_DIR}/${genName(e.id)}.svg`, own: Boolean(e.svgFile), body: wrapSvg(e.svg, W, H) }));
  const clash = files.find(({ rel, own }, i) => files.findIndex((f) => f.rel === rel) !== i || (!own && existsSync(join(dir, rel))));
  if (clash) throw new Error(`${clash.rel} がもうあります（同じ名前になる要素があるか、前に移した残り）。手で確かめてください`);
  for (const f of files) if (unwrapSvg(f.body) !== f.e.svg) throw new Error(`「${f.e.id}」の中身を、元と同じに読み戻せません。移しません`);
  const before = Buffer.byteLength(text);
  for (const { e, rel } of files) { delete e.svg; e.svgFile = rel; }
  const next = JSON.stringify(d, null, 2) + "\n";
  if (apply && files.length) {
    mkdirSync(join(dir, ...GEN_DIR.split("/")), { recursive: true });
    for (const f of files) writeFileSync(join(dir, f.rel), f.body);
    writeFileSync(file, next);
  }
  return { moved: files.map((f) => ({ id: f.e.id, file: f.rel, kb: Math.round(Buffer.byteLength(f.body) / 1024) })), before, after: Buffer.byteLength(next) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), name = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--min");
  if (!name) fail("使い方：node tools/split_svg.mjs <作品名> [--min 4] [--apply]");
  const at = args.indexOf("--min"), min = at >= 0 ? Number(args[at + 1]) : 4, apply = args.includes("--apply");
  try {
    const r = splitSvg(resolve(ROOT, name), { min, apply });
    if (!r.moved.length) { console.log(`移すものはありません（${min}KB 以上の custom の中身がない）`); process.exit(0); }
    console.log(`${apply ? "移しました" : "移すもの"}（${r.moved.length} 個）：\n` + r.moved.map((m) => `  ${m.id} → ${m.file}（${m.kb}KB）`).join("\n"));
    console.log(`design.json：${Math.round(r.before / 1024)}KB → ${Math.round(r.after / 1024)}KB`);
    if (!apply) console.log("実際に移すには --apply を付けて実行してください");
  } catch (e) { fail(e.message); }
}
