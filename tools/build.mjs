// design.json から design.svg・index.html・確認画像を作り、検査する（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/build.mjs <作品フォルダ名>
//   <作品>/design.svg       要素ごとにグループ分けした SVG（書体が置き換わっても重ならないよう、約物は詰めない）
//   <作品>/index.html       ダブルクリックで見る確認画面（名札・方眼の切り替えつき）
//   <作品>/review/preview.png       確認画像（150dpi）
//   <作品>/review/thumbnail.png     縮小画像（横 600px。説明なしで、遠目にどう見えるかを確かめる用）
//   <作品>/review/preview_check.png 名札と方眼を重ねた確認画像（AI が配置を確かめる・利用者に位置を聞くとき用）
//   <作品>/review/check.json        検査の結果
// 検査で問題（エラー）があれば終了コード 1。注意だけなら 0
import { writeFileSync, rmSync } from "node:fs";
import { join, basename, relative } from "node:path";
import { refreshIndex, OUT_HTML } from "./works_index.mjs";
import { principleWarnings } from "./principles.mjs";
import { ROOT, loadDesign, loadAssets, openBrowser, renderDesign, pageLabel, previewPx, approvedDiff, portableSvg, fallbackOverlaps, printWarnings, draftImages, DRAFT_DIR, readmeBlanks } from "./lib.mjs";

const name = process.argv[2];
const { dir, design } = loadDesign(name);
const { assets, missing } = loadAssets(dir, design);
const browser = await openBrowser();
try {
  const r = await renderDesign(browser, dir, design, assets);
  // まだない素材は仮画像で表示し、注意にとどめる（書き出しは export.mjs が止める）
  for (const m of missing) r.warnings.unshift({ id: "images", msg: `素材 ${m} がまだないので仮画像を表示しています。書き出しには画像が必要です` });
  // 承認した文言・価格の控えと比べる。違えば、利用者に確かめてから node tools/approve.mjs で控えを更新する
  const diff = approvedDiff(dir, design);
  if (diff === null) r.warnings.unshift({ id: "承認の控え", msg: `文言・価格の承認の控え（approved.json）がまだありません。注文書の承認後に node tools/approve.mjs ${name} を実行してください（書き出しには必要です）` });
  r.warnings.push(...printWarnings(dir, design, assets));
  // 作品 README の上の表がひな形のまま（注文書の承認のときに埋める。作品一覧 works_index に出る）
  const blanks = readmeBlanks(dir);
  if (blanks.length) r.warnings.push({ id: "作品 README", msg: `上の表がひな形のままです：${blanks.join("・")}。注文書の内容から埋めてください（作品一覧に出ます。ユーザーは利用者に聞く）` });
  for (const d of draftImages(dir, design)) r.errors.unshift({ id: "images", msg: `下絵 ${d} を紙面に置いています（${DRAFT_DIR}/ の中にあるか、中身が下絵と同じファイル）。下絵は形の元にだけ使い、完成品には置きません。生成スクリプトから場所で読み（gen.photo("${DRAFT_DIR}/…")）、images・svgFile から外してください` });
  for (const d of diff || []) r.errors.unshift({ id: "承認の控え", msg: `承認した文言・価格と違います：${d}（利用者に確かめてから node tools/approve.mjs ${name}）` });
  // SVG ファイルは約物の詰めを外して書く。書体が置き換わったときに文字が重ならないかも確かめる
  const svgFile = portableSvg(r.svg);
  r.warnings.push(...(await fallbackOverlaps(browser, svgFile)));
  writeFileSync(join(dir, "design.svg"), `<?xml version="1.0" encoding="UTF-8"?>\n${svgFile}\n`);

  // 確認画面。SVG をそのまま埋め込み、名札・方眼は engine.js の drawOverlay で重ねる
  // 確認画面の HTML に入れるので、< > & " をそのまま書かない（題名に記号があっても画面が崩れない）
  const title = String(design.title || basename(dir)).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const up = (p) => relative(dir, join(ROOT, p)).split("\\").join("/");   // 作品から見た共通の書体・部品の場所
  // 原寸：印刷用は mm、画面用は px。「画面に収める」は窓の大きさに合わせる。拡大中はドラッグで動かせる
  const unit = design.format.unit === "px" ? "px" : "mm";
  writeFileSync(join(dir, "index.html"), `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="${up("fonts/fonts.css")}"><script src="${up("components/engine.js")}"></script>
<style>
  html, body { height: 100%; }
  body { margin: 0; background: #e6e6ea; font-family: 'Noto Sans JP', sans-serif; display: flex; flex-direction: column; }
  .bar { flex: none; z-index: 1; display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; padding: 10px 16px; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.12); font-size: 14px; }
  .bar b { font-size: 15px; } .bar span { color: #666; } .bar a { color: #2f6fde; text-decoration: none; } .bar a:hover { text-decoration: underline; }
  .group { display: inline-flex; gap: 4px; }
  button { font: inherit; padding: 6px 12px; border-radius: 6px; border: 1px solid #bbb; background: #fff; cursor: pointer; }
  button[aria-pressed=true] { background: #222; color: #fff; border-color: #222; }
  .paper { margin: 24px auto; width: min(calc(100vw - 48px), calc((100vh - 130px) * ${r.W} / ${r.H})); box-shadow: 0 4px 20px rgba(0,0,0,.2); background: #fff; }
  .paper svg { display: block; width: 100%; height: auto; }
  .stage { position: relative; flex: 1; overflow: auto; }
  body.zoomed .paper { margin: 24px; } body.zoomed .stage { cursor: grab; } body.dragging .stage { cursor: grabbing; user-select: none; }
</style></head><body>
<div class="bar"><a href="${relative(dir, join(ROOT, OUT_HTML)).split("\\").join("/")}">← 一覧に戻る</a><b>${title}</b><span>${pageLabel(design, r.W, r.H)}</span>
  <span class="group"><button id="labels" aria-pressed="false">名札</button><button id="grid" aria-pressed="false">方眼</button></span>
  <span class="group" id="zoom"><button data-z="fit" aria-pressed="true">画面に収める</button><button data-z="1" aria-pressed="false">原寸</button><button data-z="2" aria-pressed="false">2倍</button><button data-z="4" aria-pressed="false">4倍</button></span>
  <a href="review/preview.png">確認画像</a><a href="review/preview_check.png">名札・方眼つき</a>
  <span>直したい所は「名札の名前」や「方眼のマス（例：C6）」で伝えてください</span></div>
<div class="stage"><div class="paper">${r.svg}</div></div>
<script>
  const svg = document.querySelector(".paper svg"), paper = document.querySelector(".paper"), stage = document.querySelector(".stage"), st = { labels: false, grid: false };
  for (const k of ["labels", "grid"]) document.getElementById(k).onclick = (ev) => {
    st[k] = !st[k]; ev.target.setAttribute("aria-pressed", st[k]);
    st.labels || st.grid ? drawOverlay(svg, st) : svg.querySelector("#__overlay")?.remove();
  };
  // 拡大：見ている所の中心を保ったまま大きさを変える
  for (const b of document.querySelectorAll("#zoom button")) b.onclick = () => {
    const z = b.dataset.z, cx = (stage.scrollLeft + stage.clientWidth / 2 - paper.offsetLeft) / paper.offsetWidth, cy = (stage.scrollTop + stage.clientHeight / 2 - paper.offsetTop) / paper.offsetHeight;
    paper.style.width = z === "fit" ? "" : (${r.W} * z) + "${unit}";
    document.body.classList.toggle("zoomed", z !== "fit");
    for (const x of document.querySelectorAll("#zoom button")) x.setAttribute("aria-pressed", x === b);
    stage.scrollTo(paper.offsetLeft + cx * paper.offsetWidth - stage.clientWidth / 2, paper.offsetTop + cy * paper.offsetHeight - stage.clientHeight / 2);
  };
  let drag = null;
  stage.addEventListener("pointerdown", (e) => { if (document.body.classList.contains("zoomed")) { drag = { x: e.clientX, y: e.clientY }; document.body.classList.add("dragging"); } });
  addEventListener("pointermove", (e) => { if (drag) { stage.scrollBy(drag.x - e.clientX, drag.y - e.clientY); drag = { x: e.clientX, y: e.clientY }; } });
  addEventListener("pointerup", () => { drag = null; document.body.classList.remove("dragging"); });
</script></body></html>
`);

  // 確認画像（印刷用は150dpi、画面用は実寸）と縮小画像（横 600px）。名札・方眼つきも作る
  const shoot = async (px, file) => {
    await r.page.setViewport({ width: px, height: Math.round((px * r.H) / r.W) });
    await r.page.evaluate((px) => { const s = document.querySelector("svg"); s.style.width = px + "px"; s.style.height = "auto"; s.style.display = "block"; }, px);
    await r.page.screenshot({ path: join(dir, "review", file) });
  };
  await shoot(600, "thumbnail.png");
  // 原則の検査（自由構成だけ。docs/principles.md）。縮小画像の大きさのまま、要素を出し入れして測る
  r.warnings.push(...(await principleWarnings(r.page, design, r.elements, r.W, r.H)));
  await shoot(previewPx(design, r.W, 150), "preview.png");
  await r.page.evaluate(() => drawOverlay(document.querySelector("svg"), { labels: true, grid: true }));
  await r.page.screenshot({ path: join(dir, "review", "preview_check.png") });
  rmSync(join(dir, "review", "_render.html"), { force: true });

  writeFileSync(join(dir, "review", "check.json"), JSON.stringify({ errors: r.errors, warnings: r.warnings, elements: r.elements }, null, 2));
  console.log(`組み立てました：${name}（${pageLabel(design, r.W, r.H)}・要素 ${r.elements.length} 個）`);
  for (const e of r.errors) console.log(`  ✕ ${e.id}：${e.msg}`);
  for (const w of r.warnings) console.log(`  △ ${w.id}：${w.msg}`);
  if (!r.errors.length) console.log(r.warnings.length ? "  検査：問題なし（注意あり）" : "  検査：問題なし");
  process.exitCode = r.errors.length ? 1 : 0;
} finally {
  await browser.close();
}
// 作業場所の作品一覧も作り直す（検査でエラーがあっても、その結果を一覧に出す。終了コードは検査の結果のまま）
await refreshIndex();
