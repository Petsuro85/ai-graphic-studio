// 新しい作品フォルダを作る（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/new_work.mjs <作品フォルダ名> <形式id> [--intent art]
//   形式id：A4-portrait（A4縦）・A4-landscape（A4横・フリップ）・sns-square（SNS正方形）・sns-portrait（SNS縦）
//   _project_template/ をコピーし、design.json に形式を入れ、店の初期値とロゴ（common_assets/store_defaults.json）を入れ、作品 README の表に作成日と状態（注文書確認中）を入れる
//   店の初期値とロゴ：common_assets/store_defaults.json の store（下の帯の文言）と logos（key＝images の名前、file＝common_assets/ の中のファイル、label・source＝作品 README の素材の表に書く内容）。
//                     このファイルがなければ、店の文言は空・ロゴなしで始まる（自分の店に合わせるときは、このファイルとロゴを差し替える）
//   作品の一覧は直下 README ではなく works_index.html（tools/works_index.mjs が作る。最後に作り直す）
//   --intent art：アート作品。商品・店・素材を空にし、ロゴをコピーせず、design.intent を "art" にし、
//                 作品 README の注文書欄に docs/art_hearing.md のアート用ひな形を入れる
import { cpSync, existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { refreshIndex } from "./works_index.mjs";
import { ROOT, fail } from "./lib.mjs";
import { catalog } from "./compose.mjs";

const args = process.argv.slice(2), at = args.indexOf("--intent");
const intent = at < 0 ? null : args.splice(at, 2)[1];
const [name, formatId] = args;
if (!name || !formatId) fail("使い方：node tools/new_work.mjs <作品フォルダ名> <形式id> [--intent art]");
if (at >= 0 && intent !== "art") fail("--intent に書けるのは art（アート作品）だけです");
if (!/^[a-z0-9]+(_[a-z0-9]+)*$/.test(name)) fail("作品フォルダ名は英小文字・数字のスネークケースにしてください（例：kirari_pop）");
const fm = catalog().formats.find((f) => f.id === formatId) || fail(`形式id は ${catalog().formats.map((f) => f.id).join("・")} のどれかです`);
const dir = join(ROOT, name);
if (existsSync(dir) || existsSync(join(ROOT, "complete", name))) fail(`${name} はもうあります。別の名前にしてください`);
// アート用の注文書のひな形は docs/art_hearing.md の「注文書の形（アート用）」の text の枠から取る（ひな形は1か所だけに置く）
const order = intent === "art" ? readFileSync(join(ROOT, "docs", "art_hearing.md"), "utf8").match(/## 注文書の形（アート用）[\s\S]*?(```text\n[\s\S]*?\n```)/)?.[1] || fail("docs/art_hearing.md にアート用の注文書のひな形が見つかりません") : null;

cpSync(join(ROOT, "_project_template"), dir, { recursive: true });
mkdirSync(join(dir, "assets"), { recursive: true });   // 空のフォルダは git に残らないので、ここで作る
const file = join(dir, "design.json"), d = JSON.parse(readFileSync(file, "utf8"));
d.title = name; d.format = structuredClone(fm.format);
if (intent === "art") {
  // 文字・価格・店の帯・ロゴの初期値は入れない（画面に出す文字は注文書のとおり product に足す）
  Object.assign(d, { product: {}, store: {}, images: {}, design: { mode: "free", format: formatId, intent: "art", artStyle: [], methods: [], roles: {} } });
  const rf = join(dir, "README.md");
  writeFileSync(rf, readFileSync(rf, "utf8")
    .replace(/<!-- 画面に出す文言を一字一句[^\n]*-->/, `<!-- アート用のひな形。承認した内容に書き換える -->\n\n${order}`)
    .replace(/<!-- 例：セール・元気 × 定番[^\n]*-->/, "自由構成（アート作品）"));
} else {
  // 店の初期値とロゴ（common_assets/store_defaults.json）。ロゴは作品の assets/ にコピーし、作品 README の素材の表に足す
  const hf = join(ROOT, "common_assets", "store_defaults.json");
  let house = {};
  if (existsSync(hf)) { try { house = JSON.parse(readFileSync(hf, "utf8")); } catch (e) { fail(`common_assets/store_defaults.json を読めません：${e.message}`); } }
  if (house.store) d.store = { ...d.store, ...house.store };
  const rows = [];
  for (const { key, file: lf, label = "", source = "" } of house.logos || []) {
    if (!key || !lf || !existsSync(join(ROOT, "common_assets", lf))) continue;
    const base = lf.split("/").pop();
    copyFileSync(join(ROOT, "common_assets", lf), join(dir, "assets", base));
    d.images[key] = `assets/${base}`;
    rows.push(`| ${base} | ${label} | ${source} |\n`);
  }
  if (rows.length) {
    const rf = join(dir, "README.md");
    writeFileSync(rf, readFileSync(rf, "utf8").replace(/(\| ファイル \| 内容 \| 出典・使用許可 \|\n\|---\|---\|---\|\n)/, (m) => m + rows.join("")));
  }
}
writeFileSync(file, JSON.stringify(d, null, 2) + "\n");
// 作品 README：見出しの作品名・作成日・状態・形式（作品一覧と配色・技法の偏りの判定が読む）
{
  const rf = join(dir, "README.md"), today = new Date().toLocaleDateString("sv-SE");
  writeFileSync(rf, readFileSync(rf, "utf8")
    .replace(/^# <作品名>/m, `# ${name}`)
    .replace(/(\| 状態 \| )<!--[^\n]*?-->( \|)/, "$1注文書確認中$2")
    .replace(/(\| 作成日 \| )<!--[^\n]*?-->( \|)/, `$1${today}$2`)
    .replace(/(\| 形式 \| )<!--[^\n]*?-->( \|)/, `$1${fm.name}（${formatId}）$2`));
}
const kind = intent === "art" ? `アート・${fm.name}` : fm.name;

console.log(`作品フォルダを作りました：${name}/（${kind}）`);
await refreshIndex();
