// スタイル × 型 の見本帳を作る（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/samples.mjs
//   styles/sample/sample.json（架空の商品）を、すべてのスタイルと型の組み合わせで組み立てる
//   styles/samples/<型id>__<スタイルid>.jpg（長辺 560px）と、一覧の styles/samples.html ができる（配布物に含めるので小さく作る）
//   HTML はダブルクリックで見られる。上のボタンで形式（A4縦・A4横・SNS）を切り替える
//   スタイル・型を足したり変えたりしたら作り直す
import { writeFileSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, openBrowser, loadAssets, renderDesign } from "./lib.mjs";
import { compose, catalog } from "./compose.mjs";

const { categories, styles, layouts, formats } = catalog();
const srcDir = join(ROOT, "styles", "sample"), outDir = join(ROOT, "styles", "samples");
const src = JSON.parse(readFileSync(join(srcDir, "sample.json"), "utf8"));
rmSync(outDir, { recursive: true, force: true }); mkdirSync(outDir, { recursive: true });

const browser = await openBrowser(), results = {};
try {
  for (const ly of layouts) for (const st of styles) {
    const fm = formats.find((f) => f.id === ly.format);
    const design = compose({ ...src, format: fm.format }, st.id, ly.id);
    const { assets } = loadAssets(srcDir, design);
    const r = await renderDesign(browser, srcDir, design, assets);
    const px = Math.round((560 * r.W) / Math.max(r.W, r.H));
    await r.page.setViewport({ width: px, height: Math.round((px * r.H) / r.W) });
    await r.page.evaluate((px) => { const s = document.querySelector("svg"); s.style.width = px + "px"; s.style.height = "auto"; s.style.display = "block"; }, px);
    await r.page.screenshot({ path: join(outDir, `${ly.id}__${st.id}.jpg`), type: "jpeg", quality: 72 });
    await r.page.close();
    results[`${ly.id}__${st.id}`] = r;
    const warns = r.warnings.filter((w) => !w.msg.startsWith("枠に合わせて"));   // 縮めただけの知らせは見本帳では出さない
    r.notes = warns;
    console.log(`${ly.name} × ${st.name}：${r.errors.length ? `✕ ${r.errors.map((e) => `${e.id}：${e.msg}`).join(" / ")}` : "検査 問題なし"}${warns.length ? `（注意：${warns.map((w) => `${w.id}：${w.msg}`).join(" / ")}）` : ""}`);
  }
} finally {
  rmSync(join(srcDir, "review"), { recursive: true, force: true });
  await browser.close();
}

const cat = Object.fromEntries(categories.map((c) => [c.id, c.name]));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
writeFileSync(join(ROOT, "styles", "samples.html"), `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>スタイルと型の見本帳</title>
<link rel="stylesheet" href="../fonts/fonts.css">
<style>
  :root { --bg: #f2f2f4; --card: #fff; --ink: #1d1d1f; --sub: #6b6b70; --line: #dcdce0; }
  body { margin: 0; background: var(--bg); color: var(--ink); font-family: 'Noto Sans JP', sans-serif; }
  header { padding: 24px 24px 8px; } h1 { margin: 0 0 6px; font-size: 22px; } header p { margin: 0; color: var(--sub); font-size: 14px; }
  .wrap { overflow-x: auto; padding: 16px 24px 32px; }
  table { border-collapse: separate; border-spacing: 14px; }
  th { text-align: left; vertical-align: bottom; font-weight: 700; }
  th .cat { display: inline-block; font-size: 11px; color: var(--sub); border: 1px solid var(--line); border-radius: 99px; padding: 1px 8px; margin-bottom: 4px; }
  th .name { font-size: 16px; } th .sum { font-size: 12px; color: var(--sub); font-weight: 400; margin-top: 2px; max-width: 220px; }
  th .id { font-family: 'Space Mono', monospace; font-size: 11px; color: var(--sub); font-weight: 400; }
  th.row { vertical-align: middle; width: 150px; }
  td { vertical-align: top; }
  td a { display: block; width: 220px; background: var(--card); box-shadow: 0 2px 10px rgba(0,0,0,.12); }
  td img { display: block; width: 100%; height: auto; }
  nav { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 24px 0; }
  nav a { font-size: 13px; color: var(--ink); text-decoration: none; border: 1px solid var(--line); background: var(--card); border-radius: 99px; padding: 4px 12px; }
  tr.head th { position: sticky; top: 0; background: var(--bg); z-index: 1; padding-bottom: 6px; }
  th.cathead { font-size: 18px; padding-top: 18px; border-bottom: 1px solid var(--line); }
  th.cathead span { font-size: 13px; font-weight: 400; color: var(--sub); margin-left: 12px; }
  td a { width: var(--tw); }
  .tabs { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 24px 0; }
  .tabs button { font: inherit; font-size: 14px; font-weight: 700; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); color: var(--ink); cursor: pointer; }
  .tabs button span { font-weight: 400; color: var(--sub); margin-left: 8px; font-size: 12px; }
  .tabs button[aria-pressed=true] { background: var(--ink); color: #fff; border-color: var(--ink); } .tabs button[aria-pressed=true] span { color: #ccc; }
  td .ok { font-size: 12px; color: var(--sub); margin-top: 6px; } td .ng { font-size: 12px; color: #c62828; margin-top: 6px; }
</style></head><body>
<header><h1>スタイルと型の見本帳</h1>
<p>同じ架空の商品を、スタイル（見た目・縦）× 型（レイアウト・横）のすべての組み合わせで作った見本です。画像を押すと大きく見られます。上のボタンで形式（A4縦・A4横・SNS）を切り替えられます。選ぶときは「スタイルの名前」と「型の名前」をAIに伝えてください。</p></header>
<div class="tabs">${formats.map((f, i) => `<button data-f="${f.id}" aria-pressed="${i === 0}">${esc(f.name)}<span>${layouts.filter((l) => l.format === f.id).length}型</span></button>`).join("")}</div>
${formats.map((f, i) => {
  const ls = layouts.filter((l) => l.format === f.id), [w, h] = f.format.unit === "px" ? [f.format.widthPx, f.format.heightPx] : f.format.orientation === "landscape" ? [297, 210] : [210, 297];
  const tw = w > h ? 240 : w === h ? 200 : 170;
  return `<section id="fmt-${f.id}"${i ? " hidden" : ""}>
<nav>${categories.map((c) => `<a href="#${f.id}-${c.id}">${esc(c.name)}</a>`).join("")}</nav>
<div class="wrap"><table style="--tw:${tw}px">
<tr class="head"><th></th>${ls.map((l) => `<th><div class="name">${esc(l.name)}</div><div class="sum">${esc(l.summary)}</div><div class="id">${l.id}</div></th>`).join("")}</tr>
${categories.map((c) => `<tr id="${f.id}-${c.id}"><th class="cathead" colspan="${ls.length + 1}">${esc(c.name)}<span>${esc(c.summary)}</span></th></tr>
${styles.filter((s) => s.category === c.id).map((s) => `<tr><th class="row"><div class="name">${esc(s.name)}</div><div class="sum">${esc(s.summary)}</div><div class="id">${s.id}</div></th>${ls.map((l) => {
  const r = results[`${l.id}__${s.id}`], file = `samples/${l.id}__${s.id}.jpg`;
  return `<td><a href="${file}" target="_blank"><img src="${file}" alt="${esc(s.name)} × ${esc(l.name)}" loading="lazy"></a><div class="${r.errors.length ? "ng" : "ok"}">${r.errors.length ? `検査 ✕ ${r.errors.length}件` : "検査 問題なし"}${r.notes.length ? `・注意 ${r.notes.length}件` : ""}</div></td>`;
}).join("")}</tr>`).join("\n")}`).join("\n")}
</table></div></section>`;
}).join("\n")}
<script>
  for (const b of document.querySelectorAll(".tabs button")) b.onclick = () => {
    for (const x of document.querySelectorAll(".tabs button")) x.setAttribute("aria-pressed", x === b);
    for (const s of document.querySelectorAll("section")) s.hidden = s.id !== "fmt-" + b.dataset.f;
  };
</script></body></html>
`);
console.log("見本帳を作りました：styles/samples.html");
