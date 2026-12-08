// 聞き取りで候補を示すための、カテゴリ・スタイル・型の短い一覧（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：
//   node tools/catalog.mjs categories            … カテゴリの id・名前・説明
//   node tools/catalog.mjs styles <カテゴリid>    … そのカテゴリのスタイルの id・名前・説明
//   node tools/catalog.mjs style <スタイルid>      … そのスタイルの色と書体（自由構成で色・書体の土台にする）
//   node tools/catalog.mjs layouts <形式id>       … その形式の型の id・名前・説明・目立たせるもの・要る商品情報・要る画像
//   node tools/catalog.mjs footer <形式id>        … その形式の決まったフッター（店のロゴ・店の情報・会社のロゴ）の層を JSON で出す（自由構成で使う）
//   node tools/catalog.mjs techniques             … 自由構成で使う表現の手法の id・名前・英語名・説明（作るときは how・caution も出す：techniques <id>）
//   node tools/catalog.mjs artstyles              … アート作品で使う作風の id・名前・英語名・説明（作るときは原理・how・caution も出す：artstyles <id>）
//   node tools/catalog.mjs artmethods             … アート作品の描き方（技法）の id・名前・説明（design.methods に記録する）
//   node tools/catalog.mjs kvpatterns             … KV の見立ての型の id・名前・一文（選んだら kvpatterns <id> で地・色・文字・向かない組み合わせ・作り方・注意も出す）
// styles.json・layouts.json（合わせて約110KB）を AI が読まずに済むよう、名前と説明だけを出す
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { catalog } from "./compose.mjs";
import { ROOT, fail } from "./lib.mjs";

const [what, arg] = process.argv.slice(2);
const { categories, styles, layouts, formats } = catalog();
const row = (...xs) => console.log(xs.filter(Boolean).join("｜"));
if (what === "categories") for (const c of categories) row(c.id, c.name, c.summary);
else if (what === "styles") {
  if (!categories.some((c) => c.id === arg)) fail(`カテゴリid は ${categories.map((c) => c.id).join("・")} のどれかです`);
  for (const s of styles.filter((x) => x.category === arg)) row(s.id, s.name, s.summary);
} else if (what === "style") {
  const s = styles.find((x) => x.id === arg) || fail(`スタイル「${arg}」はありません`);
  console.log(JSON.stringify({ colors: s.colors, fonts: s.fonts }, null, 2));
} else if (what === "layouts") {
  if (!formats.some((f) => f.id === arg)) fail(`形式id は ${formats.map((f) => f.id).join("・")} のどれかです`);
  for (const l of layouts.filter((x) => x.format === arg)) {
    const els = l.layers.flatMap((x) => x.elements);
    // product.features.0 のような番号つきは、項目（product.features）にまとめる
    const need = [...new Set(els.map((e) => e.bind).filter(Boolean).map((b) => b.split(".").filter((k) => !/^\d+$/.test(k)).slice(0, 2).join(".")))];
    const imgs = [...new Set(els.map((e) => e.src).filter(Boolean))];
    row(l.id, l.name, l.summary, `目立たせる：${l.focus}`, `要る商品情報：${need.join("・")}`, imgs.length && `要る画像：${imgs.join("・")}`);
  }
} else if (what === "footer") {
  const fm = formats.find((f) => f.id === arg) || fail(`形式id は ${formats.map((f) => f.id).join("・")} のどれかです`);
  console.log(JSON.stringify(fm.footer, null, 2));
} else if (what === "techniques") {
  const { techniques } = JSON.parse(readFileSync(join(ROOT, "styles", "techniques.json"), "utf8"));
  const picked = arg ? techniques.filter((t) => arg.split(",").includes(t.id)) : techniques;
  if (arg && !picked.length) fail(`手法id は ${techniques.map((t) => t.id).join("・")} のどれかです`);
  for (const t of picked) row(t.id, `${t.name}（${t.en}）`, t.summary, arg && `作り方：${t.how}`, arg && `注意：${t.caution}`);
} else if (what === "artstyles") {
  const { artStyles } = JSON.parse(readFileSync(join(ROOT, "styles", "art_styles.json"), "utf8"));
  const picked = arg ? artStyles.filter((t) => arg.split(",").includes(t.id)) : artStyles;
  if (arg && !picked.length) fail(`作風id は ${artStyles.map((t) => t.id).join("・")} のどれかです`);
  for (const t of picked) row(t.id, `${t.name}（${t.en}）`, t.summary, arg && `借りる原理：${t.principle}`, arg && `作り方：${t.how}`, arg && `注意：${t.caution}`, arg && t.finish && `仕上げ：${t.finish}（gen.finish の組）`);
} else if (what === "artmethods") {
  const { methods } = JSON.parse(readFileSync(join(ROOT, "styles", "art_methods.json"), "utf8"));
  for (const m of methods) row(m.id, m.name, m.summary);
} else if (what === "kvpatterns") {
  const { patterns } = JSON.parse(readFileSync(join(ROOT, "styles", "kv_patterns.json"), "utf8"));
  const picked = arg ? patterns.filter((t) => arg.split(",").includes(t.id)) : patterns;
  if (arg && !picked.length) fail(`見立ての型id は ${patterns.map((t) => t.id).join("・")} のどれかです`);
  for (const t of picked) row(t.id, t.name, t.summary, arg && `地：${t.ground}`, arg && `色：${t.color}`, arg && `文字：${t.type}`, arg && `向く：${t.fits}`, arg && `向かない：${t.avoid}`, arg && `作り方：${t.how}`, arg && `注意：${t.caution}`);
} else fail("使い方：node tools/catalog.mjs categories | styles <カテゴリid> | style <スタイルid> | layouts <形式id> | footer <形式id> | techniques [手法id,…] | artstyles [作風id,…] | artmethods | kvpatterns [見立ての型id,…]");
