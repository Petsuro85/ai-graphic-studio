// 配色の偏りを防ぐ。AI が聞き取りの「色を決める」段階で使う。作品の描画中には使わない（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：
//   node tools/palette.mjs recent                    … 直近3作品の背景の明るさと主色の系統、重ならない配色見本
//   node tools/palette.mjs check <背景色> <主色>      … 予定の配色が直近3作品と重なるか
//   node tools/palette.mjs sheet <作品フォルダ名>     … 作品/review/color_check.html に見比べ用の見本を作る
//   node tools/palette.mjs build                     … styles/palette_samples.html を作り直す（palettes.json を変えたとき）
// 判定の本体は palette_core.mjs（動画テンプレートと共通）。ここは作品の design.json をつなぐだけ
// 作品の colors の background（ない作品は paper）を背景、main を主色として比べる。main がない作品は、文字色以外の有彩色から推定する
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "./lib.mjs";
import { checkPalettes, recentWorks as recentIn, writeSamples, runPalette } from "./palette_core.mjs";
export { toneOf, hueOf, classifyColors, overlaps, rankPalettes, renderSheet } from "./palette_core.mjs";

const STYLES = join(ROOT, "styles");
const readData = (dir) => {
  try { return JSON.parse(readFileSync(join(dir, "palettes.json"), "utf8")); }
  catch { throw new Error("palettes.json：ファイルがないか JSON の書き方が正しくありません"); }
};
export const readPalettes = (dir = STYLES) => readData(dir).palettes;
export const validatePalettes = (dir = STYLES) => checkPalettes(readData(dir));
const colorsOf = (design) => design.colors && { ...design.colors, background: design.colors.background ?? design.colors.paper };
export const recentWorks = (dir = ROOT, count = 3) => recentIn(dir, { spec: "design.json", colorsOf, ignore: ["foreground", "text", "text2", "paper", "ink"], count });
export function buildSamples(dir = STYLES) {
  validatePalettes(dir);
  return writeSamples(dir, readPalettes(dir));
}
export const run = (args, dir = ROOT) => runPalette(args, { dir, palettes: () => readPalettes(), recent: recentWorks, build: () => buildSamples() });

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(run(process.argv.slice(2))); }
  catch (e) { console.error("エラー：" + e.message); process.exitCode = 1; }
}
