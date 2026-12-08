// 作品の要素の一覧（名札・種類・位置・中身・作り方）を表にして出す（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/outline.mjs <作品名> [--json]
//   修正の前に読む。design.json 全体を読まずに、直す要素（名札の名前）と、その要素の書き方を見つけるため
//   位置・大きさは、組み立てた結果（review/check.json）があればその実際の範囲、なければ design.json の box
//   custom の中身・写真のデータは出さない（大きさとファイルの場所だけ）
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, fail } from "./lib.mjs";

const cut = (s, n = 24) => { s = String(s ?? "").replace(/\s+/g, " "); return s.length > n ? s.slice(0, n) + "…" : s; };
const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
const r1 = (v) => Math.round(v * 10) / 10;

export function outline(dir) {
  const file = join(dir, "design.json");
  if (!existsSync(file)) throw new Error(`${file} がありません`);
  const d = JSON.parse(readFileSync(file, "utf8")), get = (p) => p.split(".").reduce((o, k) => o?.[k], d);
  let checked = null;
  try { checked = JSON.parse(readFileSync(join(dir, "review", "check.json"), "utf8")); } catch { /* 組み立て前 */ }
  const seen = new Map((checked?.elements || []).map((e) => [e.id, e]));
  const stale = checked && existsSync(join(dir, "review", "check.json")) && statSync(file).mtimeMs > statSync(join(dir, "review", "check.json")).mtimeMs + 1000;
  const issues = new Map();
  for (const x of [...(checked?.errors || []).map((e) => ({ ...e, k: "✕" })), ...(checked?.warnings || []).map((e) => ({ ...e, k: "△" }))]) issues.set(x.id, [...(issues.get(x.id) || []), x.k]);
  const rows = [];
  for (const layer of d.layers || []) for (const e of layer.elements || []) {
    const s = seen.get(e.id), b = e.box === "full" ? "全面" : e.box ? `${r1(e.box.x)},${r1(e.box.y)} ${r1(e.box.w)}×${r1(e.box.h)}` : "";
    const where = s ? `${r1(s.x)},${r1(s.y)} ${r1(s.w)}×${r1(s.h)}` : b;
    let what = "";
    if (e.bind) { const v = get(e.bind); what = `${e.bind}「${cut(Array.isArray(v) ? v.join("・") : typeof v === "object" ? JSON.stringify(v) : v)}」`; }
    else if (e.text !== undefined) what = `text「${cut(e.text)}」`;
    else if (e.type === "custom") what = e.svgFile ? `${e.svgFile}（${existsSync(join(dir, e.svgFile)) ? kb(statSync(join(dir, e.svgFile)).size) : "ファイルなし"}）` : `svg ${kb(Buffer.byteLength(e.svg || ""))}`;
    else if (e.src !== undefined) what = `src ${e.src || "（未設定）"}${d.images?.[e.src] ? `（${d.images[e.src]}）` : ""}`;
    else if (e.fill) what = `fill ${typeof e.fill === "string" ? e.fill : "…"}`;
    const opts = ["outline", "shadow", "extrude", "arc", "knockout", "panel", "rotate", "opacity", "clip", "fit", "frame", "sketch"].filter((k) => e[k] !== undefined && e[k] !== false);
    if (e.fill && typeof e.fill === "object") opts.push(e.fill.image ? "fill.image" : "fill.gradient");
    const how = e.gen ? `${e.gen.script}${e.gen.params ? ` ${cut(JSON.stringify(e.gen.params), 60)}` : ""}` : "";
    rows.push({ layer: layer.id ?? layer.name ?? layer.label ?? "", id: e.id, type: e.type, where, what, opts: opts.join("・"), how, check: (issues.get(e.id) || []).join("") });
  }
  return { title: d.title || "", rows, measured: Boolean(checked), stale };
}

const md = (s) => String(s || "").replace(/\|/g, "／");
export function renderOutline(o, name) {
  const L = [`# ${name} の要素（${o.rows.length} 個）${o.title ? `：${md(o.title)}` : ""}`, "",
    o.measured ? `位置・大きさは組み立てた結果（review/check.json）${o.stale ? "。**design.json の方が新しいので、build で組み立て直すと正しくなる**" : ""}。単位は紙面（mm・px）。左上の位置 x,y と幅×高さ。` : "位置・大きさは design.json の box（まだ組み立てていない）。単位は紙面（mm・px）。",
    "直すときは、名札の名前で design.json の該当要素だけを開く。作り方（gen.params）がある要素は、その数を変えて node tools/generate.mjs で作り直す。", "",
    "| 層 | 名札 | 種類 | 位置・大きさ | 中身 | 指定 | 作り方 | 検査 |", "|---|---|---|---|---|---|---|---|"];
  for (const r of o.rows) L.push(`| ${md(r.layer)} | ${md(r.id)} | ${r.type} | ${r.where} | ${md(r.what)} | ${md(r.opts)} | ${md(r.how)} | ${r.check} |`);
  return L.join("\n") + "\n";
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), name = args.find((a) => !a.startsWith("--"));
  if (!name) fail("使い方：node tools/outline.mjs <作品名> [--json]");
  try {
    const o = outline(resolve(ROOT, name));
    console.log(args.includes("--json") ? JSON.stringify(o, null, 2) : renderOutline(o, name));
  } catch (e) { fail(e.message); }
}
