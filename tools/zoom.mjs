// 指定した範囲だけを高解像度で描き直した拡大画像を作る（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/zoom.mjs <作品フォルダ名> <x> <y> <w> <h> [dpi]
//   範囲の単位は、印刷用が mm、画面用（SNS）が px。位置は review/preview_check.png の方眼で見て決める
//   dpi は初期 400（300〜600 がめやす）。画面用は dpi ÷ 100 倍に拡大する（初期 4 倍）
//   <作品>/review/zoom_<x>_<y>.png に保存する。確認画像を引き伸ばすのと違い、細い線や網点もそのまま確かめられる
import { rmSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT, fail, loadDesign, loadAssets, openBrowser, renderDesign } from "./lib.mjs";

const [name, ...nums] = process.argv.slice(2);
const use = "使い方：node tools/zoom.mjs <作品フォルダ名> <x> <y> <w> <h> [dpi]（印刷用は mm、SNS 用は px）";
if (!name || nums.length < 4) fail(use);
const [x, y, w, h, dpi = 400] = nums.map(Number);
if (![x, y, w, h, dpi].every(Number.isFinite)) fail(`範囲と dpi は数字で書いてください。${use}`);
if (w <= 0 || h <= 0 || dpi <= 0) fail("幅・高さ・dpi は 0 より大きくしてください");

const { dir, design } = loadDesign(name);
const { assets } = loadAssets(dir, design);
const browser = await openBrowser();
try {
  const r = await renderDesign(browser, dir, design, assets);
  const px = design.format.unit === "px", unit = px ? "px" : "mm";
  if (x < 0 || y < 0 || x + w > r.W || y + h > r.H) fail(`範囲が紙面の外に出ています（紙面は ${r.W}×${r.H}${unit}。指定は x ${x}〜${x + w}・y ${y}〜${y + h}）`);
  const k = px ? dpi / 100 : dpi / 25.4, outW = Math.round(w * k), outH = Math.round(h * k);
  if (Math.max(outW, outH) > 16000) fail(`画像が大きすぎます（${outW}×${outH}px）。範囲を狭めるか dpi を下げてください`);
  await r.page.setViewport({ width: outW, height: outH });
  await r.page.evaluate((vb, ow, oh) => {
    const s = document.querySelector("svg");
    s.setAttribute("viewBox", vb); s.setAttribute("width", ow); s.setAttribute("height", oh);
    s.style.display = "block";
  }, `${x} ${y} ${w} ${h}`, outW, outH);
  const file = join(dir, "review", `zoom_${x}_${y}.png`);
  await r.page.screenshot({ path: file });
  rmSync(join(dir, "review", "_render.html"), { force: true });
  console.log(`拡大画像を作りました：${relative(ROOT, file)}（範囲 ${w}×${h}${unit}・${outW}×${outH}px）`);
} finally {
  await browser.close();
}
