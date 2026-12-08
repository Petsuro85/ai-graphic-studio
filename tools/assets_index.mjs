// 作業場所の素材（画像）を集めて、一覧（assets_index）を作る（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/assets_index.mjs [作業場所のフォルダ]   … 省略時はこの道具がある場所
//         --no-thumbs を付けると、縮小画像を作らない（作り置きがあれば使う）
// 出力（作業場所の直下）：
//   assets_index.html          … ダブルクリックで開く一覧（縮小画像・検索・絞り込み・元の画像へのリンク）
//   assets_index.md            … AI が素材を探すときに読む表
//   works_index/asset_thumbs/  … 一覧用の小さな画像（JPG。背景を透明にできる素材は PNG）。元が変わっていなければ作り直さない
// 探す場所：common_assets/（共通の素材。下のフォルダも見る）と、作品の assets/（作品の探し方は works_index と同じ）
// - 素材のファイルには何も書き込まない。大きさ（画素）と背景の透明（アルファの有無）は、ファイルの先頭を読んで調べる
// - 「使っている作品」は、作品の design.json の images に書かれた場所から数える。common_assets と同じ名前のファイルを持つ作品は「写しを使っている」として出す
// - 一覧は file:// で開く前提。画像は <img> で表示するだけ（一覧の中で画素を読まない）
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { join, resolve, relative, extname, basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "./lib.mjs";
import { collectWorks, makeThumbFiles } from "./works_index.mjs";
import { hash } from "./gen.mjs";

export const OUT_HTML = "assets_index.html", OUT_MD = "assets_index.md", ASSET_THUMB_DIR = "works_index/asset_thumbs";
const EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);
const MAX_DEPTH = 5;   // common_assets の中を見る深さ（無制限には探さない）
// common_assets の直下のフォルダ＝素材の役割（common_assets/README.md の構成）。ここにないフォルダは「そのほか」
export const ROLES = { backgrounds: "背景", elements: "要素", textures: "質感", products: "商品", people: "人物", characters: "キャラクター（動かす）", brand: "ロゴ",
  drafts: "下絵（形の元）", references: "参考（紙面に置かない）", screens: "画面キャプチャ", illustrations: "絵（使い回し）", video: "動画", audio: "音", _unverified: "未確認（使わない）" };
export const roleOf = (rel) => { const top = rel.split("/")[1] || ""; return rel.startsWith("common_assets/") ? (rel.split("/").length > 2 && ROLES[top]) || "そのほか" : "作品の素材"; };
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };

// ファイルの先頭だけを読む
function head(p, n = 65536) {
  const fd = openSync(p, "r");
  try { const b = Buffer.alloc(n); const len = readSync(fd, b, 0, n, 0); return b.subarray(0, len); } finally { closeSync(fd); }
}

// 画像の大きさ（画素）と、背景を透明にできる形式か（alpha）。読めなければ null
export function imageInfo(p) {
  const ext = extname(p).toLowerCase();
  try {
    if (ext === ".svg") {
      const t = head(p, 4096).toString("utf8"), vb = t.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
      return { width: vb ? Math.round(+vb[1]) : null, height: vb ? Math.round(+vb[2]) : null, alpha: true, kind: "絵（SVG）" };
    }
    const b = head(p);
    if (b.subarray(1, 4).toString("ascii") === "PNG") {
      const type = b[25];
      let trns = false;
      for (let i = 8; i + 8 < b.length;) { const len = b.readUInt32BE(i), t = b.subarray(i + 4, i + 8).toString("ascii"); if (t === "tRNS") trns = true; if (t === "IDAT") break; i += 12 + len; }
      return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), alpha: type === 4 || type === 6 || trns, kind: "写真・画像" };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i + 9 < b.length;) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1], len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5), alpha: false, kind: "写真・画像" };
        i += 2 + len;
      }
      return { width: null, height: null, alpha: false, kind: "写真・画像" };
    }
    if (b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP") {
      const c = b.subarray(12, 16).toString("ascii");
      if (c === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3), alpha: Boolean(b[20] & 0x10), kind: "写真・画像" };
      if (c === "VP8L") { const v = b.readUInt32LE(21); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1, alpha: Boolean((v >> 28) & 1), kind: "写真・画像" }; }
      if (c === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, alpha: false, kind: "写真・画像" };
    }
  } catch { /* 読めない画像は下で null */ }
  return null;
}

function walk(dir, depth, out) {
  let names;
  try { names = readdirSync(dir); } catch { return; }
  for (const n of names.sort()) {
    if (n.startsWith(".") || n.startsWith("_")) continue;
    const p = join(dir, n);
    if (isDir(p)) { if (depth < MAX_DEPTH) walk(p, depth + 1, out); }
    else if (EXT.has(extname(n).toLowerCase())) out.push(p);
  }
}

// 素材を集める。{ assets: [{ path, folder, place（共通・作品）, work, name, ext, bytes, width, height, alpha, kind, usedBy, copies }], warnings }
export function collectAssets(base) {
  const warnings = [], files = [];
  const common = join(base, "common_assets");
  walk(common, 0, files);
  const { works } = collectWorks(base);
  for (const w of works) walk(join(base, w.path, "assets"), 2, files);
  // design.json の images から、どの作品がどの素材を使っているか
  const used = new Map(), names = new Map();
  for (const w of works) {
    let d;
    try { d = JSON.parse(readFileSync(join(base, w.path, "design.json"), "utf8")); } catch { continue; }
    for (const rel of Object.values(d.images || {})) {
      if (typeof rel !== "string" || !rel) continue;
      const p = resolve(base, w.path, rel);
      used.set(p, [...(used.get(p) || []), w.path]);
      if (!existsSync(p)) warnings.push(`\`${w.path}/\` の design.json に書かれた素材 \`${rel}\` が見つかりません`);
    }
  }
  const assets = [];
  for (const p of [...new Set(files)]) {
    const rel = relative(base, p).split("\\").join("/"), inCommon = rel.startsWith("common_assets/");
    const work = inCommon ? "" : works.find((w) => rel.startsWith(w.path + "/assets/"))?.path || "";
    const info = imageInfo(p);
    if (!info) warnings.push(`\`${rel}\` の大きさを読めませんでした（壊れているか、対応していない形式）`);
    const a = { path: rel, folder: dirname(rel), role: roleOf(rel), place: inCommon ? "共通" : "作品", work, name: basename(p), ext: extname(p).slice(1).toLowerCase(),
      bytes: statSync(p).size, width: info?.width ?? null, height: info?.height ?? null, alpha: info?.alpha ?? false, kind: info?.kind ?? "不明",
      usedBy: [...new Set(used.get(p) || [])], copies: [], src: p };
    assets.push(a);
    if (!inCommon) names.set(a.name, [...(names.get(a.name) || []), a.work]);
  }
  for (const a of assets) if (a.place === "共通") a.copies = [...new Set((names.get(a.name) || []).filter(Boolean))];
  return { assets, warnings };
}

const md = (s) => String(s || "").replace(/\|/g, "／").replace(/\r?\n/g, " ");
const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(b / 1024))}KB`);
export function renderMarkdown(assets, warnings, when) {
  const L = [`# 素材インデックス（assets_index）`, "", `> \`node tools/assets_index.mjs\` が作った表です（${when}）。素材を足したら作り直してください。`, "",
    `素材 ${assets.length} 件（共通 ${assets.filter((a) => a.place === "共通").length}・作品 ${assets.filter((a) => a.place === "作品").length}）。透明＝背景を透明にできる形式（PNG のアルファ・WebP・SVG）。`, "",
    "| 素材 | 役割 | 種類 | 大きさ | 透明 | 容量 | 使っている作品 |", "|---|---|---|---|---|---|---|"];
  for (const a of assets) L.push(`| \`${a.path}\` | ${a.role} | ${a.kind} | ${a.width && a.height ? `${a.width}×${a.height}` : ""} | ${a.alpha ? "あり" : ""} | ${size(a.bytes)} | ${md([...a.usedBy.map((w) => `\`${w}/\``), ...a.copies.map((w) => `\`${w}/\`（写し）`)].join("・"))} |`);
  if (warnings.length) L.push("", "## 注意", "", ...warnings.map((w) => `- ${w}`));
  return L.join("\n") + "\n";
}

export function renderHtml(assets, warnings, when) {
  const data = assets.map(({ src, ...a }) => a);
  const json = JSON.stringify({ assets: data, warnings, when }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>素材インデックス</title>
<style>
:root { --bg:#f6f4ef; --card:#fff; --ink:#24221f; --sub:#6b665e; --line:#e2ddd3; --accent:#2f6fde; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:14px/1.6 system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI","Meiryo",sans-serif; }
header { position:sticky; top:0; z-index:1; background:rgba(246,244,239,.95); border-bottom:1px solid var(--line); padding:12px 20px; }
h1 { font-size:18px; margin:0 0 8px; } h1 small { font-weight:400; color:var(--sub); font-size:13px; margin-left:8px; } h1 a { font-size:13px; font-weight:400; margin-left:12px; color:var(--accent); }
.bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.bar input, .bar select { font:inherit; padding:6px 10px; border:1px solid var(--line); border-radius:6px; background:#fff; }
.bar input { flex:1 1 220px; min-width:0; }
#count { color:var(--sub); }
main { padding:16px 20px 40px; }
.grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(170px,1fr)); gap:12px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:10px; overflow:hidden; display:flex; flex-direction:column; }
.thumb { display:block; position:relative; aspect-ratio:1/1; color:var(--sub); font-size:12px;
  background-color:#fff; background-image:linear-gradient(45deg,#e7e3da 25%,transparent 25%,transparent 75%,#e7e3da 75%),linear-gradient(45deg,#e7e3da 25%,transparent 25%,transparent 75%,#e7e3da 75%); background-size:16px 16px; background-position:0 0,8px 8px; }
.thumb img { position:absolute; inset:6px; width:calc(100% - 12px); height:calc(100% - 12px); object-fit:contain; display:block; }
.thumb span { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; }
.body { padding:8px 10px 10px; display:flex; flex-direction:column; gap:2px; font-size:12px; }
.name { font-weight:700; word-break:break-all; }
.meta, .folder { color:var(--sub); word-break:break-all; }
.badge { display:inline-block; padding:0 6px; border-radius:99px; font-size:11px; border:1px solid var(--line); color:var(--sub); margin-right:4px; }
.used a { color:var(--accent); text-decoration:none; }
details { margin-top:24px; color:var(--sub); }
.empty { padding:40px; text-align:center; color:var(--sub); }
@media (max-width:520px) { header, main { padding-left:16px; padding-right:16px; } .bar select { flex:1 1 40%; } }
</style>
</head>
<body>
<header>
  <h1>素材インデックス<small id="when"></small><a href="works_index.html">作品の一覧へ</a></h1>
  <div class="bar">
    <input id="q" aria-label="素材を検索" type="search" placeholder="検索（ファイル名・フォルダ・作品名）">
    <select id="role" aria-label="役割"><option value="">すべての役割</option>${[...Object.values(ROLES), "そのほか", "作品の素材"].map((x) => `<option>${x}</option>`).join("")}</select>
    <select id="place" aria-label="置き場所"><option value="">すべての置き場所</option><option>共通</option><option>作品</option></select>
    <select id="kind" aria-label="種類"><option value="">すべての種類</option><option>写真・画像</option><option>絵（SVG）</option></select>
    <select id="alpha" aria-label="透明"><option value="">透明：すべて</option><option value="yes">背景が透明にできる</option><option value="no">透明なし</option></select>
    <select id="used" aria-label="使用"><option value="">使用：すべて</option><option value="yes">作品で使っている</option><option value="no">まだ使っていない</option></select>
    <select id="folder" aria-label="フォルダ"><option value="">すべてのフォルダ</option></select>
    <span id="count"></span>
  </div>
</header>
<main>
  <div class="grid" id="grid"></div>
  <div class="empty" id="empty" hidden>条件に合う素材がありません</div>
  <details id="warn" hidden><summary>注意（<span id="warnCount"></span>件）</summary><ul id="warnList"></ul></details>
</main>
<script type="application/json" id="data">${json}</script>
<script>
const D = JSON.parse(document.getElementById("data").textContent), $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const url = (p) => p.split("/").map(encodeURIComponent).join("/");
const kb = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(b / 1024)) + "KB");
$("when").textContent = "作成 " + D.when + "・" + D.assets.length + "件";
for (const f of [...new Set(D.assets.map((a) => a.folder))].sort()) $("folder").insertAdjacentHTML("beforeend", "<option>" + esc(f) + "</option>");
function card(a) {
  const used = [...a.usedBy.map((w) => '<a href="' + url(w) + '/index.html">' + esc(w) + "</a>"), ...a.copies.map((w) => '<a href="' + url(w) + '/index.html">' + esc(w) + "</a>（写し）")].join("・");
  return '<article class="card"><a class="thumb" href="' + url(a.path) + '" title="元の画像を開く">' + (a.thumb ? '<img loading="lazy" alt="" src="' + url(a.thumb) + '">' : "<span>画像なし</span>") + "</a>" +
    '<div class="body"><div class="name">' + esc(a.name) + '</div><div class="folder">' + esc(a.folder) + "</div>" +
    '<div class="meta"><span class="badge">' + esc(a.role) + "</span>" + (a.alpha ? '<span class="badge">透明</span>' : "") + (a.width ? a.width + "×" + a.height + "・" : "") + kb(a.bytes) + "</div>" +
    (used ? '<div class="used">使用：' + used + "</div>" : "") + "</div></article>";
}
function show() {
  const q = $("q").value.trim().toLowerCase().split(/\\s+/).filter(Boolean), v = (id) => $(id).value;
  const hit = D.assets.filter((a) => (!v("role") || a.role === v("role")) && (!v("place") || a.place === v("place")) && (!v("kind") || a.kind === v("kind")) && (!v("alpha") || (v("alpha") === "yes") === a.alpha) &&
    (!v("used") || (v("used") === "yes") === (a.usedBy.length + a.copies.length > 0)) && (!v("folder") || a.folder === v("folder")) &&
    q.every((k) => [a.path, a.work, ...a.usedBy, ...a.copies].join(" ").toLowerCase().includes(k)));
  $("grid").innerHTML = hit.map(card).join(""); $("empty").hidden = hit.length > 0; $("count").textContent = hit.length + " / " + D.assets.length + "件";
}
for (const id of ["q", "role", "place", "kind", "alpha", "used", "folder"]) $(id).addEventListener("input", show);
if (D.warnings.length) { $("warn").hidden = false; $("warnCount").textContent = D.warnings.length; $("warnList").innerHTML = D.warnings.map((w) => "<li>" + esc(w.replace(/\`/g, "")) + "</li>").join(""); }
show();
</script>
</body>
</html>
`;
}

export async function buildAssetsIndex(base, { thumbs = true, now = new Date() } = {}) {
  const { assets, warnings } = collectAssets(base);
  // 縮小画像の名前：場所から決まる短い番号＋元のファイル名（日本語などは外す）。同じ名前の素材が別のフォルダにあっても重ならない
  const items = assets.map((a) => ({ a, src: a.src, label: a.path, name: `${hash(a.path).toString(36)}_${basename(a.path, extname(a.path)).replace(/[^\w-]/g, "").slice(0, 24) || "img"}.${a.alpha ? "png" : "jpg"}` }));
  const errors = await makeThumbFiles(base, items, { dirRel: ASSET_THUMB_DIR, create: thumbs, max: 320 });
  for (const it of items) if (it.thumb) it.a.thumb = it.thumb;
  const p = (n) => String(n).padStart(2, "0");
  const when = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`;
  const all = [...warnings, ...errors];
  writeFileSync(join(base, OUT_HTML), renderHtml(assets, all, when));
  writeFileSync(join(base, OUT_MD), renderMarkdown(assets, all, when));
  return { assets, warnings: all };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), base = resolve(args.find((a) => !a.startsWith("--")) || ROOT);
  if (!isDir(base)) { console.error(`エラー：フォルダが見つかりません：${base}`); process.exit(1); }
  const { assets, warnings } = await buildAssetsIndex(base, { thumbs: !args.includes("--no-thumbs") });
  console.log(`素材インデックスを作りました：${join(base, OUT_HTML)}（${assets.length}件。共通 ${assets.filter((a) => a.place === "共通").length}・作品 ${assets.filter((a) => a.place === "作品").length}）`);
  console.log(`AI 用の表：${join(base, OUT_MD)}`);
  if (warnings.length) { console.log(`\n注意（${warnings.length}件）：`); for (const w of warnings) console.log("△ " + w.replace(/`/g, "")); }
}
