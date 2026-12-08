// ラフ案の見比べ：構図の案（2〜4案）を、大きな面・明暗・文字の位置だけの縮小ラフにして横に並べる（Windows / Mac 共通）
// 利用者が見立て・構図を言葉で選べないときに、言葉の代わりに絵で選んでもらう（docs/create_hearing.md の「言葉にならないときの支え」）
// 使い方（graphics_template フォルダで）：node tools/rough.mjs <作品名>
//   読む：<作品>/roughs.json（AI が書く。形は下の「roughs.json の形」）と、design.json の形式（紙面の大きさ）
//   作る：<作品>/review/roughs.png（案を横に並べ、下に A・B・C と名前・一行の説明）
// roughs.json の形：
//   { "roughs": [ { "name": "一本の線", "note": "細い線1本が包丁と文字をつなぐ", "shapes": [ … ] }, … ] }
//   shapes は上に書いたものが手前。座標は紙面の単位（A4 は mm、SNS は px）。色は tone（0＝白〜1＝黒）か color（#RRGGBB）
//     { "type": "rect", "box": { x, y, w, h } | "full", "tone": 0.2, "radius": 3 }   面・台・写真の置き場
//     { "type": "ellipse", "box": { x, y, w, h }, "tone": 0.8 }                      丸い主役・光だまり
//     { "type": "glow", "box": { x, y, w, h }, "tone": 0 }                           ぼかした光（中心ほど濃い）
//     { "type": "line", "points": [[x, y], …], "width": 1, "tone": 1 }               線・視線・境目
//     { "type": "poly", "points": [[x, y], …], "tone": 0.6 }                         斜めの面・分割
//     { "type": "text", "box": { x, y, w, h }, "label": "商品名", "tone": 0.9 }       文字の置き場（文言そのものではなく役目の名前）
import { readFileSync, writeFileSync, rmSync, existsSync, mkdirSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, fail, loadDesign, openBrowser } from "./lib.mjs";

const PANEL = 360;   // 1案の横幅（px）
const TYPES = ["rect", "ellipse", "glow", "line", "poly", "text"];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const isHex = (c) => /^#[0-9a-fA-F]{6}$/.test(c);

// 形の色：color（#RRGGBB）か tone（0〜1 の灰色）
function paint(s, where) {
  if (s.color !== undefined) { if (!isHex(s.color)) throw new Error(`${where}：color は #RRGGBB で書いてください（${JSON.stringify(s.color)}）`); return s.color; }
  const t = s.tone ?? 0.5;
  if (typeof t !== "number" || t < 0 || t > 1) throw new Error(`${where}：tone は 0（白）〜1（黒）の数で書いてください（${JSON.stringify(t)}）`);
  const v = Math.round(255 * (1 - t)).toString(16).padStart(2, "0");
  return `#${v}${v}${v}`;
}

// 1案を SVG の中身にする。W・H は紙面の大きさ
export function roughSvg(rough, W, H, where = "案") {
  if (!Array.isArray(rough.shapes) || !rough.shapes.length) throw new Error(`${where}：shapes（形の一覧）がありません`);
  const parts = [], defs = [];
  const num = (v) => +(+v).toFixed(2);
  const boxOf = (s, w) => {
    if (s.box === "full") return { x: 0, y: 0, w: W, h: H };
    const b = s.box;
    if (!b || ![b.x, b.y, b.w, b.h].every((v) => typeof v === "number")) throw new Error(`${w}：box は { "x", "y", "w", "h" }（数）か "full" で書いてください`);
    return b;
  };
  const ptsOf = (s, w, min) => {
    if (!Array.isArray(s.points) || s.points.length < min || !s.points.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number"))) throw new Error(`${w}：points は [[x, y], …] で ${min} 点以上書いてください`);
    return s.points.map((p) => `${num(p[0])},${num(p[1])}`).join(" ");
  };
  // 上に書いたものが手前なので、下から描く
  [...rough.shapes].reverse().forEach((s, ri) => {
    const i = rough.shapes.length - 1 - ri, w = `${where}の shapes[${i}]`;
    if (!TYPES.includes(s.type)) throw new Error(`${w}：type は ${TYPES.join("・")} のどれかです（${JSON.stringify(s.type)}）`);
    const fill = paint(s, w);
    if (s.type === "rect") { const b = boxOf(s, w); parts.push(`<rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.w)}" height="${num(b.h)}" rx="${num(s.radius ?? 0)}" fill="${fill}"/>`); }
    else if (s.type === "ellipse") { const b = boxOf(s, w); parts.push(`<ellipse cx="${num(b.x + b.w / 2)}" cy="${num(b.y + b.h / 2)}" rx="${num(b.w / 2)}" ry="${num(b.h / 2)}" fill="${fill}"/>`); }
    else if (s.type === "glow") {
      const b = boxOf(s, w), id = `g${i}`;
      defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${fill}" stop-opacity="0.9"/><stop offset="1" stop-color="${fill}" stop-opacity="0"/></radialGradient>`);
      parts.push(`<ellipse cx="${num(b.x + b.w / 2)}" cy="${num(b.y + b.h / 2)}" rx="${num(b.w / 2)}" ry="${num(b.h / 2)}" fill="url(#${id})"/>`);
    } else if (s.type === "line") parts.push(`<polyline points="${ptsOf(s, w, 2)}" fill="none" stroke="${fill}" stroke-width="${num(s.width ?? W / 200)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    else if (s.type === "poly") parts.push(`<polygon points="${ptsOf(s, w, 3)}" fill="${fill}"/>`);
    else if (s.type === "text") {
      // 文字の置き場：役目の名前を、box の高さに合わせた大きさで置く（文言そのものは注文書で決める）
      const b = boxOf(s, w);
      if (!s.label) throw new Error(`${w}：text には label（商品名・キャッチなど、文字の役目の名前）を書いてください`);
      const size = Math.min(b.h * 0.8, (b.w / Math.max(1, [...String(s.label)].length)) * 0.95);
      parts.push(`<text x="${num(b.x)}" y="${num(b.y + b.h / 2)}" dominant-baseline="central" font-family="Noto Sans JP" font-weight="700" font-size="${num(size)}" fill="${fill}">${esc(s.label)}</text>`);
    }
  });
  return `<defs>${defs.join("")}</defs>${parts.join("")}`;
}

// roughs.json を読んで確かめる（エラーは日本語で投げる）
export function readRoughs(dir) {
  const file = join(dir, "roughs.json");
  if (!existsSync(file)) throw new Error(`roughs.json がありません。作品フォルダに書いてから実行してください（形は tools/rough.mjs の先頭）`);
  let j;
  try { j = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new Error(`roughs.json の書き方に誤りがあります（${e.message}）`); }
  const list = j.roughs;
  if (!Array.isArray(list) || list.length < 2 || list.length > 4) throw new Error("roughs.json の roughs は 2〜4 案で書いてください");
  list.forEach((r, i) => { if (!r.name) throw new Error(`案 ${String.fromCharCode(65 + i)}：name（案の名前）がありません`); });
  return list;
}

// 見比べの HTML（案を横に並べ、下に記号・名前・説明）
export function roughSheet(list, W, H, fontsHref) {
  const ph = Math.round((PANEL * H) / W);
  const cells = list.map((r, i) => {
    const mark = String.fromCharCode(65 + i);
    return `<figure><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${PANEL}" height="${ph}"><rect width="${W}" height="${H}" fill="#FFFFFF"/>${roughSvg(r, W, H, `案 ${mark}（${r.name}）`)}</svg>
<figcaption><b>${mark}　${esc(r.name)}</b>${r.note ? `<span>${esc(r.note)}</span>` : ""}</figcaption></figure>`;
  }).join("");
  return `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${fontsHref}">
<style>body{margin:0;background:#E9E9EC;font-family:'Noto Sans JP',sans-serif}#sheet{display:inline-flex;gap:24px;padding:24px}
figure{margin:0;width:${PANEL}px}svg{display:block;box-shadow:0 2px 10px rgba(0,0,0,.18)}figcaption{margin-top:10px;font-size:15px;line-height:1.5;color:#222}figcaption b{display:block;font-size:17px}figcaption span{display:block;color:#555}</style>
<div id="sheet">${cells}</div>`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const name = process.argv[2] || fail("使い方：node tools/rough.mjs <作品名>（作品フォルダの roughs.json から review/roughs.png を作る）");
  const { dir, design } = loadDesign(name, { layers: false, contents: false });
  let list;
  try { list = readRoughs(dir); } catch (e) { fail(e.message); }
  // 紙面の大きさ（components/engine.js の pageSize と同じ決め方）
  const f = design.format, SIZES = { A3: [297, 420], A4: [210, 297], A5: [148, 210] };
  const [W, H] = f.widthPx ? [f.widthPx, f.heightPx] : f.widthMm ? [f.widthMm, f.heightMm] : f.orientation === "landscape" ? [...SIZES[f.size]].reverse() : SIZES[f.size];
  const review = join(dir, "review"), html = join(review, "_roughs.html"), png = join(review, "roughs.png");
  mkdirSync(review, { recursive: true });
  try { writeFileSync(html, roughSheet(list, W, H, relative(review, join(ROOT, "fonts", "fonts.css")).split("\\").join("/"))); } catch (e) { fail(e.message); }
  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 2000, height: 1200 });
    await page.goto(pathToFileURL(html).href, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const el = await page.$("#sheet");
    await el.screenshot({ path: png });
  } finally {
    await browser.close();
    rmSync(html, { force: true });
  }
  console.log(`ラフ案を並べました：${relative(ROOT, png)}（${list.length} 案）`);
  console.log("  利用者には「review/roughs.png をダブルクリックで開き、A・B・C から選んでください」と伝える");
}
