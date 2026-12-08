// 検査を通った作品を、印刷用の PDF・PNG・SVG に書き出す（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/export.mjs <作品フォルダ名>
//   <作品>/export/<作品名>_<サイズ>.pdf   実寸の PDF（書体は PDF に埋め込まれる）
//   <作品>/export/<作品名>_<サイズ>_A4面付け.pdf  format.imposition が "A4-2up" のとき（A5 を A4 に2枚）
//   <作品>/export/<作品名>_300dpi.png     画像（300dpi）
//   画面用（format.unit が px）は PDF を作らず、<作品名>_<幅>x<高さ>.png と .jpg（実寸）を書き出す
//   <作品>/export/<作品名>.svg            Illustrator 用（書体は fonts/install/ のものを入れた PC でだけ同じ見た目になる。約物は詰めない）
// 書き出しは利用者の明示承認の後だけ行う。検査でエラーがある作品・承認した文言の控え（approved.json）と違う作品は書き出さない
// PDF・PNG・SVG は、すべてここで組み立てた同じ結果から作る（前に作った design.svg は使わない）
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, basename, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { refreshIndex } from "./works_index.mjs";
import { ROOT, fail, loadDesign, loadAssets, openBrowser, renderDesign, approvedDiff, portableSvg, fallbackOverlaps, printWarnings, draftImages, DRAFT_DIR } from "./lib.mjs";

const name = process.argv[2];
const { dir, design } = loadDesign(name);
const { assets, missing } = loadAssets(dir, design);
if (missing.length) fail(`素材がそろっていないため書き出しません（仮画像のまま）：${missing.join("、")}`);
const drafts = draftImages(dir, design);
if (drafts.length) fail(`下絵（${DRAFT_DIR}/ の画像、または中身が同じファイル）を紙面に置いているため書き出しません：${drafts.join("、")}`);
const diff = approvedDiff(dir, design);
if (diff === null) fail(`文言・価格の承認の控え（approved.json）がありません。利用者が文言を確かめたら node tools/approve.mjs ${name} を実行してください`);
if (diff.length) fail(`承認した文言・価格と違うため書き出しません：\n${diff.map((d) => "  " + d).join("\n")}`);
// 書き出しの途中で止まって半端なファイルが残らないよう、書き出す前に条件を確かめる
if (design.format.imposition && !(design.format.imposition === "A4-2up" && design.format.size === "A5" && design.format.unit !== "px")) fail(`面付け（format.imposition「${design.format.imposition}」）は、A5 の印刷用の作品の "A4-2up"（A4 に2枚）だけです`);
const browser = await openBrowser();
try {
  const r = await renderDesign(browser, dir, design, assets);
  if (r.errors.length) fail(`検査でエラーがあるため書き出しません。先に node tools/build.mjs ${name} で直してください`);
  const out = join(dir, "export"), base = basename(dir), size = design.format.size || `${r.W}x${r.H}mm`;
  mkdirSync(out, { recursive: true });

  // 用紙ごとに SVG を並べた印刷用ページを作り、PDF にする
  const fonts = relative(join(dir, "review"), join(ROOT, "fonts/fonts.css")).split("\\").join("/");
  const printPdf = async (file, pw, ph, places) => {
    const html = join(dir, "review", "_print.html");
    const svgs = places.map(([x, y]) => `<div style="position:absolute;left:${x}mm;top:${y}mm;width:${r.W}mm;height:${r.H}mm">${r.svg.replace(/width="[^"]+" height="[^"]+"/, `width="${r.W}mm" height="${r.H}mm"`)}</div>`).join("");
    const cut = places.length > 1 ? `<div style="position:absolute;${pw > ph ? `left:${pw / 2}mm;top:0;width:0;height:${ph}mm;border-left` : `top:${ph / 2}mm;left:0;height:0;width:${pw}mm;border-top`}:0.2mm dashed #bbb"></div>` : "";
    writeFileSync(html, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${fonts}"><style>@page{size:${pw}mm ${ph}mm;margin:0}html,body{margin:0;width:${pw}mm;height:${ph}mm;position:relative;overflow:hidden}svg{display:block}</style><body>${svgs}${cut}</body>`);
    const p = await browser.newPage();
    await p.goto(pathToFileURL(html).href, { waitUntil: "load" });
    await p.evaluate(() => document.fonts.ready);
    await p.pdf({ path: file, width: `${pw}mm`, height: `${ph}mm`, printBackground: true, preferCSSPageSize: true });
    await p.close();
    rmSync(html, { force: true });
  };
  const files = [];
  const shoot = async (w) => {
    await r.page.setViewport({ width: w, height: Math.round((w * r.H) / r.W) });
    await r.page.evaluate((w) => { const s = document.querySelector("svg"); s.style.width = w + "px"; s.style.height = "auto"; s.style.display = "block"; }, w);
  };
  if (design.format.unit === "px") {
    // 画面用：実寸の PNG と JPG（SNS に載せるときは JPG のほうが軽い）
    await shoot(r.W);
    const png = join(out, `${base}_${r.W}x${r.H}.png`), jpg = join(out, `${base}_${r.W}x${r.H}.jpg`);
    await r.page.screenshot({ path: png });
    await r.page.screenshot({ path: jpg, type: "jpeg", quality: 92 });
    files.push(png, jpg);
  } else {
    const pdf = join(out, `${base}_${size}.pdf`);
    await printPdf(pdf, r.W, r.H, [[0, 0]]); files.push(pdf);
    if (design.format.imposition === "A4-2up") {
      const land = r.W < r.H;   // A5縦は A4横に左右、A5横は A4縦に上下
      const f2 = join(out, `${base}_A5_A4面付け.pdf`);
      await printPdf(f2, land ? 297 : 210, land ? 210 : 297, land ? [[0, 0], [148.5, 0]] : [[0, 0], [0, 148.5]]); files.push(f2);
    }
    // 300dpi の PNG
    await shoot(Math.round((r.W / 25.4) * 300));
    const png = join(out, `${base}_300dpi.png`);
    await r.page.screenshot({ path: png }); files.push(png);
  }

  // SVG は書体が入っていないので、約物の詰めを外して書き、書体が置き換わったときの重なりを確かめる
  const svg = join(out, `${base}.svg`), svgFile = portableSvg(r.svg);
  writeFileSync(svg, `<?xml version="1.0" encoding="UTF-8"?>\n${svgFile}\n`); files.push(svg);
  const overlaps = await fallbackOverlaps(browser, svgFile);
  rmSync(join(dir, "review", "_render.html"), { force: true });
  console.log("書き出しました：\n" + files.map((f) => "  " + relative(ROOT, f)).join("\n"));
  // 作り直していない生成物（gen.params・スクリプト・読んだファイルが変わった）など、build と同じ注意も出す（書き出しは止めない。確認画面と同じ中身が出ている）
  for (const w of [...printWarnings(dir, design, assets), ...overlaps]) console.log(`  △ ${w.id}：${w.msg}`);
} finally {
  await browser.close();
}
await refreshIndex();
