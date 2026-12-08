// 「おまかせ」を抽選する。AIが聞き取りの段階で使う。作品の描画中には使わない（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：
//   node tools/style_choice.mjs category                … カテゴリ（4つ）から1つ
//   node tools/style_choice.mjs style <カテゴリid>       … そのカテゴリのスタイルから1つ
//   node tools/style_choice.mjs layout <形式id>          … その形式（A4-portrait・A4-landscape・sns-square・sns-portrait）の型から1つ
//   node tools/style_choice.mjs artstyle                … アート作品の作風（styles/art_styles.json）から1つ。直近3つのアート作品で使った作風は除く
// 候補は、会話で示した3〜4件に絞らず、その段階の全件から均等に選ぶ。結果は JSON で出す
import { randomInt } from "node:crypto";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { catalog } from "./compose.mjs";
import { ROOT } from "./lib.mjs";
import { recentArt } from "./art_recent.mjs";

export function pick(list, draw = randomInt) {
  if (!list.length) throw new Error("おまかせ：選べる候補がありません");
  return list[draw(list.length)];
}

export function choose(stage, arg, draw = randomInt, dir = ROOT) {
  if (stage === "artstyle") {
    const { artStyles } = JSON.parse(readFileSync(join(ROOT, "styles", "art_styles.json"), "utf8"));
    const used = new Set(recentArt(dir, 3).flatMap((w) => w.artStyle));
    const s = pick(artStyles.filter((x) => !used.has(x.id)), draw);
    return { stage, artStyle: s.id, name: `${s.name}（${s.en}）`, summary: s.summary, principle: s.principle, skipped: [...used] };
  }
  const { categories, styles, layouts, formats } = catalog();
  if (stage === "category") {
    const c = pick(categories, draw);
    return { stage, category: c.id, name: c.name, summary: c.summary };
  }
  if (stage === "style") {
    if (!categories.some((c) => c.id === arg)) throw new Error(`カテゴリ：${categories.map((c) => c.id).join("・")} のどれかを指定してください`);
    const s = pick(styles.filter((x) => x.category === arg), draw);
    return { stage, category: arg, style: s.id, name: s.name, summary: s.summary };
  }
  if (stage === "layout") {
    if (!formats.some((f) => f.id === arg)) throw new Error(`形式：${formats.map((f) => f.id).join("・")} のどれかを指定してください`);
    const l = pick(layouts.filter((x) => x.format === arg), draw);
    return { stage, format: arg, layout: l.id, name: l.name, summary: l.summary };
  }
  throw new Error("おまかせ：category・style・layout・artstyle のどれかを指定してください");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(choose(...process.argv.slice(2)), null, 2)); }
  catch (e) { console.error("エラー：" + e.message); process.exitCode = 1; }
}
