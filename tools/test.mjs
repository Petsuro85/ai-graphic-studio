// 検査と書き出しの回帰テスト（Windows / Mac 共通）。テンプレートの道具・部品を変えたら実行する
// 使い方（graphics_template フォルダで）：node tools/test.mjs [--all] [--visual]
//   見本の架空の商品（styles/sample/sample.json）に、わざと誤りを入れて、検査が止めることを確かめる
//   --all を付けると、すべてのスタイル × 型の組み合わせがエラーなしで組めることも確かめる（数分かかる）
//   --visual を付けると、代表作品の見た目が基準（node tools/visual_diff.mjs save で残したもの）から変わっていないことも確かめる
//   作業用のフォルダ _test_tmp/ を作り、終わったら消す。作品には触らない
import { mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync, renameSync, utimesSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { deflateSync, crc32 } from "node:zlib";
import { ROOT, openBrowser, loadAssets, renderDesign, portableSvg, fallbackOverlaps, printWarnings, HEAVY_MB, loadDesign, draftImages, readmeBlanks } from "./lib.mjs";
import { compose, catalog } from "./compose.mjs";
import { validatePalettes, readPalettes, renderSheet, recentWorks, run as runPalette } from "./palette.mjs";
import { recentArt, run as runArt } from "./art_recent.mjs";
import { choose } from "./style_choice.mjs";
import { collectAssets, imageInfo, buildAssetsIndex, OUT_HTML as ASSETS_HTML, ASSET_THUMB_DIR } from "./assets_index.mjs";
import { collectWorks, buildIndex, refreshIndex, parseWorkReadme, statusKey, loadPrompts, OUT_HTML, OUT_MD, THUMB_DIR } from "./works_index.mjs";
import { FIGURE_COLORS, MOTIF_COLORS } from "./gen_figure.mjs";
import { shoot as shootPng, diff as diffPng, diffBrowser, run as runVisual } from "./visual_diff.mjs";
import { ALLOWED as GEN_ALLOWED, hash as hashSeed, makeGen, checkSvg, roughOptions, loadArt, unwrapSvg, genSignature, genName } from "./gen.mjs";
import { readPng, encodePng } from "./png.mjs";
import { photoClip } from "./photo_clip.mjs";
import { principleWarnings } from "./principles.mjs";
import { outline, renderOutline } from "./outline.mjs";
import { splitSvg } from "./split_svg.mjs";
import { glyphNeeds, glyphsFor } from "./glyphs.mjs";

// 試験の中で道具を動かしても、作品一覧（works_index）は作らない（一覧そのものは下の試験で確かめる）
process.env.WORKS_INDEX = "off";

const TMP = join(ROOT, "_test_tmp"), SAMPLE = join(ROOT, "styles", "sample");
const src = JSON.parse(readFileSync(join(SAMPLE, "sample.json"), "utf8"));
// 素材の場所は作業用フォルダから見えるように、絶対パスにする
src.images = Object.fromEntries(Object.entries(src.images).map(([k, v]) => [k, join(SAMPLE, v)]));
const A4 = catalog().formats.find((f) => f.id === "A4-portrait").format;
const base = (layout = "standard") => compose({ ...structuredClone(src), format: A4 }, "sale", layout);

// 小さな PNG を作る（px(x, y) → [r, g, b, a]）
const makePng = (w, h, px) => {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (w * 4 + 1) + 1 + x * 4);
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, "ascii"); d.copy(b, 8); b.writeUInt32BE(crc32(Buffer.concat([Buffer.from(t, "ascii"), d])), 8 + d.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
};

let failed = 0;
const ok = (cond, label, detail = "") => {
  console.log(`${cond ? "  ○" : "  ✕"} ${label}${cond ? "" : `\n      ${detail}`}`);
  if (!cond) failed++;
};
const has = (list, re) => list.some((x) => re.test(x.msg));
const show = (list) => list.map((x) => `${x.id}：${x.msg}`).join(" / ") || "（なし）";

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

console.log("版の表記（package.json・package-lock.json・CHANGELOG.md）");
{
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version, lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
  const top = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8").match(/^## (\d+\.\d+\.\d+)/m)?.[1];
  ok(pkg === top && lock.version === pkg && lock.packages?.[""]?.version === pkg, "package.json・package-lock.json の版が、CHANGELOG.md のいちばん新しい版と同じ", `package.json ${pkg}・lock ${lock.version}/${lock.packages?.[""]?.version}・CHANGELOG ${top}`);
  ok(!/版：\d/.test(readFileSync(join(ROOT, "README.md"), "utf8")), "README.md に版の番号を直書きしない（CHANGELOG.md を見る）");
}

console.log("紙面の大きさ（tools/page.mjs と components/engine.js）");
{
  const { pageSize } = await import("./page.mjs");
  const eng = readFileSync(join(ROOT, "components", "engine.js"), "utf8");
  const enginePage = new Function(`${eng.match(/const SIZES = [^\n]*/)[0]}\n${eng.match(/function pageSize\(f\) \{[\s\S]*?\n  \}/)[0]}\nreturn pageSize;`)();
  const cases = [{ size: "A4" }, { size: "A4", orientation: "landscape" }, { size: "A3" }, { size: "A5", orientation: "landscape" }, { widthMm: 100, heightMm: 50, orientation: "landscape" }, { widthMm: 100, heightMm: 50 }, { unit: "px", widthPx: 1080, heightPx: 1350 }];
  const diff = cases.filter((f) => JSON.stringify(pageSize(f)) !== JSON.stringify(enginePage(f)));
  ok(!diff.length, "道具の紙面の大きさ（page.mjs）は、組み立て（engine.js）と同じ（mm 指定は向きで入れ替えない）", JSON.stringify(diff));
}

console.log("配色の偏り（palette.mjs）");
{
  const n = validatePalettes().palettes;
  ok(n === 39, "配色見本は39種で、宣言と実際の色が一致する", `${n} 種`);
  ok(readFileSync(join(ROOT, "styles", "palette_samples.html"), "utf8") === renderSheet(readPalettes()), "見本帳 palette_samples.html が palettes.json と一致する", "node tools/palette.mjs build で作り直す");
  // 作品一覧と design.json を作業用フォルダに作り、直近の作品を読めるか確かめる（background がない作品は paper を背景にし、文字色の text は数えない）
  const works = [
    ["a_work", "書き出し済み", "2026-10-01", { paper: "#EFE8DA", ink: "#1A1A1A", red: "#D2462C" }],
    ["complete/b_work", "書き出し済み", "2026-10-02", { background: "#F3EFE5", text: "#1F3B63", main: "#D2462C" }],
    ["c_work", "注文書確認中", "2026-10-03", { background: "#0A1030", main: "#3D6BFF" }],
  ];
  for (const [name, , , colors] of works) { mkdirSync(join(TMP, name), { recursive: true }); writeFileSync(join(TMP, name, "design.json"), JSON.stringify({ colors })); }
  writeFileSync(join(TMP, "README.md"), works.map(([name, status, date]) => `| \`${name}/\` | 説明 | ${status} | ${date} |`).join("\n"));
  const recent = recentWorks(TMP);
  ok(JSON.stringify(recent.map((w) => [w.name, w.tone, w.hue])) === JSON.stringify([["complete/b_work", "light", "red"], ["a_work", "light", "red"]]), "直近の作品を新しい順に読み、作成中の作品は比べない", JSON.stringify(recent));
  ok(/重なります/.test(runPalette(["check", "#F1EDE2", "#C0392B"], TMP)) && /重なりません/.test(runPalette(["check", "#0E1A16", "#2BD47D"], TMP)), "明るい地×赤が続いたら知らせ、違う配色は通す");
  const sheet = (n) => { try { return runPalette(["sheet", n], TMP); } catch (e) { return e.message; } };
  ok(/作りました/.test(sheet("complete/b_work")) && existsSync(join(TMP, "complete", "b_work", "review", "color_check.html")) && /作りました/.test(sheet("a_work")), "sheet は complete/<名前> の作品にも見比べ用の見本を作る（B17）");
  ok(/作品フォルダ名/.test(sheet("../a_work")) && /作品フォルダ名/.test(sheet("complete/no_such")), "sheet は作品の外・ない作品を受け付けない");
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
}

console.log("アートの作風・描き方の連続（art_recent.mjs・style_choice.mjs artstyle）");
{
  const arts = [
    ["a_art", "書き出し済み", "2026-10-01", { intent: "art", artStyle: ["bauhaus"], methods: ["halftone", "negative-space"] }],
    ["complete/b_art", "書き出し済み", "2026-10-02", { intent: "art", artStyle: ["swiss"], methods: ["line-ribbon"], roles: { "line-ribbon": "髪の流れ" } }],
    ["e_art", "書き出し済み", "2026-09-30", { intent: "art", artStyle: [], methods: ["negative-space"] }],
    ["c_pop", "書き出し済み", "2026-10-03", { mode: "free" }],
    ["d_art", "注文書確認中", "2026-10-04", { intent: "art", artStyle: ["memphis"], methods: ["weave"] }],
  ];
  for (const [name, , , design] of arts) { mkdirSync(join(TMP, name), { recursive: true }); writeFileSync(join(TMP, name, "design.json"), JSON.stringify({ design })); }
  writeFileSync(join(TMP, "README.md"), arts.map(([name, status, date]) => `| \`${name}/\` | 説明 | ${status} | ${date} |`).join("\n"));
  ok(JSON.stringify(recentArt(TMP).map((w) => w.name)) === JSON.stringify(["complete/b_art", "a_art", "e_art"]), "直近のアート作品を新しい順に読み、販促と作成中の作品は比べない", JSON.stringify(recentArt(TMP)));
  const hit = runArt(["check", "line-ribbon,negative-space"], TMP);
  ok(/直前の作品（complete\/b_art）と同じ/.test(hit) && /大きな余白」が直近2作品/.test(hit), "直前と同じ描き方・直近で2回使った描き方を知らせる", hit);
  ok(/続いていません/.test(runArt(["check", "halftone"], TMP)), "1回だけ前に使った描き方は通す");
  writeFileSync(join(TMP, "a_art", "README.md"), "■ 一枚の仕組み：網点がほどけて飛ぶ（ほかの2案：別案A／別案B）\n");
  const combo = runArt(["check", "scatter,halftone,negative-space"], TMP);
  ok(/a_art（2026-10-01）と同じ組み合わせ（網点の濃淡＋大きな余白）。その構想：網点がほどけて飛ぶ$/m.test(combo), "過去の作品と同じ技法の組み合わせは、その作品の構想（ほかの2案は除く）と一緒に知らせる", combo);
  ok(/構想：網点がほどけて飛ぶ/.test(runArt(["recent"], TMP)), "recent で直近の作品の構想を見せる");
  ok(/技法 線の束・帯（髪の流れ）$/m.test(runArt(["recent"], TMP)) && /技法 網点の濃淡・大きな余白$/m.test(runArt(["recent"], TMP)), "recent は技法に持ち場（design.roles）があれば添え、なければ名前だけ", runArt(["recent"], TMP));
  let thrown = "";
  try { runArt(["check", "no-such"], TMP); } catch (e) { thrown = e.message; }
  ok(/ない id：no-such/.test(thrown), "一覧にない技法 id はエラー", thrown);
  const allStyles = JSON.parse(readFileSync(join(ROOT, "styles", "art_styles.json"), "utf8")).artStyles.length;
  const picks = new Set(Array.from({ length: allStyles }, (_, i) => choose("artstyle", undefined, (n) => i % n, TMP).artStyle));
  ok(!picks.has("bauhaus") && !picks.has("swiss") && picks.size === allStyles - 2, "作風の抽選は直近のアート作品の作風を除いた全件から選ぶ", [...picks].join("・"));
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
}

console.log("作品一覧（works_index.mjs）");
{
  // 作業場所の形を作業用フォルダに作る：直下・complete/・complete/archives/・lib_bench/、同じ名前、画像なし、壊れた design.json、旧方式の表
  const W = join(TMP, "ws"), png = makePng(40, 30, (x) => (x < 20 ? [200, 30, 30, 255] : [245, 245, 245, 255]));
  const work = (rel, { design = { format: { size: "A4", orientation: "portrait" }, design: { format: "A4-portrait" } }, readme, image = true, check, exports = [] } = {}) => {
    const d = join(W, rel);
    mkdirSync(join(d, "review"), { recursive: true });
    writeFileSync(join(d, "design.json"), typeof design === "string" ? design : JSON.stringify(design));
    if (readme !== undefined) writeFileSync(join(d, "README.md"), readme);
    if (image) writeFileSync(join(d, "review", "preview.png"), png);
    if (check) writeFileSync(join(d, "review", "check.json"), JSON.stringify(check));
    if (exports.length) { mkdirSync(join(d, "export"), { recursive: true }); for (const f of exports) writeFileSync(join(d, "export", f), "x"); }
    writeFileSync(join(d, "index.html"), "<!doctype html>");
  };
  const table = (st) => `| フォルダ | 内容 | 状態 | 作成日 |\n|---|---|---|---|\n| \`${st}/\` | 表に書いた説明 | 書き出し済み | 2026-09-01 |`;
  work("new_pop", { readme: "# new_pop — 新しい POP\n\n| 項目 | 内容 |\n|---|---|\n| 状態 | 確認中 |\n| 作成日 | 2026-10-05 |\n", check: { errors: [{ id: "a", msg: "x" }], warnings: [] } });
  work("complete/art_one", { design: { format: { kind: "sns", unit: "px", widthPx: 1080, heightPx: 1350 }, design: { format: "sns-portrait", intent: "art", artStyle: ["bauhaus"], methods: ["halftone"] } },
    readme: "# art_one — 網点の作品\n\n状態：書き出し済み。承認は 2026-10-02。\n", check: { errors: [], warnings: [] }, exports: ["art_one_1080x1350.png", "art_one.svg"] });
  work("complete/archives/same", { readme: "# same — 保管\n\n| 状態 | <!-- 注文書確認中 / 作成中 --> |\n", image: false });
  work("same", { readme: "| 状態 | 作成中 |\n| 作成日 | 2026-10-04 |\n" });
  work("broken", { design: "{ 壊れている", readme: "| 状態 | 作成中 |\n| 作成日 | 2026-10-03 |\n" });
  work("lib_bench/bench_a", { readme: "# 比べる試作\n" });
  work("old_style", { readme: "# old_style — 旧方式の表だけに日付がある\n" });
  mkdirSync(join(W, "complete", "deep", "too_deep"), { recursive: true });
  writeFileSync(join(W, "complete", "deep", "too_deep", "design.json"), "{}");   // complete/<名前>/ の中までは探さない（deep 自体は design.json がないので作品ではない）
  for (const n of ["fonts", "node_modules", "_project_template"]) { mkdirSync(join(W, n), { recursive: true }); writeFileSync(join(W, n, "design.json"), "{}"); }
  writeFileSync(join(W, "README.md"), "## 作品一覧\n\n" + table("old_style"));
  const { works, warnings } = collectWorks(W), by = Object.fromEntries(works.map((w) => [w.path, w]));
  ok(JSON.stringify(Object.keys(by).sort()) === JSON.stringify(["broken", "complete/archives/same", "complete/art_one", "lib_bench/bench_a", "new_pop", "old_style", "same"]), "直下・complete・archives・lib_bench の作品だけを集め、道具や深すぎる所は作品にしない", Object.keys(by).join("・"));
  ok(by["new_pop"].statusKey === "確認中" && by["new_pop"].date === "2026-10-05" && by["new_pop"].title === "新しい POP" && by["new_pop"].check === "エラー", "作品 README の表から状態・作成日・題、check.json から検査の結果を読む", JSON.stringify(by["new_pop"]));
  const a = by["complete/art_one"];
  ok(a.intent === "アート" && a.place === "complete" && a.statusKey === "書き出し済み" && a.shape === "縦長" && a.exports.join() === "art_one_1080x1350.png,art_one.svg" && a.check === "問題なし" && a.dateGuess, "「状態：…」の行・アート・置き場所・形式の向き・書き出し・作成日の推定を読む", JSON.stringify(a));
  ok(by["complete/archives/same"].place === "archive" && by["complete/archives/same"].statusKey === "不明" && !by["complete/archives/same"].thumbSrc && by["lib_bench/bench_a"].statusKey === "検証のみ", "保管・状態がひな形のまま（不明）・画像なし・検証を区別する");
  ok(by["broken"].designBroken && warnings.some((w) => /broken\/design\.json/.test(w)), "壊れた design.json の作品も一覧に出し、注意を出す", warnings.join(" / "));
  ok(by["old_style"].date === "2026-09-01" && by["old_style"].statusKey === "書き出し済み" && by["old_style"].desc === "表に書いた説明", "作品 README にない作成日・状態・説明は旧方式の表から補う", JSON.stringify(by["old_style"]));
  ok(warnings.some((w) => /同じ名前の作品が 2 か所/.test(w)), "同じ名前の作品があると注意を出す", warnings.join(" / "));
  ok(statusKey("練習（保管）・注文書確認中") === "注文書確認中" && statusKey("確認中（画像待ち）") === "確認中" && statusKey("**書き出し済み**") === "書き出し済み" && statusKey("できた") === "不明", "状態の言葉を一覧の分類にそろえる");
  ok(parseWorkReadme("# x — <ひとことで何の制作物か>\n\n```text\n■ 作るもの\n```\n").title === "" && parseWorkReadme("# x — 題\n\n```text\n■ 中身\n```\n").desc === "", "ひな形のままの題と、注文書の枠は説明にしない");

  // 書き出し：縮小画像を作り、作り直しで重複しない。complete/ へ移した後もリンクが新しい場所になる
  let r = await buildIndex(W);
  const thumbs = () => readdirSync(join(W, THUMB_DIR)).sort();
  ok(thumbs().length === 6 && readFileSync(join(W, THUMB_DIR, "new_pop.jpg")).readUInt16BE(0) === 0xffd8, "画像のある作品の縮小画像（JPG）を作る", thumbs().join("・"));
  const html = readFileSync(join(W, OUT_HTML), "utf8"), mdText = readFileSync(join(W, OUT_MD), "utf8");
  ok(html.includes('"path":"complete/art_one"') && html.includes("画像なし") && /\| `complete\/art_one\/` \|[^\n]*\| アート \|/.test(mdText), "HTML と AI 用の表に作品が載る", mdText);
  // 下絵の指示文：作業場所に styles/ がなければ道具の場所のひな形を出す。作業場所のひな形が壊れていれば注意を出して一覧は作る
  const pj = JSON.parse(readFileSync(join(ROOT, "styles", "draft_prompts.json"), "utf8")), fp = pj.prompts.find((x) => x.id === "figure");
  ok(html.includes('id="prompts"') && html.includes("指示文をコピー") && html.includes(JSON.stringify(fp.text).slice(1, 40)) && loadPrompts(W).prompts.length === pj.prompts.length, "一覧に下絵の指示文（ひな形の全文とコピーのボタン）を載せる");
  const want = Object.entries(FIGURE_COLORS).filter(([k]) => k !== "道具").map(([, h]) => h).sort(), have = fp.colors.map((c) => c.hex).sort();
  ok(JSON.stringify(want) === JSON.stringify(have) && have.every((h) => fp.text.includes(h)), "人物の指示文の色は gen.figure の色の割り当て表と同じで、全文にすべて書いてある", have.join(" "));
  ok(fp.fill.some((x) => x.key === "〈視点〉") && fp.text.includes("〈視点〉") && fp.fill.every((x) => fp.text.includes(x.key)), "人物の指示文に〈視点〉の欄があり（背景とパースをそろえる）、欄はすべて全文に入っている");
  {
    // 全文の色は、色の表（colors）と部位・色の名前ごと同じ。表にない色は背景の白だけ（全文と表を別々に直してずれるのを防ぐ）
    const inText = [...fp.text.matchAll(/#[0-9A-F]{6}/gi)].map((m) => m[0].toUpperCase());
    const stray = inText.filter((h) => h !== "#FFFFFF" && !fp.colors.some((c) => c.hex === h));
    const lost = fp.colors.filter((c) => !fp.text.includes(`${c.name} ${c.hex}`));
    ok(!stray.length && !lost.length, "人物の指示文の全文の色は、色の表と同じ（色の名前と値の組で書いてあり、表にない色は背景の白だけ）", JSON.stringify({ stray, lost: lost.map((c) => c.part) }));
    const sel = fp.fill.filter((f) => f.kind === "選ぶ");
    ok(sel.length >= 2 && sel.every((f) => Array.isArray(f.options) && f.options.length >= 2) && fp.fill.every((f) => ["自由", "選ぶ"].includes(f.kind)) && !/英語で/.test(JSON.stringify(fp.fill)), "人物の指示文の欄は「自由」か「選ぶ」で、選ぶ欄には候補がある（英語を書かせない）");
  }
  {
    // 人物以外の指示文（motif）の色は gen.motif の色の表（MOTIF_COLORS）と同じ順で、全文にも色の名前と値の組で書いてある
    const mp = pj.prompts.find((x) => x.id === "motif");
    ok(mp && JSON.stringify(mp.colors.map((c) => c.hex)) === JSON.stringify(MOTIF_COLORS) && mp.colors.every((c) => mp.text.includes(`${c.name} ${c.hex}`)) && [...mp.text.matchAll(/#[0-9A-F]{6}/gi)].every((m) => m[0] === "#FFFFFF" || MOTIF_COLORS.includes(m[0].toUpperCase())), "人物以外の指示文の色は gen.motif の色の表と同じ順で、全文にも書いてある", mp ? mp.colors.map((c) => c.hex).join(" ") : "motif がない");
    ok(mp && mp.fill.every((f) => ["自由", "選ぶ"].includes(f.kind)) && mp.fill.filter((f) => f.kind === "選ぶ").every((f) => f.options?.length >= 2), "人物以外の指示文の欄は「自由」か「選ぶ」で、選ぶ欄には候補がある");
  }
  mkdirSync(join(W, "styles"), { recursive: true }); writeFileSync(join(W, "styles", "draft_prompts.json"), "{ 壊れている");
  r = await buildIndex(W);
  ok(r.warnings.some((w) => /draft_prompts\.json の書き方に誤り/.test(w)) && readFileSync(join(W, OUT_HTML), "utf8").includes('"prompts":[]'), "作業場所の指示文のひな形が壊れていると、注意を出して指示文の欄を出さない");
  rmSync(join(W, "styles"), { recursive: true, force: true });
  const before = statSync(join(W, THUMB_DIR, "new_pop.jpg")).mtimeMs;
  r = await buildIndex(W);
  ok(statSync(join(W, THUMB_DIR, "new_pop.jpg")).mtimeMs === before && thumbs().length === 6 && r.works.length === 7, "作り直しても縮小画像を作り直さず、重複もしない");
  renameSync(join(W, "new_pop"), join(W, "complete", "new_pop"));
  r = await buildIndex(W);
  ok(thumbs().includes("complete__new_pop.jpg") && !thumbs().includes("new_pop.jpg") && readFileSync(join(W, OUT_HTML), "utf8").includes('"path":"complete/new_pop"'), "complete/ へ移すと、一覧のリンクと縮小画像が新しい場所になり、古いものは消える", thumbs().join("・"));
  writeFileSync(join(W, "complete", "new_pop", "design.json"), "{}");   // 組み立て後に設定を直した
  utimesSync(join(W, "complete", "new_pop", "review", "check.json"), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
  ok(collectWorks(W).works.find((w) => w.name === "new_pop").checkStale, "設定を直した後に組み立てていない作品は「確認画像が古い」");
  ok((await refreshIndex(W)) === null, "環境変数 WORKS_INDEX=off のときは、道具の後に一覧を作らない");
  delete process.env.WORKS_INDEX;
  ok((await refreshIndex(ROOT)) === null || !existsSync(join(ROOT, "dev_progress.md")), "テンプレート開発用のフォルダ（dev_progress.md がある所）では一覧を作らない");
  process.env.WORKS_INDEX = "off";

  // 素材の一覧：共通の素材（下のフォルダも）と作品の assets/。大きさ・透明・使っている作品・写し
  mkdirSync(join(W, "common_assets", "images", "set"), { recursive: true });
  writeFileSync(join(W, "common_assets", "images", "set", "logo.png"), makePng(30, 20, (x) => (x < 15 ? [200, 30, 30, 255] : [0, 0, 0, 0])));
  writeFileSync(join(W, "common_assets", "mark.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 20"><rect width="60" height="20" fill="#111"/></svg>');
  const jpg = readdirSync(join(ROOT, "styles", "samples")).find((f) => f.endsWith(".jpg"));
  mkdirSync(join(W, "same", "assets"), { recursive: true });
  copyFileSync(join(ROOT, "styles", "samples", jpg), join(W, "same", "assets", "photo.jpg"));
  writeFileSync(join(W, "same", "assets", "mark.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 20"><rect width="60" height="20" fill="#111"/></svg>');
  writeFileSync(join(W, "same", "design.json"), JSON.stringify({ format: { size: "A4" }, images: { p: "assets/photo.jpg", gone: "assets/missing.png" } }));
  const { assets, warnings: aw } = collectAssets(W), A = Object.fromEntries(assets.map((x) => [x.path, x]));
  const logo = A["common_assets/images/set/logo.png"], photo = A["same/assets/photo.jpg"], svgA = A["common_assets/mark.svg"];
  ok(logo && photo && svgA && assets.length === 4, "共通の素材（下のフォルダも）と作品の assets/ の画像を集める", Object.keys(A).join("・"));
  ok(logo.width === 30 && logo.height === 20 && logo.alpha && photo.width > 0 && !photo.alpha && svgA.kind === "絵（SVG）", "PNG・JPG・SVG の大きさと、背景を透明にできるかを読む", JSON.stringify([logo, photo, svgA].map((x) => [x.width, x.height, x.alpha, x.kind])));
  ok(photo.usedBy.join() === "same" && svgA.copies.join() === "same" && aw.some((w) => /missing\.png/.test(w)), "使っている作品・写しを使っている作品と、見つからない素材の注意", JSON.stringify([photo.usedBy, svgA.copies, aw]));
  const info = imageInfo(join(TMP, "none.png"));
  ok(info === null, "読めない画像は null（一覧からは外さない）");
  await buildAssetsIndex(W);
  const at = readdirSync(join(W, ASSET_THUMB_DIR));
  ok(existsSync(join(W, ASSETS_HTML)) && at.length === 4 && at.filter((f) => f.endsWith(".png")).length === 3 && at.some((f) => /_logo\.png$/.test(f)), "素材の一覧と縮小画像を作る（透明にできる素材は PNG）", at.join("・"));

  // 直近のアート作品は、作品 README の作成日でも選べる（旧方式の表がない作業場所）
  mkdirSync(join(TMP, "art_ws", "complete", "z_art"), { recursive: true });
  writeFileSync(join(TMP, "art_ws", "complete", "z_art", "design.json"), JSON.stringify({ design: { intent: "art", methods: ["halftone"] } }));
  writeFileSync(join(TMP, "art_ws", "complete", "z_art", "README.md"), "| 状態 | 書き出し済み |\n| 作成日 | 2026-10-09 |\n");
  ok(JSON.stringify(recentArt(join(TMP, "art_ws")).map((w) => [w.name, w.date])) === JSON.stringify([["complete/z_art", "2026-10-09"]]), "直近のアート作品を、作品 README の作成日・状態から読む", JSON.stringify(recentArt(join(TMP, "art_ws"))));
  rmSync(TMP, { recursive: true, force: true });
  mkdirSync(TMP, { recursive: true });
}

console.log("見た目の回帰比較（visual_diff.mjs）");
{
  const vb = await diffBrowser();
  try {
    const d = base(), assets = loadAssets(TMP, d).assets, tmp = join(TMP, "render");
    const a = (await shootPng(vb, d, assets, { width: 600, tmp })).png, b = (await shootPng(vb, d, assets, { width: 600, tmp })).png;
    const same = await diffPng(vb, a, b);
    ok(!same.changed && same.pixels === 0, "同じ設定を2回組むと、見た目は同じ（変化なし）", JSON.stringify({ ...same, png: undefined }));
    d.layers[0].elements.push({ id: "足した四角", type: "custom", svg: '<rect x="20" y="20" width="12" height="12" fill="#000000"/>' });
    const moved = await diffPng(vb, a, (await shootPng(vb, d, assets, { width: 600, tmp })).png);
    ok(moved.changed && moved.box && moved.box[0] < 15 && moved.box[1] < 15 && moved.png, "小さな要素を1つ足すと「変わった」と判定し、その範囲と差分の画像を返す", JSON.stringify({ ...moved, png: Boolean(moved.png) }));
  } finally { await vb.close(); }
  if (process.argv.includes("--visual")) {
    const { lines, bad } = await runVisual("compare");
    ok(!bad, "代表作品の見た目が基準から変わっていない", lines.join("\n      "));
  }
}

console.log("生成スクリプト（gen.mjs・generate.mjs）");
{
  const name = "zz_test_gen", dir = join(ROOT, name), file = join(dir, "design.json");
  const gen = (allow = false) => {
    try { return { code: 0, out: execFileSync(process.execPath, [join(ROOT, "tools", "generate.mjs"), name], { cwd: ROOT, stdio: "pipe" }).toString() }; }
    catch (e) { if (!allow) throw e; return { code: e.status, out: e.stdout.toString() + e.stderr.toString() }; }
  };
  const design = (extra = {}) => ({ format: A4, design: { mode: "free", seed: 3, ...extra }, product: {}, store: {}, colors: {}, fonts: {},
    layers: [{ name: "絵", elements: [{ id: "線A", type: "custom", svg: "" }, { id: "線B", type: "custom", svg: "" }, { id: "地", type: "rect", box: "full", fill: "#FFFFFF" }] }] });
  // 線A は design.design.countA 本、線B は 5 本。座標は細かい小数のまま渡し、gen.el が丸める
  const script = (body) => writeFileSync(join(dir, "source", "generate.mjs"), `export default ({ design, gen }) => {\n${body}\n};\n`);
  const lines = (id, n) => `((r) => Array.from({ length: ${n} }, () => gen.el("path", { d: \`M\${r() * 210},\${r() * 297} L\${r() * 210},\${r() * 297}\`, stroke: "#000", "stroke-width": 0.3333333 })).join(""))(gen.rng(${JSON.stringify(id)}))`;
  // 要素の中身は assets/gen/ の SVG（svgFile）にある。読むときは包みの <svg> を外す
  const svgOf = (id) => { const e = JSON.parse(readFileSync(file, "utf8")).layers[0].elements.find((x) => x.id === id); if (e?.svgFile) e.svg = unwrapSvg(readFileSync(join(dir, e.svgFile), "utf8")); return e; };
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "source"), { recursive: true });
  try {
    writeFileSync(file, JSON.stringify(design({ countA: 3 }), null, 2));
    script(`return { "線A": { svg: ${lines("線A", "design.design.countA")}, params: { count: design.design.countA } }, "線B": ${lines("線B", 5)} };`);
    gen();
    const first = readFileSync(file, "utf8");
    gen();
    ok(readFileSync(file, "utf8") === first, "同じ条件で2回実行すると、design.json が同じになる");
    const a = svgOf("線A"), b = svgOf("線B");
    ok(!/\d\.\d{3,}/.test(a.svg + b.svg) && /stroke-width="0\.33"/.test(a.svg), "座標と数は小数2桁に丸める（mm の紙面）", a.svg.slice(0, 120));
    ok(a.gen?.seed === hashSeed("3:線A") && a.gen.params?.count === 3 && a.gen.script === "source/generate.mjs", "要素に作り方の記録（gen：script・seed・params・lib）を書く", JSON.stringify(a.gen));
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).dependencies;
    ok(Object.keys(a.gen.lib).length === 6 && Object.entries(a.gen.lib).every(([n, v]) => v && v === pkg[n]), "gen.lib の版（6つの道具）は package.json で固定した版と同じ", JSON.stringify(a.gen.lib));
    ok(JSON.stringify(svgOf("地")) === JSON.stringify(design().layers[0].elements[2]), "custom 以外の要素には触らない");

    // 線A の本数だけを変えても、線B の形は変わらない（種は要素ごと）
    const d2 = JSON.parse(readFileSync(file, "utf8")); d2.design.countA = 8; writeFileSync(file, JSON.stringify(d2, null, 2));
    gen();
    ok(svgOf("線B").svg === b.svg && svgOf("線A").svg !== a.svg, "1つの要素の条件を変えても、ほかの要素の形は変わらない");
    // 記録した種を変えると、その要素だけ形が変わる
    const d3 = JSON.parse(readFileSync(file, "utf8")); d3.layers[0].elements[1].gen.seed = 99; writeFileSync(file, JSON.stringify(d3, null, 2));
    gen();
    ok(svgOf("線B").svg !== b.svg && svgOf("線B").gen.seed === 99, "要素に記録した種（gen.seed）を変えると、その要素の形が変わる");
    // 生成した中身（assets/gen/ の SVG）が消えていても、generate で作り直せる（build は「ありません」で止まる）
    rmSync(join(dir, svgOf("線A").svgFile));
    const gLost = gen(true);
    ok(gLost.code === 0 && existsSync(join(dir, svgOf("線A").svgFile)), "生成した中身のファイルが消えていても、generate で作り直せる", gLost.out);

    const before = readFileSync(file, "utf8");
    const refuse = (label, body, re) => {
      script(body);
      const x = gen(true);
      ok(x.code !== 0 && re.test(x.out) && readFileSync(file, "utf8") === before, label, x.out.trim());
    };
    refuse("custom でない要素の id はエラーで、何も書き込まない", `return { "線A": "<path d='M0,0'/>", "地": "<path d='M0,0'/>" };`, /custom ではない要素/);
    refuse("ない id はエラー", `return { "ない要素": "<path d='M0,0'/>" };`, /この id の要素が design.json にありません/);
    refuse("custom に文字（<text>）を入れるとエラー", `return { "線A": "<text>あ</text>" };`, /文字（<text>）/);
    refuse("使えないタグはエラー", `return { "線A": "<foreignObject/>" };`, /使えないタグ <foreignObject>/);
    refuse("外のファイルへのつながりはエラー", `return { "線A": "<image href='https://example.com/a.png'/>".replace(/'/g, '"') };`, /外のファイル/);
    {
      // 生成時の検査（checkSvg）は、組み立て時（engine.js の sanitize）と同じ規則で止める
      const bad = [`<image href='https://example.com/a.png'/>`, `<image href="data:image/svg+xml;base64,AAAA"/>`, `<rect style="fill:url(http://example.com/x)"/>`, `<rect fill="url('file:///a')"/>`, `<a href="javascript:alert(1)"/>`];
      const good = [`<rect fill="url(#g)"/>`, `<use href='#a'/>`, `<image href="data:image/png;base64,AAAA"/>`];
      const r1 = bad.map((x) => checkSvg(x).some((m) => /外のファイル/.test(m))), r2 = good.map((x) => checkSvg(x).length === 0);
      ok(r1.every(Boolean) && r2.every(Boolean), "生成時の検査は、組み立て時と同じく外部参照（' の href・SVG の data・url() の外部）を止め、中の参照は通す", JSON.stringify([r1, r2]));
    }
    refuse("空の中身はエラー", `return { "線A": { svg: "" } };`, /中身が空/);
    refuse("gen.el で文字を作ろうとするとエラー", `return { "線A": gen.el("text", {}) };`, /gen.el：<text>/);
    // 古い形（design.json を自分で書き換える）は実行しない（読み込むだけで書き換わってしまうため）
    writeFileSync(join(dir, "source", "generate.mjs"), `import { writeFileSync } from "node:fs";\nwriteFileSync(new URL("../design.json", import.meta.url), "{}");\n`);
    const x = gen(true);
    ok(x.code !== 0 && /古い形/.test(x.out) && readFileSync(file, "utf8") === before, "古い形のスクリプトは実行せず、そのまま実行するよう案内する", x.out.trim());
    {
      // 生成物の名前（id の 32bit の印）が別の要素や images の素材と同じになるときは、上書きせずに止める。「要素407575」と「要素1128880」は印が同じ
      const dc = design(); dc.layers[0].elements.push({ id: "要素407575", type: "custom", svg: "" }, { id: "要素1128880", type: "custom", svg: "" });
      writeFileSync(file, JSON.stringify(dc, null, 2));
      const bc = readFileSync(file, "utf8");
      script(`return { "要素407575": "<path d='M0,0 L1,1'/>" };`);
      const c1 = gen(true);
      ok(c1.code !== 0 && /要素「要素1128880」と同じ/.test(c1.out) && readFileSync(file, "utf8") === bc, "生成物の名前が別の要素と同じになるときはエラーで、何も書き込まない", c1.out.trim());
      const di = design(); di.images = { [genName("紙")]: "assets/photo.png" }; di.layers[0].elements.push({ id: "紙", type: "image", box: "full" }); writeFileSync(file, JSON.stringify(di, null, 2));
      script(`return { "紙": gen.texture("紙", { w: 10, h: 10 }) };`);
      const c2 = gen(true);
      ok(c2.code !== 0 && /images の別の素材（assets\/photo\.png）/.test(c2.out), "生成物の名前が images の別の素材の名前と同じときもエラー", c2.out.trim());
    }

    writeFileSync(file, JSON.stringify(design({ countA: 3 }), null, 2));   // 前の試験の記録（gen）を消して始める
    // 生成した中身は assets/gen/ の SVG（紙面の大きさで包む）。design.json には参照（svgFile）だけ。読むと中身が戻る
    script(`const p = gen.params("線A", { count: 3, width: 0.3 });\nreturn { "線A": ((r) => Array.from({ length: p.count }, () => gen.el("path", { d: \`M\${r() * 210},10 L\${r() * 210},20\`, stroke: "#000", "stroke-width": p.width })).join(""))(gen.rng("線A")), "線B": ${lines("線B", 5)} };`);
    let gx = gen(true);
    const raw = JSON.parse(readFileSync(file, "utf8")).layers[0].elements[0], fileA = raw.svgFile && readFileSync(join(dir, raw.svgFile), "utf8");
    ok(gx.code === 0 && !raw.svg && /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 210 297">/.test(fileA || "") && (unwrapSvg(fileA).match(/<path /g) || []).length === 3, "中身は assets/gen/ に、その層だけ開ける SVG として書く（design.json には svgFile だけ）", gx.out.trim());
    ok(loadDesign(name).design.layers[0].elements[0].svg === unwrapSvg(fileA), "loadDesign は svgFile の中身を読み込む（組み立て・検査は今までどおり）");
    ok(JSON.stringify(raw.gen.params) === JSON.stringify({ count: 3, width: 0.3 }) && raw.gen.sig === genSignature(readFileSync(join(dir, "source", "generate.mjs"), "utf8"), raw.gen), "gen.params の値（初期値）と作り方の印（sig）を記録する", JSON.stringify(raw.gen));
    {
      // 書体に入っていない太さは注意（くり抜き・画像入りの文字は輪郭が取れず、画面では近い太さで出る）
      const fw = (weight) => printWarnings(dir, { ...loadDesign(name).design, fonts: { title: { family: "Playfair Display", weight } } }, {}).filter((w) => /太さ/.test(w.msg));
      ok(fw(900).some((w) => /太さ 900 は入っていません（入っている太さ：400・700）/.test(w.msg)) && !fw(700).length, "書体に入っていない太さを指定すると注意し、入っている太さを示す", show(fw(900)));
    }
    // 利用者の「線を減らして・太く」は、design.json の gen.params を変えて作り直す
    const dp = JSON.parse(readFileSync(file, "utf8")); dp.layers[0].elements[0].gen.params = { count: 7, width: 0.5 }; writeFileSync(file, JSON.stringify(dp, null, 2));
    const stale = printWarnings(dir, loadDesign(name).design, {});
    ok(stale.some((w) => w.id === "線A" && /作り直すと、今の条件/.test(w.msg)) && !stale.some((w) => w.id === "線B"), "gen.params を変えたのに作り直していない要素は、組み立てのときに注意", show(stale));
    const beforeB = svgOf("線B").svg;
    gen();
    const A2 = svgOf("線A");
    ok((A2.svg.match(/<path /g) || []).length === 7 && /stroke-width="0.5"/.test(A2.svg) && A2.gen.params.count === 7 && svgOf("線B").svg === beforeB, "gen.params の値で作り直され、ほかの要素は変わらない");
    ok(!printWarnings(dir, loadDesign(name).design, {}).some((w) => /作り直す/.test(w.msg)), "作り直すと、古いという注意は消える");
    writeFileSync(join(dir, "source", "generate.mjs"), readFileSync(join(dir, "source", "generate.mjs"), "utf8") + "\n// 書き足し\n");
    ok(printWarnings(dir, loadDesign(name).design, {}).some((w) => w.id === "線A" && /作り直す/.test(w.msg)), "スクリプトを変えて作り直していないときも注意");
    {
      // スクリプトの初期値を直したとき：記録が前回の初期値のままなら新しい初期値を使う。利用者が変えた値は残し、初期値も変わっていれば注意する
      const pScript = (count, width) => script(`const p = gen.params("線A", { count: ${count}, width: ${width} });\nreturn { "線A": ((r) => Array.from({ length: p.count }, () => gen.el("path", { d: \`M\${r() * 210},10 L\${r() * 210},20\`, stroke: "#000", "stroke-width": p.width })).join(""))(gen.rng("線A")), "線B": ${lines("線B", 5)} };`);
      writeFileSync(file, JSON.stringify(design({ countA: 3 }), null, 2));
      pScript(3, 0.3); gen();
      ok(JSON.stringify(svgOf("線A").gen.defaults) === JSON.stringify({ count: 3, width: 0.3 }), "gen.params の初期値を gen.defaults に記録する", JSON.stringify(svgOf("線A").gen));
      pScript(4, 0.3); let gd = gen(true);
      ok(svgOf("線A").gen.params.count === 4 && !/△ gen.params/.test(gd.out), "記録の値が前回の初期値のままなら、スクリプトの新しい初期値を使う（注意なし）", gd.out.trim());
      const du = JSON.parse(readFileSync(file, "utf8")); du.layers[0].elements[0].gen.params.width = 0.5; writeFileSync(file, JSON.stringify(du, null, 2));
      pScript(4, 0.6); gd = gen(true);
      ok(svgOf("線A").gen.params.width === 0.5 && /「線A」の「width」は design.json に書いた 0.5 を使いました（スクリプトの初期値も 0.3 → 0.6/.test(gd.out), "利用者が変えた値は残し、スクリプトの初期値も変わっていれば注意する", gd.out.trim());
      gd = gen(true);
      ok(svgOf("線A").gen.params.width === 0.5 && !/△ gen.params/.test(gd.out), "もう一度作り直すと、同じ注意は出ない", gd.out.trim());
      const dl = JSON.parse(readFileSync(file, "utf8")); delete dl.layers[0].elements[0].gen.defaults; dl.layers[0].elements[0].gen.params = { count: 4, width: 0.9 }; writeFileSync(file, JSON.stringify(dl, null, 2));
      gd = gen(true);
      ok(svgOf("線A").gen.params.width === 0.9 && /「width」は design.json に記録された 0.9 を使いました（スクリプトの初期値は 0.6/.test(gd.out), "初期値の記録がない古い作品で、記録の値が初期値と違えば注意する", gd.out.trim());
    }
    {
      // 生成スクリプトが読んだ設定（配色など）を変えて作り直していなければ注意。読んでいない設定・組み立てで足す取引先の基準では注意しない
      const dc = design({ countA: 3 }); dc.colors = { background: "#C0392B", other: "#000000" }; writeFileSync(file, JSON.stringify(dc, null, 2));
      script(`const keys = Object.keys(design.colors).length;\nreturn { "線A": gen.el("rect", { x: 0, y: 0, width: 10 + keys, height: 10, fill: design.colors.background }), "線B": ${lines("線B", 5)} };`);
      gen();
      const g0 = JSON.parse(readFileSync(file, "utf8")).layers[0].elements[0].gen;
      ok(g0.uses?.["/colors/background"] === "#C0392B" && JSON.stringify(g0.uses?.["/colors/*"]) === '["background","other"]' && g0.uses?.["/format/unit"] !== undefined, "生成スクリプトと gen の部品が読んだ設定（配色・キーの並び・形式）を gen.uses に記録する", JSON.stringify(g0.uses));
      const warnsAfter = (edit) => { const d = JSON.parse(readFileSync(file, "utf8")); edit(d); writeFileSync(file, JSON.stringify(d, null, 2)); return printWarnings(dir, loadDesign(name).design, {}).filter((w) => /作るときに使った設定/.test(w.msg)); };
      ok(!warnsAfter(() => {}).length, "作り直した直後は、設定の注意を出さない");
      let w = warnsAfter((d) => { d.colors.background = "#1E40FF"; });
      ok(w.some((x) => x.id === "線A" && /colors\.background：#C0392B → #1E40FF/.test(x.msg)) && w.some((x) => x.id === "線B"), "読んだ配色を変えて作り直していなければ、何がどう変わったかを注意する（同じ回に作った要素すべて）", show(w));
      gen();
      ok(!warnsAfter(() => {}).length, "作り直すと、設定の注意は消える");
      w = warnsAfter((d) => { d.colors.other = "#FFFFFF"; d.product = { name: "読んでいない" }; });
      ok(!w.length, "読んでいない設定を変えても注意しない", show(w));
      w = warnsAfter((d) => { d.colors.accent = "#00AA00"; });
      ok(w.some((x) => /colors\.\*：background,other → background,other,accent/.test(x.msg)), "キーの並びを読んだときは、色を足しても注意する", show(w));
      // 未設定（既定の色で描く）→ まとまりを足した変更、キーの順だけの変更（Object.values の順に描く）も見逃さない
      const dd = design({ countA: 3 }); dd.colors = { a: "#111111", b: "#222222" }; writeFileSync(file, JSON.stringify(dd, null, 2));
      script(`const o = design.paint ?? {};\nconst cs = Object.values(design.colors);\nreturn { "線A": gen.el("rect", { x: 0, y: 0, width: 10, height: 10, fill: o.ink ?? "#FF0000" }), "線B": gen.el("rect", { x: 0, y: 0, width: 10, height: 10, fill: cs[0] }) };`);
      gen();
      ok(JSON.stringify(JSON.parse(readFileSync(file, "utf8")).layers[0].elements[0].gen.uses["/paint"]) === '{"$":"なし"}', "未設定の場所を読んだことも記録する（null・まとまりと区別）");
      w = warnsAfter((d) => { d.paint = { ink: "#0000FF" }; });
      ok(w.some((x) => x.id === "線A" && /paint：未設定 → まとまり/.test(x.msg)), "未設定だった設定にまとまりを足すと注意する", show(w));
      warnsAfter((d) => { delete d.paint; });
      w = warnsAfter((d) => { d.colors = { b: "#222222", a: "#111111" }; });
      ok(w.some((x) => x.id === "線B" && /colors\.\*：a,b → b,a/.test(x.msg)), "キーの順だけを入れ替えても注意する（並びは実際の順で記録）", show(w));
      w = warnsAfter((d) => { d.colors = { a: "#111111", b: "#222222" }; d.paint = null; });
      ok(w.some((x) => /paint：未設定 → null/.test(x.msg)), "未設定と null も区別する", show(w));
    }
    // 読み込んだファイル（写真・マスク）の中身も作り方の印に入る。差し替えて作り直していなければ注意、消えていれば注意
    mkdirSync(join(dir, "assets"), { recursive: true });
    writeFileSync(join(dir, "assets", "mask.png"), makePng(20, 20, (x) => (x < 10 ? [230, 60, 50, 255] : [40, 60, 220, 255])));
    const dIn = JSON.parse(readFileSync(file, "utf8")); delete dIn.layers[0].elements[0].gen; writeFileSync(file, JSON.stringify(dIn, null, 2));
    script(`const ph = gen.photo("assets/mask.png", { x: 0, y: 0, w: 100, h: 100 });\nreturn { "線A": gen.el("path", { d: \`M0,0 L\${ph.box.w},10\`, stroke: "#000" }), "線B": ${lines("線B", 5)} };`);
    gx = gen(true);
    const gIn = svgOf("線A").gen;
    ok(gx.code === 0 && /^[0-9a-f]{16}$/.test(gIn.inputs?.["assets/mask.png"] || "") && Object.keys(gIn.inputs).length === 1, "生成スクリプトが読んだファイルの中身の印を gen.inputs に記録する（作品から見た場所で）", JSON.stringify(gIn) + gx.out);
    ok(!printWarnings(dir, loadDesign(name).design, {}).some((w) => /作り直す|ありません/.test(w.msg)), "読んだファイルが変わっていなければ注意しない");
    writeFileSync(join(dir, "assets", "mask.png"), makePng(20, 20, (x) => (x < 12 ? [230, 60, 50, 255] : [40, 60, 220, 255])));
    const swapped = printWarnings(dir, loadDesign(name).design, {});
    ok(swapped.some((w) => w.id === "線A" && /assets\/mask.png）が、前に作ったときから変わっています/.test(w.msg)), "読んだファイルを差し替えて作り直していないときは注意", show(swapped));
    gen();
    ok(!printWarnings(dir, loadDesign(name).design, {}).some((w) => /作り直す|変わっています/.test(w.msg)), "作り直すと、ファイルが変わったという注意は消える");
    rmSync(join(dir, "assets", "mask.png"));
    ok(printWarnings(dir, loadDesign(name).design, {}).some((w) => w.id === "線A" && /assets\/mask.png）がありません/.test(w.msg)), "読んだファイルが消えていれば注意");
    // 下絵（assets/draft/）は形の元にだけ使う。images に入れたら検査がエラーにする（場所で読むのはよい）
    ok(draftImages(dir, { images: { a: "assets/draft/pose.png", b: "assets/photo.png", c: "./assets/draft/../photo.png", d: "" } }).join() === "a（assets/draft/pose.png）", "下絵（assets/draft/）を images に入れると見つける（ほかの素材は見逃す）");
    {
      // 紙面で使っていない空の画像の欄（ひな形の images.product など）では、書き出しを止めない
      const lay = (els) => [{ id: "絵", elements: els }];
      const m1 = loadAssets(dir, { images: { product: "", logo: "" }, layers: lay([{ id: "ロゴ", type: "image", src: "logo" }]) }).missing;
      const m2 = loadAssets(dir, { images: { water: "" }, layers: lay([{ id: "見出し", type: "text", fill: { image: "water" } }]) }).missing;
      ok(m1.join() === "logo（未提供）" && m2.join() === "water（未提供）", "使っていない空の画像の欄は、足りない素材に数えない（使っている欄・文字の中の写真は数える）", JSON.stringify([m1, m2]));
    }
    ok(draftImages(dir, { images: { a: "assets/Draft/pose.png", b: "ASSETS/DRAFT/pose.png" } }).length === 2, "大文字小文字を変えた下絵の場所（assets/Draft/ など）も見つける");
    {
      const png = makePng(8, 8, () => [10, 200, 30, 255]);
      mkdirSync(join(dir, "assets", "draft"), { recursive: true });
      writeFileSync(join(dir, "assets", "draft", "pose.png"), png); writeFileSync(join(dir, "assets", "copied.png"), png);
      writeFileSync(join(dir, "assets", "other.png"), makePng(8, 8, () => [200, 10, 30, 255]));
      const found = draftImages(dir, { images: { a: "assets/copied.png", b: "assets/other.png" }, layers: [{ elements: [{ id: "生成", svgFile: "assets/draft/x.svg" }] }] });
      ok(found.join() === "a（assets/copied.png）,要素「生成」の svgFile（assets/draft/x.svg）", "下絵を写したファイル（中身が同じ）と、下絵の場所を指す svgFile も見つける（中身の違う素材は見逃す）", found.join());
      rmSync(join(dir, "assets", "draft"), { recursive: true }); rmSync(join(dir, "assets", "copied.png")); rmSync(join(dir, "assets", "other.png"));
    }
    const gS = genSignature("x", { seed: 1, params: { a: 1 }, lib: { p: "1" } });
    ok(gS === genSignature("x", { seed: 1, params: { a: 1 }, lib: { p: "1" }, inputs: {} }) && gS !== genSignature("x", { seed: 1, params: { a: 1 }, lib: { p: "1" }, inputs: { "a.png": "0" } }), "gen.inputs のない古い記録の印は今までと同じ値（作り直しの注意が急に出ない）");
    script(`const p = gen.params("線A", { count: 3, width: 0.3 });\nreturn { "線A": ((r) => Array.from({ length: p.count }, () => gen.el("path", { d: \`M\${r() * 210},10 L\${r() * 210},20\`, stroke: "#000", "stroke-width": p.width })).join(""))(gen.rng("線A")), "線B": ${lines("線B", 5)} };`);
    const dBack = JSON.parse(readFileSync(file, "utf8")); dBack.layers[0].elements[0].gen = { params: { count: 7, width: 0.5 } }; writeFileSync(file, JSON.stringify(dBack, null, 2));
    gen();
    for (const [bad, re, label] of [[{ count: "7" }, /number で書いて/, "条件の種類が初期値と違う"], [{ lines: 4 }, /条件「lines」はスクリプトにありません/, "スクリプトにない条件"]]) {
      const db = JSON.parse(readFileSync(file, "utf8")); db.layers[0].elements[0].gen.params = bad; writeFileSync(file, JSON.stringify(db, null, 2));
      const keep = readFileSync(file, "utf8"); gx = gen(true);
      ok(gx.code !== 0 && re.test(gx.out) && readFileSync(file, "utf8") === keep, `gen.params で${label}とエラー（何も書き込まない）`, gx.out.trim());
    }
    const dm = JSON.parse(readFileSync(file, "utf8")); dm.layers[0].elements[0].svgFile = "assets/gen/none.svg"; writeFileSync(file, JSON.stringify(dm, null, 2));
    try { execFileSync(process.execPath, [join(ROOT, "tools", "build.mjs"), name], { cwd: ROOT, stdio: "pipe" }); gx = { code: 0, out: "" }; }
    catch (e) { gx = { code: e.status, out: e.stdout.toString() + e.stderr.toString() }; }
    ok(gx.code !== 0 && /中身 assets\/gen\/none.svg がありません/.test(gx.out), "svgFile のファイルがないと build がエラー（作り直しを案内）", gx.out.trim());

    const engineAllowed = new Set(readFileSync(join(ROOT, "components", "engine.js"), "utf8").match(/const ALLOWED = new Set\(\[([\s\S]*?)\]\)/)[1].match(/"(\w+)"/g).map((s) => s.slice(1, -1)));
    ok([...engineAllowed].filter((t) => !["text", "tspan"].includes(t)).sort().join() === [...GEN_ALLOWED].sort().join(), "gen.mjs の使えるタグは engine.js の一覧（文字を除く）と同じ");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // 図形の計算（gen.geo・Paper.js）
  const g = makeGen({ format: A4, layers: [] }).geo;
  const cut = g.d(g.subtract(g.circle(50, 50, 30), g.rect(40, 10, 60, 40)));
  ok(/^M20,50 C/.test(cut) && !/[a-z]/.test(cut) && !/\d\.\d{3,}/.test(cut), "形を引いた結果を、絶対座標・小数2桁の path にする", cut);
  let msg = "";
  try { g.d(g.intersect(g.circle(0, 0, 1), g.circle(100, 100, 1))); } catch (e) { msg = e.message; }
  ok(/形が空です/.test(msg), "計算の結果が空の形は、d にするときにエラー", msg);
  ok(g.d(g.circle([50, 50], 30)) === g.d(g.circle(50, 50, 30)) && g.d(g.ellipse([10, 10], 5, 3)) === g.d(g.ellipse(10, 10, 5, 3)), "circle・ellipse は中心を [x, y] でも書ける（gen.field と同じ書き方）");
  for (const [f, label] of [[() => g.circle([1, 2]), "circle の半径がない"], [() => g.subtract(g.circle(1, 2, undefined), g.rect(0, 0, 5, 5)), "数でない半径の形を引く"], [() => g.rect(0, 0, NaN, 5), "rect の幅が NaN"], [() => g.poly([[0, 0], [1, NaN], [2, 2]]), "poly の点が NaN"]]) {
    msg = ""; try { f(); } catch (e) { msg = e.message; }
    ok(/数ではありません/.test(msg), `gen.geo は${label}ときエラーにする（止まらなくならない）`, msg);
  }
  const ring = g.d(g.subtract(g.circle(0, 0, 10), g.circle(0, 0, 5)));
  ok(ring.split("M").length - 1 === 2, "穴のある形は、外側と穴の2つの線になる", ring);
  const curve = g.smooth([[0, 0], [50, 20], [100, 0]], false), pts = g.along(curve, { count: 3 });
  ok(pts.length === 3 && Math.abs(pts[1].x - 50) < 0.01 && Math.abs(pts[1].y - 20) < 0.01 && Math.abs(pts[1].angle) < 0.5, "along は線に沿って等間隔の点と向きを返す", JSON.stringify(pts[1]));
  const xs = g.intersections(g.circle(50, 50, 30), g.rect(40, 10, 60, 40));
  ok(xs.length === 2, "intersections は交点を返す", JSON.stringify(xs));
  const wavy = g.smooth(Array.from({ length: 200 }, (_, i) => [i * 0.5, Math.sin(i / 7) * 20]), true);
  ok(Math.abs(g.area(g.path(g.d(wavy))) - g.area(wavy)) / g.area(wavy) < 0.002, "丸めた path に直しても、形の面積はほぼ変わらない（誤差が積み重ならない）");
  const donut = g.subtract(g.circle(50, 50, 30), g.circle(50, 50, 10)), across = g.poly([[0, 50], [100, 50]], false);
  ok(g.d(g.clipLine(across, donut)) === "M20,50 L40,50 M60,50 L80,50" && g.d(g.clipLine(across, donut, false)) === "M0,50 L20,50 M40,50 L60,50 M80,50 L100,50", "clipLine は線を面の内側・外側で切る（穴もまたがない）", g.d(g.clipLine(across, donut)));
  const pieces = g.parts(g.unite(donut, g.circle(120, 50, 5)));
  ok(pieces.length === 2 && pieces.some((p) => g.d(p).split("M").length - 1 === 2), "parts は離れた部分ごとに分け、穴は外側の部分に残す", pieces.map((p) => g.d(p).slice(0, 30)).join(" / "));

  // 手描き風の線（gen.sketch・Rough.js）
  const G = makeGen({ format: A4, layers: [] }), sk = G.sketch;
  const box = { rect: [10, 10, 80, 40] }, a1 = sk(box, { seed: 3, fill: "#D8341F" });
  ok(a1 === sk(box, { seed: 3, fill: "#D8341F" }) && a1 !== sk(box, { seed: 4, fill: "#D8341F" }), "同じ種なら同じ線、種を変えると違う線になる");
  ok(!/\d\.\d{3,}/.test(a1) && checkSvg(a1).length === 0, "手描きの線は小数2桁に丸め、custom に書けるタグだけを使う", a1.slice(0, 100));
  const err = (fn) => { try { fn(); return ""; } catch (e) { return e.message; } };
  ok(/seed（乱数の種）を必ず/.test(err(() => sk(box, {}))), "種のない手描きはエラー（毎回形が変わるのを防ぐ）");
  ok(/ひな形「nope」がありません/.test(err(() => sk(box, { seed: 1, preset: "nope" }))) && /知らない項目「wobble」/.test(err(() => sk(box, { seed: 1, wobble: 2 }))), "知らないひな形・知らない項目はエラー");
  const sketchJson = JSON.parse(readFileSync(join(ROOT, "styles", "sketch.json"), "utf8"));
  ok(sketchJson.presets.every((p) => !err(() => roughOptions(p.id))), "sketch.json のひな形はすべて読める", sketchJson.presets.map((p) => p.id).join("・"));
  ok(roughOptions({ preset: "pencil-soft", hachureGap: 0.7 }).hachureGap === 0.7, "直接書いた hachureGap は、ひな形の fill.gap より強い");
  const pxW = makeGen({ format: { unit: "px", widthPx: 1050, heightPx: 1050 }, layers: [] }).sketch(box, { seed: 1, preset: "pencil-soft" });
  ok(/stroke-width="1\.8"/.test(pxW), "画面用（px）の作品では、mm のひな形を横幅÷210 倍にする（0.35mm → 1.8px）", pxW.match(/stroke-width="[^"]*"/)?.[0]);
  // contain：塗りの線を形の縁で切る。base：正確な形の平らな塗りを下に敷く
  const inside = sk(box, { seed: 2, base: "#FFFFFF", fill: "#1E2C4F", stroke: "none" });
  const nums = [...inside.matchAll(/d="([^"]*)" fill="none" stroke="#1E2C4F"/g)].flatMap((m) => m[1].match(/-?\d+(?:\.\d+)?/g).map(Number));
  ok(/^<path d="M[\d.,L ]+Z" fill="#FFFFFF"\/>/.test(inside) && ["10,10", "90,10", "90,50", "10,50"].every((p) => inside.split("/>")[0].includes(p)) && nums.length && nums.every((n) => n >= 9.99 && n <= 90.01), "base は正確な形を下に敷き、塗りの線は形の外にはみ出さない", inside.slice(0, 120));
  const openLine = sk(G.geo.smooth([[0, 0], [50, 10], [100, 0]], false), { seed: 1, preset: "marker" });
  ok((openLine.match(/M/g) || []).length === 1, "開いた線は継ぎ目のない1本の線で描く", openLine.slice(0, 120));
  // 揺れを0にして、短い線・半端な長さの線も始点から終点まで描かれることを確かめる
  const flat = { seed: 1, roughness: 0, bowing: 0, maxRandomnessOffset: 0, disableMultiStroke: true };
  const spans = [2, 5, 10, 23].map((len) => {
    const d = sk(G.geo.poly([[0, 0], [len, 0]], false), flat).match(/d="([^"]*)"/)?.[1] ?? "";
    const xs = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number).filter((_, i) => i % 2 === 0);
    return [len, xs.length ? Math.min(...xs) : null, xs.length ? Math.max(...xs) : null];
  });
  ok(spans.every(([len, a, b]) => a === 0 && b === len), "開いた線は、短くても半端な長さでも、始点から終点まで描く", JSON.stringify(spans));
  const solid = sk({ rect: [0, 0, 20, 10] }, { seed: 1, fill: "#0000FF", fillStyle: "solid", stroke: "none", contain: true });
  ok(/<path d="M[^"]*Z" fill="#0000FF"/.test(solid), "contain でも、べた塗り（solid）は面のまま形で切る（中が抜けない）", solid.slice(0, 120));
  const dots = sk(G.geo.circle(50, 50, 20), { seed: 1, preset: "stipple", fill: "#000", stroke: "none" });
  const cs = [...dots.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [+m[1], +m[2]]);
  ok(cs.length > 100 && cs.every(([x, y]) => Math.hypot(x - 50, y - 50) <= 20) && dots.length < 60000, "点描は形の内側に本物の円を置く（Rough.js の楕円より軽い）", `${cs.length} 粒・${dots.length} 文字`);
}

const browser = await openBrowser();
console.log("アートの表現の部品（gen.brush・gen.color・gen.noise・gen.stipple・gen.texture）");
{
  await loadArt();
  const G = makeGen({ format: A4, design: { seed: 1 }, images: {} }, new Map(), { dir: TMP });
  // 筆の線：閉じた輪郭。同じ点なら同じ形。筆圧で形が変わる。太さは size 以下
  const line = [[10, 100], [60, 100], [110, 100]];
  const d1 = G.brush(line, { size: 4 }), d2 = G.brush(line, { size: 4 }), d3 = G.brush(line, { size: 4, pressure: () => 1 });
  const ys = [...d1.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((m) => +m[2]);
  ok(/^M[\d.,-]+ Q/.test(d1) && d1.endsWith("Z") && d1 === d2 && d1 !== d3, "gen.brush は太さの変わる線の輪郭（閉じた path）を返し、同じ点なら同じ形・筆圧で変わる", d1.slice(0, 80));
  ok(Math.max(...ys) - Math.min(...ys) <= 4.2 && Math.max(...ys) - Math.min(...ys) > 3.5, "gen.brush の size は、いちばん太い所の太さ", `${Math.min(...ys)}〜${Math.max(...ys)}`);
  let thrown = ""; try { G.brush([], { size: 2 }); } catch (e) { thrown = e.message; }
  ok(/短すぎ/.test(thrown) && /Z$/.test(G.brush([[5, 5]], { size: 2 })), "gen.brush は1点なら点を描き、点がなければエラー", thrown);
  ok(G.curve([[0, 0, 1], [10, 0, 0]], 1).length >= 11 && G.curve([[0, 0, 1], [10, 0, 0]], 1)[5][2] < 1, "gen.curve は点を足し、筆圧（3つ目の数）も補う");
  // 色：OKLCH の補間は RGB と違い、中間が濁らない（鮮やかさが残る）。端の色はそのまま
  const ok5 = G.color.ramp("#1E2C5A", "#F2A65A", 5), rgb5 = G.color.ramp("#1E2C5A", "#F2A65A", 5, "rgb");
  const sat = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b); };
  ok(ok5[0] === "#1e2c5a" && ok5[4] === "#f2a65a" && sat(ok5[2]) > sat(rgb5[2]) * 1.5, "gen.color.ramp（OKLCH）は中間の色が RGB より鮮やか", `${ok5.join(" ")} ／ RGB ${rgb5.join(" ")}`);
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).reduce((a, b) => a + b);
  ok(lum(G.color.shade("#C8322B", 0.15)) > lum("#C8322B") && lum(G.color.shade("#C8322B", -0.15)) < lum("#C8322B") && /^#[0-9a-f]{6}$/.test(G.color.mix("#C8322B", "#1E2C5A")), "gen.color.shade で明るく・暗くでき、mix で混ぜられる");
  ok((G.color.stops(["#000000", "#FFFFFF"], 0.5).match(/<stop /g) || []).length === 2 && /offset="1" stop-color="#FFFFFF" stop-opacity="0.5"/.test(G.color.stops(["#000000", "#FFFFFF"], 0.5)), "gen.color.stops はグラデーションの stop を並べる");
  ok(/offset="0" stop-color="#000000" stop-opacity="0.2"[\s\S]*offset="1" stop-color="#FFFFFF" stop-opacity="0.8"/.test(G.color.stops(["#000000", "#FFFFFF"], [0.2, 0.8])) && /stop-opacity="1"/.test(G.color.stops(["#000000", "#FFFFFF"], (i) => i)), "gen.color.stops の透明度は、配列（色ごと）と関数でも書ける");
  {
    const err = (f) => { try { f(); return ""; } catch (e) { return e.message; } };
    ok(/同じ数/.test(err(() => G.color.stops(["#000000", "#FFFFFF"], [0.5]))) && /2 番目の透明度/.test(err(() => G.color.stops(["#000000", "#FFFFFF"], (i) => (i ? "x" : 1)))) && /0〜1 の数/.test(err(() => G.color.stops(["#000000"], 2))), "gen.color.stops は数にならない・範囲外の透明度を NaN のまま書かず、エラーで止める");
  }
  // ノイズ：同じ名前なら同じ値、違う名前なら違う値。-1〜1
  const nA = G.noise("流れ"), nB = G.noise("流れ"), nC = G.noise("別の流れ"), vals = Array.from({ length: 50 }, (_, i) => nA.fbm(i * 0.37, i * 0.11));
  ok(nA.at(1.3, 2.7) === nB.at(1.3, 2.7) && nA.at(1.3, 2.7) !== nC.at(1.3, 2.7) && vals.every((v) => v >= -1.01 && v <= 1.01), "gen.noise は要素の名前で決まり、値は -1〜1");
  // 点描：暗い左半分に多く、明るい右半分に少なく。透明な所には置かない。枠に収まる。同じ条件なら同じ
  writeFileSync(join(TMP, "half.png"), makePng(100, 60, (x, y) => (y < 5 || y > 54 ? [0, 0, 0, 0] : x < 50 ? [30, 30, 30, 255] : [235, 235, 235, 255])));
  const box = { x: 20, y: 30, w: 100, h: 60 }, st = G.stipple("half.png", box, { count: 600, iterations: 6, grid: 100 });
  const cs = [...st.matchAll(/cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [+m[1], +m[2]]);
  const left = cs.filter(([x]) => x < 70).length, inBand = cs.every(([x, y]) => x >= 20 && x <= 120 && y >= 34 && y <= 86);
  ok(cs.length === 600 && left > (600 - left) * 3 && inBand && st === G.stipple("half.png", box, { count: 600, iterations: 6, grid: 100 }), "gen.stipple は暗い所ほど点を多く置き、透明な所には置かない（同じ条件なら同じ）", `左 ${left}・右 ${600 - left}・範囲内 ${inBand}`);
  thrown = ""; try { G.stipple("none.png", box); } catch (e) { thrown = e.message; }
  ok(/ありません/.test(thrown), "gen.stipple で写真がないとエラー", thrown);
  // 紙の質感：dpi から画素の大きさが決まり（mm は切り上げ。丸めると 150dpi を下回り「粗め」の注意が出る）、同じ名前なら同じ画像
  const t1 = G.texture("紙", { w: 20, h: 10 }).png, t2 = G.texture("紙", { w: 20, h: 10 }).png;
  ok(t1.w === 119 && t1.h === 60 && t1.data.length === 119 * 60 * 4 && Buffer.compare(t1.data, t2.data) === 0 && t1.data.some((v, i) => i % 4 === 3 && v > 0), "gen.texture は紙面の大きさと dpi から PNG の画素を作り、毎回同じ");

  // generate.mjs：image 要素に返した PNG は assets/gen/ に書かれ、その要素の src になる。custom に PNG を返すとエラー
  const name = "zz_test_artgen", dir = join(ROOT, name), file = join(dir, "design.json");
  rmSync(dir, { recursive: true, force: true }); mkdirSync(join(dir, "source"), { recursive: true });
  const runGen = () => { try { return { code: 0, out: execFileSync(process.execPath, [join(ROOT, "tools", "generate.mjs"), name], { cwd: ROOT, stdio: "pipe" }).toString() }; } catch (e) { return { code: e.status, out: e.stdout.toString() + e.stderr.toString() }; } };
  try {
    writeFileSync(file, JSON.stringify({ format: A4, design: { mode: "free" }, product: {}, store: {}, images: {}, colors: {}, fonts: {}, layers: [{ id: "絵", elements: [
      { id: "紙の質感", type: "image", src: "", box: { x: 0, y: 0, w: 30, h: 20 } }, { id: "枝", type: "custom", svg: "" }] }] }, null, 2));
    writeFileSync(join(dir, "source", "generate.mjs"), `export default ({ gen }) => ({ "紙の質感": { ...gen.texture("紙の質感", { w: 30, h: 20 }), params: { dpi: 150 } }, "枝": gen.el("path", { d: gen.brush([[10, 10], [40, 30]], { size: 2 }), fill: "#222" }) });\n`);
    let x = runGen();
    const dd = JSON.parse(readFileSync(file, "utf8")), img = dd.layers[0].elements[0], key = img.src, rel = dd.images[key];
    ok(x.code === 0 && /^gen_/.test(key) && rel === `assets/gen/${key}.png` && existsSync(join(dir, rel)) && readPng(join(dir, rel)).w === 178 && img.gen?.params?.dpi === 150, "image 要素に返した PNG は assets/gen/ に書かれ、src と images に入る", x.out.trim());
    const branch = dd.layers[0].elements[1];
    ok(!branch.svg && /^assets\/gen\/gen_\w+\.svg$/.test(branch.svgFile) && /<path d="M[^"]+Z" fill="#222"\/>/.test(unwrapSvg(readFileSync(join(dir, branch.svgFile), "utf8"))), "生成スクリプトから gen.brush が使え、中身は assets/gen/ の SVG に書かれる（design.json には参照だけ）", JSON.stringify(branch));
    writeFileSync(join(dir, "source", "generate.mjs"), `export default ({ gen }) => ({ "枝": gen.texture("枝", { w: 10, h: 10 }) });\n`);
    x = runGen();
    ok(x.code !== 0 && /png）を返せるのは image 要素だけ/.test(x.out), "custom 要素に PNG を返すとエラー（何も書き込まない）", x.out.trim());
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log("場（gen.field）・写真（gen.photo）");
{
  await loadArt();
  const G = makeGen({ format: A4, design: { seed: 1 }, images: {} }, new Map(), { dir: TMP }), F = G.field, geo = G.geo;
  const box = { x: 0, y: 0, w: 100, h: 100 };
  // 円の場から取り出した形は、円の面積とほぼ同じ
  const c = F.shape(F.circle([50, 50], 20), { box });
  ok(Math.abs(geo.area(c) / (Math.PI * 400) - 1) < 0.01 && geo.contains(c, [50, 50]) && !geo.contains(c, [75, 50]), "gen.field.shape は場の内側（負の所）を形にする（円の面積との差 1% 未満）", geo.area(c).toFixed(1));
  // なめらかな足し算：離れた2つの円の間が埋まり、面積が増える。角のある足し算（k=0）は2つの円の和
  const a = F.circle([35, 50], 12), b = F.circle([65, 50], 12);
  const hard = F.shape(F.union(0, a, b), { box }), soft = F.shape(F.union(14, a, b), { box });
  ok(Math.abs(geo.area(hard) / (2 * Math.PI * 144) - 1) < 0.01 && geo.area(soft) > geo.area(hard) * 1.05 && geo.contains(soft, [50, 50]) && !geo.contains(hard, [50, 50]), "gen.field.union は k の幅でなめらかに溶け合い（間が埋まる）、k=0 は角のある足し算", `${geo.area(hard).toFixed(0)} → ${geo.area(soft).toFixed(0)}`);
  // 穴：大きい円から小さい円を引くと、中が抜ける
  const ring = F.shape(F.subtract(F.circle([50, 50], 30), F.circle([50, 50], 12)), { box });
  ok(!geo.contains(ring, [50, 50]) && geo.contains(ring, [50, 30]) && Math.abs(geo.area(ring) / (Math.PI * (900 - 144)) - 1) < 0.015, "gen.field.subtract で抜いた穴は形の穴になる");
  // 段ごとの形（等高線）：内側の段ほど小さい。何もない段は null
  const lv = F.levels(F.circle([50, 50], 30), [-20, -10, 0, -40]);
  ok(lv[3] === null && geo.area(lv[0]) < geo.area(lv[1]) && geo.area(lv[1]) < geo.area(lv[2]), "gen.field.levels は値の段ごとの形を返す（内側ほど小さい・ない段は null）");
  // 多角形・楕円・棒：内側が負
  ok(F.poly([[0, 0], [10, 0], [10, 10], [0, 10]])(5, 5) < 0 && F.poly([[0, 0], [10, 0], [10, 10], [0, 10]])(15, 5) > 0 && F.ellipse([0, 0], 10, 5, 90)(0, 8) < 0 && F.capsule([0, 0], [10, 0], 2, 1)(10, 0.5) < 0, "gen.field の部品（多角形・楕円・棒）は内側が負");
  // 縁の陰：光（左上から）の反対側（右下）の縁ほど濃い
  const disc = F.circle([50, 50], 20);
  ok(F.light(disc, 64, 64) > F.light(disc, 36, 36) + 0.3, "gen.field.light は光と反対側の縁ほど濃い", `${F.light(disc, 64, 64).toFixed(2)} ／ ${F.light(disc, 36, 36).toFixed(2)}`);
  // 距離の場：内か外かから作った距離は、円の場とほぼ同じ（格子 1 つ分の差まで）
  const dist = F.distance((x, y) => Math.hypot(x - 50, y - 50) < 20, { box, step: 0.5 });
  ok([[50, 50, -20], [50, 75, 5], [80, 50, 10], [150, 50, 80]].every(([x, y, e]) => Math.abs(dist(x, y) - e) < 0.6), "gen.field.distance は内か外かから縁までの距離の場を作る（範囲の外も続く）", [[50, 50], [50, 75], [80, 50], [150, 50]].map(([x, y]) => dist(x, y).toFixed(2)).join(" "));
  let thrown = ""; try { F.shape("x"); } catch (e) { thrown = e.message; }
  ok(/場（/.test(thrown) && F.shape(F.circle([50, 50], 5), { box: { x: 80, y: 80, w: 10, h: 10 } }) === null, "gen.field.shape は場でなければエラー、範囲に何もなければ null", thrown);

  // 写真：透明な縁・左が赤・右が青・赤の中に小さな青い点（ロゴのような島）。上半分は明るく、下半分は暗い
  writeFileSync(join(TMP, "parts.png"), makePng(120, 80, (x, y) => (x < 10 || x > 109 ? [0, 0, 0, 0] : x >= 30 && x < 33 && y >= 40 && y < 43 ? [40, 60, 220, 255] : x < 60 ? (y < 40 ? [230, 60, 50, 255] : [140, 30, 25, 255]) : y < 40 ? [80, 110, 240, 255] : [30, 40, 140, 255])));
  const ph = G.photo("parts.png", { x: 0, y: 0, w: 200, h: 200 });
  ok(Math.abs(ph.box.w - 200) < 0.01 && Math.abs(ph.box.h - 160) < 0.01 && Math.abs(ph.box.y - 20) < 0.01, "gen.photo は透明な余白を切り詰めて、box の中央に縦横比を保って置く", JSON.stringify(ph.box));
  const cols = ph.colors(4).map((c) => c.color);
  const reddish = (h) => parseInt(h.slice(1, 3), 16) > parseInt(h.slice(5, 7), 16);
  ok(cols.some(reddish) && cols.some((h) => !reddish(h)), "gen.photo.colors は写真のおもな色を返す", cols.join(" "));
  ok(ph.colorAt(40, 40)?.startsWith("#") && reddish(ph.colorAt(40, 40)) && !reddish(ph.colorAt(160, 40)), "gen.photo.colorAt はその位置の色を返す", `${ph.colorAt(40, 40)} ${ph.colorAt(160, 40)}`);
  const R = ph.regions({ 赤: ["#e63c32", "#8c1e19"], 青: ["#506ef0", "#1e288c"] }, { soften: 2, islands: 40 });
  const overlap = geo.intersect(R.赤, R.青);
  ok(geo.contains(R.赤, [50, 60]) && !geo.contains(R.赤, [150, 60]) && geo.contains(R.青, [150, 140]) && (geo.isEmpty(overlap) || geo.area(overlap) < 2), "gen.photo.regions は色の見本に近い部位の形を作り、部位どうしは重ならない");
  ok(geo.contains(R.赤, [43, 103]) && Math.abs(geo.area(R.赤) - 100 * 160) < 400, "gen.photo.regions の islands は小さな島（ロゴなど）を周りの部位に混ぜる", geo.area(R.赤).toFixed(0));
  const R2 = ph.regions({ 赤: ["#e63c32", "#8c1e19"], 青: ["#506ef0", "#1e288c"] }, { soften: 2, islands: 40, detail: [{ x: 28, y: 88, w: 30, h: 30, soften: 0.5 }] });
  ok(!geo.contains(R2.赤, [43, 103]), "gen.photo.regions の detail の範囲の中の島（目・口など）は残す");
  ok(ph.tone(50, 140) > ph.tone(50, 40) && ph.tone(50, 140, { steps: 2 }) % 0.5 === 0 && ph.lum(5, 5) === 1, "gen.photo.tone は暗い所ほど濃く、steps で段に分ける（写真の外は明るさ 1）");
  thrown = ""; try { G.photo("none.png", box); } catch (e) { thrown = e.message; }
  ok(/ありません/.test(thrown), "gen.photo で写真がないとエラー", thrown);
}

console.log("刷りの部品（gen.screen）");
{
  const G = makeGen({ format: { kind: "sns", unit: "px", widthPx: 400, heightPx: 400 }, design: { seed: 1 }, images: {} }), S = G.screen, geo = G.geo;
  const sq = geo.rect(100, 100, 200, 200);
  // 網点：濃い所ほど大きい点。形の外の点は置かない。形で切り抜く。同じ条件なら同じ（clipPath の id も）
  const dots = S.dots(sq, { pitch: 10, angle: 0, tone: (x) => (x - 100) / 200, color: "#123456" });
  const cs = [...dots.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
  const rl = cs.filter(([x]) => x < 150).map((c) => c[2]), rr = cs.filter(([x]) => x > 250).map((c) => c[2]), avg = (a) => a.reduce((p, q) => p + q, 0) / a.length;
  ok(cs.length > 300 && avg(rr) > avg(rl) * 2 && cs.every(([x, y, r]) => x > 100 - r && x < 300 + r && y > 100 - r && y < 300 + r), "gen.screen.dots は濃い所ほど大きな点を形の中に並べる", `${cs.length} 個・左 ${avg(rl).toFixed(2)}・右 ${avg(rr).toFixed(2)}`);
  ok(/<clipPath id="scr_\w+">/.test(dots) && /clip-path="url\(#scr_\w+\)" fill="#123456"/.test(dots) && !/<pattern/.test(dots) && dots === S.dots(sq, { pitch: 10, angle: 0, tone: (x) => (x - 100) / 200, color: "#123456" }), "gen.screen.dots は形で切り抜き（pattern を使わない）、同じ条件なら同じ");
  ok(S.dots(sq, { tone: 0 }) === "" && S.dots(null) === "" && checkSvg(dots).length === 0, "gen.screen.dots は濃さ 0 や形がないと空、作った中身は custom に書ける");
  // 線の網：濃さで太さが変わる
  const lines = S.lines(sq, { gap: 10, angle: 0, tone: (x) => (x - 100) / 200 });
  const ys = (x) => [...lines.matchAll(/M([\d.,\sL]+?) Z/g)].map((m) => m[1].split(" L").map((p) => p.split(",").map(Number))).map((pts) => { const near = pts.filter(([px]) => Math.abs(px - x) < 3).map(([, y]) => y); return near.length >= 2 ? Math.max(...near) - Math.min(...near) : 0; }).filter((w) => w > 0);
  ok(avg(ys(280)) > avg(ys(140)) * 2 && avg(ys(280)) <= 10.01, "gen.screen.lines は濃い所ほど太い線（太さは間隔×濃さ）", `${avg(ys(140)).toFixed(2)} → ${avg(ys(280)).toFixed(2)}`);
  // 版：乗算とずれ
  ok(S.plate("<g/>", { dx: 3, dy: -2 }) === '<g style="mix-blend-mode:multiply" transform="translate(3,-2)"><g/></g>' && S.plate("<g/>", { blend: "normal" }) === "<g><g/></g>", "gen.screen.plate は乗算とずれの包みを作る");
  let thrown = ""; try { S.plate("<g/>", { blend: "screen" }); } catch (e) { thrown = e.message; }
  let thrown2 = ""; try { S.dots(geo.rect(0, 0, 400, 400), { pitch: 0.5 }); } catch (e) { thrown2 = e.message; }
  ok(/multiply か normal/.test(thrown) && /多すぎ/.test(thrown2), "gen.screen は使えない重ね方・多すぎる点をエラーにする", `${thrown} ／ ${thrown2}`);
  // 粒：候補の位置は濃さと関係なく決まる。濃くすると前の粒はすべて残り、足されるだけ。形からはみ出さない。上限を超えるとエラー
  const circ = geo.circle(200, 200, 90), grains = (g) => [...g.matchAll(/M([\d.]+),([\d.]+)a([\d.]+)/g)].map((m) => [+m[1] + +m[3], +m[2], +m[3]]);
  const g1 = S.grain(circ, { tone: (x) => (x - 110) / 180 * 0.6, color: "#2f5fa8", seedId: "粒" }), g2 = S.grain(circ, { tone: (x) => (x - 110) / 180, color: "#2f5fa8", seedId: "粒" });
  const p1 = grains(g1), p2 = grains(g2), key = ([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`, s2 = new Set(p2.map(key));
  ok(p1.length > 200 && p2.length > p1.length * 1.3 && p1.every((q) => s2.has(key(q))), "gen.screen.grain は濃くしても前の粒をすべて残し、粒を足すだけ（候補の位置が固定）", `${p1.length} → ${p2.length} 個`);
  const right = p2.filter(([x]) => x > 240).length, left = p2.filter(([x]) => x < 160).length;
  ok(right > left * 3 && p2.every(([x, y, r]) => Math.hypot(x - 200, y - 200) + r <= 90.2), "gen.screen.grain は濃い所ほど多く置き、粒は形からはみ出さない", `左 ${left}・右 ${right}`);
  ok(/^<path d="M[^"]+" fill="#2f5fa8"\/>$/.test(g2) && !/<pattern|<mask|<clipPath/.test(g2) && checkSvg(g2).length === 0 && g2 === S.grain(circ, { tone: (x) => (x - 110) / 180, color: "#2f5fa8", seedId: "粒" }), "gen.screen.grain は粒を1本の path にまとめ（pattern・mask・切り抜きなし）、同じ条件なら同じ");
  ok(S.grain(circ, { tone: 0 }) === "" && S.grain(null) === "" && S.grain(circ, { tone: 1, seedId: "別" }) !== S.grain(circ, { tone: 1, seedId: "粒" }), "gen.screen.grain は濃さ 0 や形がないと空、種の名前が違えば並びが違う");
  let thrown3 = ""; try { S.grain(circ, { tone: 1, maxDots: 100 }); } catch (e) { thrown3 = e.message; }
  ok(/上限 100 を超えています/.test(thrown3), "gen.screen.grain は置く粒が上限（maxDots）を超えるとエラー", thrown3);
}

console.log("下絵から人物（gen.figure）・作風の部品（gen.recipe）");
{
  await loadArt();
  const PX = { unit: "px", widthPx: 400, heightPx: 400 };
  const G = makeGen({ format: PX, design: { seed: 1 }, images: {} }, new Map(), { dir: TMP }), geo = G.geo;
  // 塗り分け図（200×200 画素・白い背景）：両腕を横に広げ、脚をそろえて立つ人。部位は色の割り当て表の色。紙面には 2 倍で置く
  const C = Object.fromEntries(Object.entries({ 頭: "#FFE100", 胴: "#2E7D32", 上腕A: "#E53935", 前腕A: "#FF9800", 手A: "#1A237E", 上腕B: "#1E40FF", 前腕B: "#00C8FF", 手B: "#D500F9", 太ももA: "#8E24AA", すねA: "#FF66CC", 足A: "#9E9E9E", 太ももB: "#6D4C41", すねB: "#A0E000", 足B: "#AD1457", 髪: "#3E2723" }).map(([k, h]) => [k, [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))]));
  const RECTS = [["髪", 88, 2, 112, 12], ["頭", 90, 12, 110, 40], ["胴", 80, 40, 120, 100], ["上腕A", 55, 45, 80, 62], ["前腕A", 34, 45, 55, 62], ["手A", 20, 45, 34, 62], ["上腕B", 120, 45, 145, 62], ["前腕B", 145, 45, 166, 62], ["手B", 166, 45, 180, 62],
    ["太ももA", 82, 100, 99, 140], ["すねA", 82, 140, 99, 175], ["足A", 74, 175, 99, 188], ["太ももB", 101, 100, 118, 140], ["すねB", 101, 140, 118, 175], ["足B", 101, 175, 126, 188]];
  ok(G.el("rect", { x: 1.234, opacity: 0.06, "stop-opacity": 0.855, offset: 0.55 }) === '<rect x="1.2" opacity="0.06" stop-opacity="0.855" offset="0.55"/>', "gen.el は px の紙面でも割合（opacity・offset など）を小数3桁で残す（長さは1桁）", G.el("rect", { x: 1.234, opacity: 0.06, "stop-opacity": 0.855, offset: 0.55 }));
  const draft = (skip = "") => makePng(200, 200, (x, y) => { const r = RECTS.find(([k, x0, y0, x1, y1]) => k !== skip && x >= x0 && x < x1 && y >= y0 && y < y1); return r ? [...C[r[0]], 255] : [255, 255, 255, 255]; });
  writeFileSync(join(TMP, "figure.png"), draft()); writeFileSync(join(TMP, "figure_no_torso.png"), draft("胴"));
  const fig = G.figure("figure.png", { x: 0, y: 0, w: 400, h: 400 }, { jointR: 32, depth: 12 });
  const near = (p, q, tol) => p && Math.hypot(p[0] - q[0], p[1] - q[1]) < tol;
  ok(Object.keys(fig.parts).length === 15 && Object.keys(fig.joints).length === 14, "gen.figure は塗り分け図から15部位と14か所の関節を取り出す", `${Object.keys(fig.parts).length} 部位・${Object.keys(fig.joints).length} 関節`);
  ok(near(fig.joints.肘A.at, [110, 107], 8) && near(fig.joints.膝B.at, [219, 280], 8) && near(fig.joints.首.at, [200, 80], 8), "gen.figure の関節は隣り合う部位の境目の中心", ["肘A", "膝B", "首"].map((k) => fig.joints[k].at.map((v) => v.toFixed(0)).join(",")).join(" ／ "));
  ok(fig.tips.指先A[0] < 48 && fig.tips.指先B[0] > 352 && fig.tips.頭頂[1] < 30, "gen.figure の末端は部位の中で関節からいちばん遠い点", JSON.stringify(fig.tips.指先A));
  const gr = fig.groups({ 脚: ["太ももA", "すねA", "太ももB", "すねB"], 肌: ["頭", "手A", "手B"] }), legSum = ["太ももA", "すねA", "太ももB", "すねB"].reduce((s, k) => s + geo.area(fig.parts[k]), 0);
  ok(Math.abs(geo.area(gr.脚) / legSum - 1) < 0.02 && geo.contains(gr.脚, [180, 240]) && !geo.contains(gr.脚, [200, 140]) && geo.contains(gr.肌, [54, 107]), "gen.figure.groups はまとまりを下絵から1つの形として取る（部位の面積の和とほぼ同じ）", `${geo.area(gr.脚).toFixed(0)} ／ ${legSum.toFixed(0)}`);
  ok(Math.abs(geo.area(fig.silhouette) / Object.values(fig.parts).reduce((s, x) => s + geo.area(x), 0) - 1) < 0.02, "gen.figure.silhouette は人物全体の形");
  const u = geo.unite(fig.parts.太ももB, fig.parts.すねB);
  ok(Math.abs(geo.area(u) / (geo.area(fig.parts.太ももB) + geo.area(fig.parts.すねB)) - 1) < 0.01, "gen.geo.unite は境目で接する部位どうしでも足し算になる", geo.area(u).toFixed(0));
  // 陰：前腕A の下の縁（光の反対側）は濃い。右端の肘の境目も光の反対側だが、関節は縁として扱わないので薄い（部位の輪郭の境目の髪の毛ほどの隙間も縁にしない）
  const t = fig.tone("前腕A"), seam = [98, 102, 107, 112, 116].map((y) => t(108, y));
  ok(t(90, 121) > 0.5 && Math.max(...seam) < 0.15, "gen.figure.tone は光と反対側の縁ほど濃く、関節の境目には陰を付けない", `縁 ${t(90, 121).toFixed(2)} ／ 肘 ${seam.map((v) => v.toFixed(2)).join(" ")}`);
  let thrown = ""; try { G.figure("figure_no_torso.png", { x: 0, y: 0, w: 400, h: 400 }); } catch (e) { thrown = e.message; }
  ok(/取れない部位があります：胴/.test(thrown), "gen.figure は下絵から取れない部位があるとエラー（髪・道具はなくてよい）", thrown);
  {
    // 崩れた下絵を見つける（背景が白でない・輪郭線・離れた塊・A と B の入れ替わり）。崩れていない下絵では何も言わない
    const notes = [], G2 = makeGen({ format: PX, design: { seed: 1 }, images: {} }, new Map(), { dir: TMP, notes });
    const at = (x, y) => RECTS.find(([, x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
    const variant = (file, f) => { writeFileSync(join(TMP, file), makePng(200, 200, (x, y) => f(x, y, at(x, y)))); };
    const color = (r) => (r ? [...C[r[0]], 255] : null);
    variant("fig_gray.png", (x, y, r) => color(r) || [200, 200, 200, 255]);
    variant("fig_outline.png", (x, y, r) => color(r) || ([-3, 0, 3].some((i) => [-3, 0, 3].some((j) => at(x + i, y + j))) ? [20, 20, 20, 255] : [255, 255, 255, 255]));
    variant("fig_shadow.png", (x, y, r) => color(r) || (y >= 188 && y < 196 && x >= 100 && x < 150 ? [...C.足A, 255] : [255, 255, 255, 255]));
    const swap = { 前腕A: "前腕B", 前腕B: "前腕A" };
    variant("fig_swap.png", (x, y, r) => (r ? [...C[swap[r[0]] || r[0]], 255] : [255, 255, 255, 255]));
    const tryFig = (file) => { notes.length = 0; try { G2.figure(file, { x: 0, y: 0, w: 400, h: 400 }); return ""; } catch (e) { return e.message; } };
    ok(tryFig("figure.png") === "" && notes.length === 0, "崩れていない下絵では、gen.figure は注意を出さない", notes.join(" / "));
    ok(/背景が白ではありません/.test(tryFig("fig_gray.png")), "下絵の背景が白でないと gen.figure がエラー");
    ok(/髪・道具の暗い色で囲まれています/.test(tryFig("fig_outline.png")), "下絵に輪郭線があると gen.figure がエラー");
    ok(tryFig("fig_shadow.png") === "" && notes.some((n) => /「足A」に、つながる部位（すねA）から離れた塊/.test(n)), "部位に関節でつながらない塊（床の影など）があると注意", notes.join(" / "));
    ok(tryFig("fig_swap.png") === "" && notes.some((n) => /関節 肘A（上腕A・前腕A）.*が取れません/.test(n)), "A と B の色が入れ替わって関節が取れないと注意", notes.join(" / "));
  }
  {
    // 人物以外（gen.motif）：部分の色の表で取り出し、作風の部品にそのまま渡せる（部分ごとのまとまり・種類は前から 胴・脚・肌…）
    const notes = [], G3 = makeGen({ format: PX, design: { seed: 1 }, images: {} }, new Map(), { dir: TMP, notes });
    const [c1, c2, c3] = MOTIF_COLORS.slice(0, 3).map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)));
    // スプレーボトルのような形：本体（赤）・ノズル（青）・ラベル（緑。本体の中）
    writeFileSync(join(TMP, "motif.png"), makePng(200, 200, (x, y) => (x >= 80 && x < 120 && y >= 30 && y < 60 ? [...c2, 255] : x >= 85 && x < 115 && y >= 100 && y < 150 ? [...c3, 255] : x >= 70 && x < 130 && y >= 60 && y < 180 ? [...c1, 255] : [255, 255, 255, 255])));
    const m = G3.motif("motif.png", { x: 0, y: 0, w: 400, h: 400 }, { parts: ["本体", "ノズル", "ラベル"] });
    ok(Object.keys(m.parts).join() === "本体,ノズル,ラベル" && JSON.stringify(m.limbKinds) === JSON.stringify({ 本体: "胴", ノズル: "脚", ラベル: "肌" }) && !Object.keys(m.joints).length && notes.length === 0, "gen.motif は部分の名前の並びを色の表の順に読み、部分ごとのまとまりと種類（前から 胴・脚・肌）を返す", JSON.stringify(m.limbKinds));
    const r = G3.recipe.pop(m, { area: { x: 0, y: 0, w: 400, h: 400 } });
    ok(Object.keys(r.groups).join() === "本体,ノズル,ラベル" && r.人物.length > 0 && typeof G3.recipe.woodcut(m.again({}), { area: { x: 0, y: 0, w: 400, h: 400 }, rays: false }).人物 === "string", "gen.motif で取り出した形は、作風の部品（pop・woodcut）にそのまま渡せる");
    const k2 = G3.motif("motif.png", { x: 0, y: 0, w: 400, h: 400 }, { parts: ["本体", "ノズル", "ラベル"], kinds: { 本体: "髪" } });
    ok(k2.limbKinds.本体 === "髪" && k2.limbKinds.ノズル === "脚", "gen.motif の kinds で部分の種類を変えられる（書かない部分は前からの順）");
    const err = (f) => { try { f(); return ""; } catch (e) { return e.message; } };
    ok(/kinds の種類は/.test(err(() => G3.motif("motif.png", { x: 0, y: 0, w: 400, h: 400 }, { parts: ["本体"], kinds: { 本体: "布" } }))) && /parts に部分の名前/.test(err(() => G3.motif("motif.png", { x: 0, y: 0, w: 400, h: 400 }))) && /取れない部位があります：中身/.test(err(() => G3.motif("motif.png", { x: 0, y: 0, w: 400, h: 400 }, { parts: ["本体", "ノズル", "ラベル", "中身"] }))), "gen.motif は種類の誤り・部分なし・取れない部分をエラーにする（optional に書いた部分はなくてよい）");
    ok(err(() => G3.motif("motif.png", { x: 0, y: 0, w: 400, h: 400 }, { parts: ["本体", "ノズル", "ラベル", "中身"], optional: ["中身"] })) === "", "gen.motif の optional に書いた部分は、下絵になくてよい");
  }
  {
    // 紙面の一部（area）に描くと、地・前を area で切り抜く（はみ出さない）。紙面全体なら切り抜かない（今までの出力のまま）
    const half = G.recipe.woodcut(fig, { area: { x: 0, y: 0, w: 200, h: 400 } }), full = G.recipe.woodcut(fig, { area: { x: 0, y: 0, w: 400, h: 400 } });
    ok(/clip-path="url\(#area_0_0_200_400\)"/.test(half.地) && !/area_/.test(full.地) && !/area_/.test(half.人物), "作風の部品は紙面の一部に描くと地を area で切り抜き、紙面全体なら切り抜かない");
    const cy = G.recipe.cyberpunk(fig, { area: { x: 0, y: 0, w: 200, h: 400 } });
    ok(/area_0_0_200_400/.test(cy.人物), "地を人物側に入れる部品（サイバーパンク）は、人物も area で切り抜く");
    // 木版画の放射線は図形の計算なしで描く（速い）
    const t0 = Date.now(); G.recipe.woodcut(fig, {}); const sec = (Date.now() - t0) / 1000;
    ok(sec < 5, "木版画は数秒以内に描ける（放射線を図形の計算なしで描く）", `${sec.toFixed(1)} 秒`);
    // gen.slice は切る絵を1回だけ定義して、窓から use で呼ぶ
    const sl = G.slice('<rect x="0" y="0" width="400" height="400" fill="#123456"/>', [{ clip: geo.rect(0, 0, 400, 50), dx: 10 }, { clip: geo.rect(0, 100, 400, 50), dx: -10 }]);
    ok((sl.match(/fill="#123456"/g) || []).length === 1 && (sl.match(/<use /g) || []).length === 3, "gen.slice は切る絵を1回だけ定義し、残りの所と窓から use で呼ぶ", `${(sl.match(/fill="#123456"/g) || []).length} 回・use ${(sl.match(/<use /g) || []).length}`);
  }
  // 作風：リゾグラフ。版ごとの中身を返す
  const riso = G.recipe.riso(fig, { inks: { 黄: "#FFE433", 赤: "#EE3B2E" }, paint: {
    脚: { parts: ["太ももA", "すねA", "太ももB", "すねB"], layers: [{ ink: "黄", kind: "fill" }, { ink: "赤", kind: "grain", density: 1.3 }] },
    肌: { parts: ["頭", "上腕A", "前腕A", "手A", "上腕B", "前腕B", "手B"], layers: [{ ink: "赤", kind: "dots", tone: 0.2, pitch: 6 }] } } });
  ok(/^<path d="[^"]+" fill="#FFE433"\/>$/.test(riso.inks.黄) && /fill="#EE3B2E"/.test(riso.inks.赤) && checkSvg(riso.inks.赤).length === 0 && geo.area(riso.groups.脚) > 0, "gen.recipe.riso はまとまりを版ごとのベタ・粒・網点にする");
  let thrown2 = ""; try { G.recipe.riso(fig, { inks: { 黄: "#FFE433" }, paint: { 脚: { parts: ["太ももA"], layers: [{ ink: "青", kind: "fill" }] } } }); } catch (e) { thrown2 = e.message; }
  ok(/版「青」が inks にありません/.test(thrown2), "gen.recipe.riso は inks にない版をエラーにする", thrown2);
  // 作風の部品（リゾグラフ以外）：どれも { 地, 人物 } を返し、使えるタグだけで書かれる。地は area を埋める
  const area = { x: 0, y: 0, w: 400, h: 400 }, names = ["ligne", "woodcut", "pop", "duotone", "memphis", "halftone", "psychedelic", "nouveau", "synthwave", "cyberpunk", "pixel", "glass", "artdeco", "streamline", "memphisDesign", "constructivism", "afrofuturism", "collage", "punk", "grunge", "wabisabi", "chicano", "glitch", "clay", "chrome", "baroque", "expressionism", "ethereal", "isometric"];
  const outs = Object.fromEntries(names.map((n) => [n, G.recipe[n](fig, { area })]));
  const bad = names.filter((n) => { const r = outs[n]; return !(typeof r.地 === "string" && r.地.length > 0 && typeof r.人物 === "string" && r.人物.length > 0 && checkSvg(r.地 + r.人物 + (r.前 ?? "")).length === 0 && r.groups.胴); });
  ok(!bad.length, "gen.recipe の29作風（リーニュ・クレール・木版画・ポップアート・デュオトーン・コーポレート・メンフィス・ハーフトーン・サイケデリック・アール・ヌーヴォー・シンセウェイヴ・サイバーパンク・ピクセルアート・ステンドグラス・アール・デコ・ストリームライン・モダン・メンフィスデザイン・ロシア構成主義・アフロフューチャリズム・コラージュ・パンクデザイン・グランジデザイン・わびさび・チカーノ・アート・グリッチアート・クレイモーフィズム・Y2K のクローム・バロック・表現主義・エセリアルアステティクス・アイソメトリック）は地と人物を返す", bad.join("・"));
  ok(outs.ligne.人物.includes('fill="#D9362B"') && outs.ligne.人物.includes('stroke="#1D1D1B"') && G.recipe.ligne(fig, { area, colors: { 胴: "#00AA00" }, width: 0 }).人物.includes('fill="#00AA00"') && !G.recipe.ligne(fig, { area, width: 0 }).人物.includes("stroke="), "作風の部品は種類ごとの色・輪郭の太さを変えられる（0 で輪郭なし）");
  ok(G.recipe.ligne(fig, { area, kinds: { 腕A: "胴" } }).人物.split('fill="#D9362B"').length === 3, "kinds で手足のまとまりの種類（塗る色）を変えられる");
  // まとめ具合 soften は、下絵の画素に直すと小さな人物では効きにくい（この試験の下絵は 1 画素が紙面の 2）。大きめにして確かめる
  const m1 = G.recipe.memphis(fig, { area, soften: 20 }).groups.胴, m0 = fig.groups({ 胴: ["胴"] }).胴;
  ok(Math.abs(geo.area(m1) / geo.area(m0) - 1) > 0.005, "gen.recipe.memphis は形をまとめて（gen.figure の again で取り直して）描く", `${geo.area(m0).toFixed(0)} → ${geo.area(m1).toFixed(0)}`);
  ok((outs.psychedelic.地.match(/<path /g) || []).length >= 5, "gen.recipe.psychedelic は人物から広がる縞を地にする", `${(outs.psychedelic.地.match(/<path /g) || []).length} 本`);
  let thrown3 = ""; try { G.recipe.psychedelic(fig, { area, stripes: ["#000000"] }); } catch (e) { thrown3 = e.message; }
  let thrown4 = ""; try { G.recipe.ligne({}, { area }); } catch (e) { thrown4 = e.message; }
  ok(/2色以上/.test(thrown3) && /gen.figure（人物）か gen.motif（人物以外）で取り出した形/.test(thrown4), "作風の部品は条件の誤り・下絵から取り出した形でないものをエラーにする", `${thrown3} ／ ${thrown4}`);
  const withRecipe = JSON.parse(readFileSync(join(ROOT, "styles", "art_styles.json"), "utf8")).artStyles.filter((x) => x.recipe);
  ok(withRecipe.length >= 8 && withRecipe.every((x) => typeof G.recipe[x.recipe] === "function"), "art_styles.json の recipe は、どれも gen.recipe にある作風の部品", withRecipe.map((x) => `${x.id}→${x.recipe}`).join(" "));
  {
    // 作風の部品の条件（引数の名前）が、docs/art_create.md の表の行にすべて書いてある（area・kinds は全部品に共通なので除く）
    const doc = readFileSync(join(ROOT, "docs", "art_create.md"), "utf8").split("\n"), missing = [];
    for (const f of readdirSync(join(ROOT, "tools", "recipes")).filter((x) => x.endsWith(".mjs") && x !== "common.mjs")) {
      const m = readFileSync(join(ROOT, "tools", "recipes", f), "utf8").match(/return \(fig,\s*\{([\s\S]*?)\}\s*=\s*\{\}\)\s*=>/);
      if (!m) { missing.push(`${f}：引数の形が読めない`); continue; }
      let depth = 0, cur = ""; const keys = [];
      for (const ch of m[1]) { if ("{[(".includes(ch)) depth++; if ("}])".includes(ch)) depth--; if (ch === "," && depth === 0) { keys.push(cur); cur = ""; } else cur += ch; }
      keys.push(cur);
      const id = f.replace(".mjs", "").replace(/_(\w)/g, (_, c) => c.toUpperCase()), row = doc.find((l) => l.startsWith("| `" + id + "`"));
      if (!row) { missing.push(`${id}：表に行がない`); continue; }
      for (const k of keys.map((x) => x.trim().split(/[\s=:]/)[0]).filter((k) => k && !["area", "kinds"].includes(k))) if (!row.includes("`" + k + "`")) missing.push(`${id}.${k}`);
    }
    ok(!missing.length, "作風の部品の条件は、どれも docs/art_create.md の表に書いてある", missing.join("・"));
  }
  // 作風の条件の組（styles/recipe_presets.json）
  const presets = G.recipe.preset.list(), styleIds = new Map(withRecipe.filter((x) => x.preset).map((x) => [x.preset, x]));
  ok(presets.length === 15 && presets.every((p) => styleIds.get(p.id)?.recipe === p.recipe) && styleIds.size === presets.length, "条件の組は15あり、どれも作風の一覧（art_styles.json）の preset・recipe と一致する", presets.map((p) => p.id).join("・"));
  // サイケデリックの条件：ramp（色の間をなめらかにつなぐ）・inside（人物の中を線の網に）
  const rp = G.recipe.psychedelic(fig, { area, stripes: ["#FF0000", "#0000FF"], ramp: 4 }).地;
  ok(rp.includes('fill="#BF0040"') && rp.includes('fill="#4000BF"'), "psychedelic の ramp は隣どうしの色の間を段で補う（赤→青の途中の色が入る）");
  const ins = G.recipe.psychedelic(fig, { area, inside: { base: "#EEEEEE", color: "#222222", gap: 6, angle: 30 }, line: "#222222", width: 2 }).人物;
  ok(ins.includes('fill="#EEEEEE"') && ins.includes("clip-path") && (ins.match(/stroke="#222222"/g) || []).length === 1 && !ins.includes('fill="#FF2E88"'), "psychedelic の inside は人物の中を地の色＋線の網にし、輪郭は人物全体の外側だけ");
  // 区分2 のまとまりB〜D（style_cmp_4_nouveau・5_neon・6_cells）
  const nv = outs.nouveau, sq = G.recipe.nouveau(fig, { area, frame: "square", stems: "straight", hairLines: false, swell: 0 });
  ok(nv.前.includes('stroke="#3B2A1E"') && nv.人物.includes('fill="#3B2A1E"') && sq.前.includes("<rect") && !sq.人物.includes('fill="#3B2A1E"') && outs.ligne.前 === "", "nouveau は額縁を 前 に返し、影の側の太り（輪郭の色の塗り）は swell 0 で消える。前 のない部品は空の文字");
  let thrown7 = ""; try { G.recipe.nouveau(fig, { area, frame: "round" }); } catch (e) { thrown7 = e.message; }
  ok(/frame は "arch"・"square"・false のどれか/.test(thrown7), "nouveau の frame が選べない値ならエラー", thrown7);
  const sw = G.recipe.synthwave(fig, { area, floor: { checker: ["#111111", "#EEEEEE"] } }), sd = G.recipe.synthwave(fig, { area, figure: { kind: "dots", dark: "#00AAFF" } });
  ok(sw.地.includes('fill="#EEEEEE"') && sw.地.includes("<polygon") && outs.synthwave.人物.includes('stroke-opacity="0.1"') && sd.人物.includes('fill="#00AAFF"') && sd.人物.includes("mix-blend-mode"), "synthwave は市松の床・ネオンの輪郭（薄い線の重ね）・網点の人物（figure.kind dots）を描き分ける");
  const cy = outs.cyberpunk, cy0 = G.recipe.cyberpunk(fig, { area, glitch: false, scan: false, split: false });
  ok((cy.人物.match(/<clipPath /g) || []).length > 8 && cy.人物.includes('fill="#29F4FF"') && /<g fill="#000000" opacity="[\d.]+"><rect /.test(cy.前) && cy.前.includes('fill="#00F0FF"') && !cy0.人物.includes("clipPath") && cy0.前 === "" && cy.人物 === G.recipe.cyberpunk(fig, { area }).人物, "cyberpunk は地と人物をグリッチの切り方（帯・欠け）で切り（人物に街の窓も入る）、細い横線と走査線を 前 に足す。false で外せる。同じ条件なら同じ中身");
  let thrownCy = ""; try { G.recipe.cyberpunk(fig, { area, glitch: [[150, 18, 22]] }); } catch (e) { thrownCy = e.message; }
  ok(/glitch は \{ count/.test(thrownCy), "cyberpunk の glitch の古い書き方（[[上端, 高さ, 横のずれ], …]）はエラーで新しい書き方を示す", thrownCy);
  // グリッチアート（style_cmp_9_slice の 1）と、切ってずらす描き方の部品 gen.slice
  const gx = outs.glitch, gx0 = G.recipe.glitch(fig, { area, count: 0, blocks: 0, plates: false, mosaic: false, lines: false });
  ok((gx.人物.match(/<clipPath /g) || []).length > 10 && gx.人物.includes('fill="#FF1F4B"') && gx.人物.includes('fill="#00E5FF"') && /<rect [^>]*fill="#FFFFFF" opacity="[\d.]+"/.test(gx.前) && gx.人物 === G.recipe.glitch(fig, { area }).人物,
    "glitch は帯・欠けで切り、色の版（2色）と細い横線（前）を足す。同じ条件なら同じ中身", `${(gx.人物.match(/<clipPath /g) || []).length} 窓`);
  ok((gx0.人物.match(/<clipPath /g) || []).length === 1 && !gx0.人物.includes('fill="#FF1F4B"') && gx0.前 === "" && gx.人物 !== G.recipe.glitch(fig, { area, seedId: "別" }).人物, "glitch は count・blocks 0・plates・mosaic・lines false で切らずに描け、seedId で切り方が変わる");
  let thrownGx = ""; try { G.recipe.glitch(fig, { area, count: -1 }); } catch (e) { thrownGx = e.message; }
  ok(/count は 0〜60 の整数/.test(thrownGx), "glitch の count が範囲外ならエラー", thrownGx);
  const sl0 = G.slice('<rect x="0" y="0" width="100" height="100" fill="#123456"/>', [{ clip: geo.rect(0, 40, 100, 10), dx: 12 }, { clip: geo.rect(10, 70, 20, 20), dx: 3, dy: 4, deg: 10, c: [20, 80], move: "面" }], { area });
  ok((sl0.match(/<clipPath /g) || []).length === 3 && /clip-path="url\(#[^)]+_0\)"><g transform="translate\(12,0\)">/.test(sl0) && /<g transform="translate\(3,4\) rotate\(10,20,80\)"><g clip-path/.test(sl0) && checkSvg(sl0).length === 0 && sl0 === G.slice('<rect x="0" y="0" width="100" height="100" fill="#123456"/>', [{ clip: geo.rect(0, 40, 100, 10), dx: 12 }, { clip: geo.rect(10, 70, 20, 20), dx: 3, dy: 4, deg: 10, c: [20, 80], move: "面" }], { area }),
    "gen.slice は窓の外を元の位置に、窓の中をずらす（move 面 なら窓ごと動かす）。同じ条件なら同じ id");
  let thrownSl = "", thrownSl2 = ""; try { G.slice("<g/>", [{ dx: 1 }]); } catch (e) { thrownSl = e.message; } try { G.slice("<g/>", [{ clip: geo.rect(0, 0, 1, 1), deg: 5 }]); } catch (e) { thrownSl2 = e.message; }
  ok(/clip（切り抜く形）がありません/.test(thrownSl) && /c（回す中心/.test(thrownSl2), "gen.slice は窓の形がない・回す中心がないとエラー", `${thrownSl} ／ ${thrownSl2}`);
  // 立体の陰（style_cmp_10_volume）：描き方の部品 gen.volume と、クレイモーフィズム・クローム・バロック
  const Vc = G.volume(geo.circle(200, 200, 60)), nc = Vc.normal(200, 200), lt = Vc.light([-0.5, -0.6, 0.6]);
  const vb = Vc.bands(lt, [0.3, 0.6, 0.9]);
  ok(nc[2] > 0.98 && lt(160, 160) > lt(240, 240) + 0.3 && vb.every((b) => b && geo.area(b) > 0) && geo.area(vb[0]) > geo.area(vb[1]) && geo.area(vb[1]) > geo.area(vb[2]) && Vc.reflect()(200, 150) < 0.5 && Vc.reflect()(200, 250) > 0.5,
    "gen.volume は玉の中心が正面を向き、光の側ほど明るく、明るさの段の形は上の段ほど小さい。映り込みは上が空の側・下が地面の側", `中心 ${nc.map((v) => v.toFixed(2)).join(",")} ／ 左上 ${lt(160, 160).toFixed(2)} 右下 ${lt(240, 240).toFixed(2)}`);
  const vp = Vc.paint(lt, [0.3, 0.6, 0.9], (t) => (t === 0 ? "#000000" : t < 0.5 ? "#555555" : t < 0.8 ? "#AAAAAA" : "#FFFFFF"));
  ok((vp.match(/<path /g) || []).length === 4 && vp.startsWith('<path d="') && vp.includes('fill="#000000"') && vp.includes('fill="#FFFFFF"') && checkSvg(vp).length === 0 && Vc.gloss([-0.5, -0.6, 0.6], 24)(178, 172) > Vc.gloss([-0.5, -0.6, 0.6], 24)(230, 240),
    "gen.volume の paint は形全体の色の上に段ごとの形を重ね、gloss は光の側につやを出す");
  const Vf = G.volume(geo.rect(100, 100, 200, 120), { round: 12 });
  ok(Vf.normal(200, 160)[2] > 0.99 && Vf.normal(103, 160)[0] < -0.4, "gen.volume の round を小さくすると、縁だけ丸く上は平ら（粘土）", `中 ${Vf.normal(200, 160).map((v) => v.toFixed(2)).join(",")} ／ 縁 ${Vf.normal(103, 160).map((v) => v.toFixed(2)).join(",")}`);
  let thrownV = "", thrownV2 = ""; try { G.volume({}); } catch (e) { thrownV = e.message; } try { Vc.light([1, 0]); } catch (e) { thrownV2 = e.message; }
  ok(/立体にする形/.test(thrownV) && /\[x, y, z\]/.test(thrownV2), "gen.volume は形でないもの・光の向きの誤りをエラーにする", `${thrownV} ／ ${thrownV2}`);
  const cl = outs.clay, cl0 = G.recipe.clay(fig, { area, blobs: false, gloss: false, shadow: false });
  ok(cl.地.includes("feGaussianBlur") && (cl.地.match(/<path /g) || []).length > 20 && /fill="#FFFFFF" opacity="[\d.]+"/.test(cl.人物) && cl.人物.includes("filter=") && /^<rect [^>]*fill="#ECE6FF"\/>$/.test(cl0.地) && !cl0.人物.includes("filter=") && !/fill="#FFFFFF" opacity=/.test(cl0.人物) && (cl.人物.match(/<path /g) || []).length > 60,
    "clay は粘土の玉の地・段の陰・つや・ぼかした落ち影を描き、blobs・gloss・shadow を false で外せる", `${(cl.人物.match(/<path /g) || []).length} 面`);
  const chr = outs.chrome, chr0 = G.recipe.chrome(fig, { area, sparkles: false, bubbles: false, shadow: false, gloss: false, horizon: { color: "#00FF00" } });
  ok(chr.人物.includes('fill="#1E1A22"') && (chr.前.match(/<path /g) || []).length === 7 && chr.地.includes("linearGradient") && chr0.前 === "" && chr0.人物.includes('fill="#00FF00"') && !chr0.地.includes("<circle") && !chr0.人物.includes('fill="#FFFFFF"'),
    "chrome は映り込み（地平線の暗い線）・つや・泡・きらめき（前）を描き、それぞれ外せる・地平線の色を変えられる");
  const ba = outs.baroque, ba0 = G.recipe.baroque(fig, { area, glow: false, background: "#000000" });
  ok(ba.地.includes("radialGradient") && /fill="#120C08"/i.test(ba.人物) && /^<rect [^>]*fill="#000000"\/>$/.test(ba0.地) && ba0.人物.includes('fill="#000000"'),
    "baroque は陰の側を地の闇の色そのものにし（人物が闇に溶ける）、glow を false で外せる");
  let thrownCl = "", thrownBa = "", thrownCh = ""; try { G.recipe.clay(fig, { area, steps: 1 }); } catch (e) { thrownCl = e.message; } try { G.recipe.baroque(fig, { area, mid: 1 }); } catch (e) { thrownBa = e.message; } try { G.recipe.chrome(fig, { area, horizon: { at: 0.98, width: 0.05 } }); } catch (e) { thrownCh = e.message; }
  ok(/steps（陰の段の数）は 2〜40/.test(thrownCl) && /mid/.test(thrownBa) && /horizon\.at/.test(thrownCh), "clay・baroque・chrome は条件の誤りをエラーにする", `${thrownCl} ／ ${thrownBa} ／ ${thrownCh}`);
  // 形をゆがめる（style_cmp_12_warp）：描き方の部品 gen.warp と、表現主義
  const Wp = G.warp, wsw = Wp.swirl(200, 200, 0.5, 100), wch = Wp.chain(wsw, Wp.wave(5, 20, 3, 30)), wiv = Wp.inverse(wch), back = wch(...wiv(230, 170));
  ok(wsw(200, 200)[0] === 200 && Math.abs(Math.hypot(wsw(250, 200)[0] - 200, wsw(250, 200)[1] - 200) - 50) < 1e-9 && wsw(250, 200)[1] > 200 && Math.hypot(back[0] - 230, back[1] - 170) < 0.01 && Wp.lean(0, 0, 2, 1, 0)(10, 5)[0] === 20,
    "gen.warp の渦は中心を動かさず距離を保って回し、chain で順にかけ、inverse で元に戻せる。lean は伸ばす", `戻り ${back.map((v) => v.toFixed(3)).join(",")}`);
  const wsq0 = geo.rect(100, 100, 200, 200), wsq = Wp.shape(wsq0, Wp.wave(20, 30, 0, 1));
  ok(wsq.segments.length > 40 && Math.abs(geo.bounds(wsq).w - 200) > 10 && Math.abs(geo.area(wsq) - geo.area(wsq0)) / geo.area(wsq0) < 0.1, "gen.warp.shape は長い辺を細かく分けてからゆがめる（四角の辺が波打つ）", `${wsq.segments.length} 点`);
  const wfig = Wp.figure(fig, Wp.lean(200, 200, 1, 1.2, 0.3)), j0 = Object.keys(fig.joints)[0], p0 = Object.keys(fig.parts)[0];
  const tOrig = fig.tone("前腕A")(90, 121), tW = wfig.tone("前腕A")(...Wp.lean(200, 200, 1, 1.2, 0.3)(90, 121));
  ok(geo.bounds(wfig.silhouette).h > geo.bounds(fig.silhouette).h * 1.1 && wfig.joints[j0].at[1] !== fig.joints[j0].at[1] && geo.area(wfig.parts[p0]) > geo.area(fig.parts[p0]) && Math.abs(tOrig - tW) < 0.02 && G.recipe.ligne(wfig, { area }).人物.length > 0,
    "gen.warp.figure は部位・人物全体・関節をゆがめ、陰の濃さは元の人物から読む。作風の部品にそのまま渡せる", `陰 ${tOrig.toFixed(3)} → ${tW.toFixed(3)}`);
  let thrownW = "", thrownW2 = ""; try { Wp.figure({}, wsw); } catch (e) { thrownW = e.message; } try { Wp.swirl(0, 0, "強く", 10); } catch (e) { thrownW2 = e.message; }
  ok(/gen.figure（人物）か gen.motif（人物以外）で取り出した形/.test(thrownW) && /数で書いて/.test(thrownW2), "gen.warp は下絵から取り出した形でないもの・数でない条件をエラーにする", `${thrownW} ／ ${thrownW2}`);
  const ex = outs.expressionism, exW = G.recipe.expressionism(fig, { area, kind: "木版" }), ex0 = G.recipe.expressionism(fig, { area, bands: false }), exS = G.recipe.expressionism(fig, { area, strength: 2 });
  ok((ex.地.match(/<path /g) || []).length === 36 && ex.人物.includes('fill="#2F7A5E"') && ex.人物.includes('stroke="#1A1410"') && /^<rect [^>]*\/>$/.test(ex0.地) && exS.人物 !== ex.人物 && exW.地.includes('fill="#17130F"') && exW.人物 !== G.recipe.woodcut(fig, { area }).人物,
    "expressionism は うねり（ゆがんだ帯の地＋ligne）と 木版（woodcut）を描き分け、strength でゆがみが変わり、bands を false で外せる");
  let thrownEx = "", thrownEx2 = ""; try { G.recipe.expressionism(fig, { area, kind: "角ばり" }); } catch (e) { thrownEx = e.message; } try { G.recipe.expressionism(fig, { area, strength: 9 }); } catch (e) { thrownEx2 = e.message; }
  ok(/kind は "うねり"・"木版" のどれか/.test(thrownEx) && /strength/.test(thrownEx2), "expressionism は選べない kind・範囲外の strength をエラーにする", `${thrownEx} ／ ${thrownEx2}`);
  // ぼかし・透け（style_cmp_13_ethereal）：エセリアルアステティクス
  const et1 = outs.ethereal, et2 = G.recipe.ethereal(fig, { area, kind: "透け" }), et3 = G.recipe.ethereal(fig, { area, kind: "霧" });
  ok(et1.地.includes("radialGradient") && et1.人物.includes("feGaussianBlur") === false && et1.地.includes("feGaussianBlur") && /filter="url\(#et_[^)]+_大\)"/.test(et1.人物) && (et1.前.match(/<circle /g) || []).length === 14 &&
    /fill-opacity="0.6\d*"/.test(et2.人物) && et2.前.includes("linearGradient") === false && et2.前.length > 0 && et3.地.includes("<mask ") && et3.人物.includes("mask=") && (et3.前.match(/<circle /g) || []).length === 900 && checkSvg(et1.地 + et1.人物 + et1.前 + et2.地 + et2.人物 + et2.前 + et3.地 + et3.人物 + et3.前).length === 0,
    "ethereal は にじみ（光の筋・光の玉・白いにじみ・ソフトフォーカス）・透け（半透明のまとまり・ベール）・霧（虹色の立体を mask で下に消す・粒）を描き分ける");
  const etOff = G.recipe.ethereal(fig, { area, rays: false, bokeh: 0, soft: 0 }), et2Off = G.recipe.ethereal(fig, { area, kind: "透け", ghosts: false, veils: false }), et3Off = G.recipe.ethereal(fig, { area, kind: "霧", fog: false, grain: 0 });
  ok(!etOff.地.includes("<circle") && !etOff.地.includes("<g filter") && !etOff.人物.includes('opacity="0.4"') && et2Off.前 === "" && !et2Off.人物.includes("filter=") && et3Off.前 === "" && et1.人物 === G.recipe.ethereal(fig, { area }).人物 && et1.前 !== G.recipe.ethereal(fig, { area, seedId: "別" }).前,
    "ethereal の飾り（光の筋・玉・ソフトフォーカス・残像・ベール・霧・粒）はそれぞれ外せる。同じ条件なら同じ中身、seedId で玉と粒が変わる");
  let thrownEt = "", thrownEt2 = ""; try { G.recipe.ethereal(fig, { area, kind: "雲" }); } catch (e) { thrownEt = e.message; } try { G.recipe.ethereal(fig, { area, kind: "霧", pearl: ["#FFFFFF"] }); } catch (e) { thrownEt2 = e.message; }
  ok(/kind は "にじみ"・"透け"・"霧" のどれか/.test(thrownEt) && /pearl/.test(thrownEt2), "ethereal は選べない kind・1色の pearl をエラーにする", `${thrownEt} ／ ${thrownEt2}`);
  // 立体の投影（style_cmp_14_iso）：描き方の部品 gen.iso と、アイソメトリック
  const Iso = G.iso(200, 200, 2), q0 = Iso.p(0, 0, 0), qx = Iso.p(10, 0, 0), qy = Iso.p(0, 10, 0), qz = Iso.p(0, 0, 10);
  const angOf = (u, v) => Math.round((Math.atan2(v[1] - u[1], v[0] - u[0]) * 180) / Math.PI);
  ok(q0[0] === 200 && q0[1] === 200 && angOf(q0, qx) === 30 && angOf(q0, qy) === 150 && angOf(q0, qz) === -90 && Math.abs(Math.hypot(qx[0] - q0[0], qx[1] - q0[1]) - 20) < 1e-9,
    "gen.iso は x を右下30度・y を左下150度・z を真上へ同じ長さ（scale 倍）で写す（パースは1つの式でそろう）", `x ${angOf(q0, qx)}° y ${angOf(q0, qy)}° z ${angOf(q0, qz)}°`);
  const bx = Iso.box(0, 0, 0, 10, 10, 10, "#808080"), bxs = Iso.shades("#808080");
  ok((bx.match(/<path /g) || []).length === 3 && bx.includes(`fill="${bxs.top}"`) && bx.includes(`fill="${bxs.right}"`) && bx.includes('fill="#808080"') && bxs.top !== bxs.right && (Iso.tiles(0, 0, 0, 40, 40, 4, 3, "#111111", "#222222").match(/<path /g) || []).length === 12 &&
    Iso.cylinder(0, 0, 0, 5, 10, "#808080").includes(`fill="${bxs.top}"`) && (Iso.cone(0, 0, 0, 5, 10, "#808080").match(/<path /g) || []).length === 2 && checkSvg(bx).length === 0,
    "gen.iso の箱は同じ光の向きの3面（上が明るく右が暗い）・升目は n×m 枚・円柱と円錐を描く");
  const sq2 = geo.rect(100, 50, 40, 100), so = Iso.standOn(sq2, 300, 400);
  ok(so[0] === 300 - (100 + 40 * 0.45) && so[1] === 250 && /transform="matrix\(1 0 -0\.\d+ 0\.32 /.test(Iso.shadow(sq2, 120, 150)), "gen.iso の standOn は足もとを床の点に合わせ、shadow は立てた板の影を足もとを軸に押しつぶして倒す", `${so}`);
  let thrownI = "", thrownI2 = ""; try { G.iso(0, 0, -1); } catch (e) { thrownI = e.message; } try { Iso.box(0, 0, 0, 1, 1, 1, { top: "#000000" }); } catch (e) { thrownI2 = e.message; }
  ok(/scale（正の数）/.test(thrownI) && /1色か \{ top, left, right \}/.test(thrownI2), "gen.iso は scale の誤り・箱の色の誤りをエラーにする", `${thrownI} ／ ${thrownI2}`);
  const is1 = outs.isometric, is2 = G.recipe.isometric(fig, { area, kind: "舞台" }), is3 = G.recipe.isometric(fig, { area, kind: "街" }), is3n = G.recipe.isometric(fig, { area, kind: "街", front: false });
  ok(is1.人物.startsWith("<g transform=\"translate(") && is1.前.length > 0 && G.recipe.isometric(fig, { area, clouds: false }).前 === "" && is2.人物.includes("matrix(") && !G.recipe.isometric(fig, { area, kind: "舞台", shadow: false }).人物.includes("matrix(") &&
    is3.前.length > 0 && is3n.前 === "" && is3n.地.length > is3.地.length && is3.地 !== G.recipe.isometric(fig, { area, kind: "街", seedId: "別" }).地,
    "isometric は 箱庭（足もとを島に合わせる・雲は前）・舞台（板の影）・街（手前の建物を前に）を描き分け、飾りを外せる。seedId で街が変わる");
  let thrownIs = ""; try { G.recipe.isometric(fig, { area, kind: "城" }); } catch (e) { thrownIs = e.message; }
  ok(/kind は "箱庭"・"舞台"・"街" のどれか/.test(thrownIs), "isometric は選べない kind をエラーにする", thrownIs);
  // 全体にかける仕上げ（style_cmp_15_finish）：gen.finish と作風ごとの組（art_styles.json の finish）
  const fsets = G.finish.sets(), fin1 = G.finish("印刷", { w: 400, h: 400, id: "試験" }), fin2 = G.finish("画面", { w: 400, h: 400, id: "試験" }), fin3 = G.finish("フィルム", { w: 400, h: 400, id: "試験" });
  ok(fsets.length === 6 && fin1.紙の粒?.png?.w === 400 && fin1.繊維 === null && fin1.svg.includes("mix-blend-mode:multiply") && (fin1.svg.match(/<circle /g) || []).length > 5000 &&
    fin2.紙の粒 === null && fin2.svg.includes("feTurbulence") && fin2.svg.includes("radialGradient") && fin3.svg.includes("mix-blend-mode:screen") && checkSvg(fin1.svg + fin2.svg + fin3.svg).length === 0 &&
    fin2.svg === G.finish("画面", { w: 400, h: 400, id: "試験" }).svg,
    "gen.finish は組ごとに、上に重ねる層（svg）と紙の粒・繊維の画像（gen.texture）を返す。同じ条件なら同じ中身", fsets.join("・"));
  const fW = G.finish({ 周辺: { strength: 0.4 } }, { w: 400, h: 400, strength: 2 }), fZ = G.finish("画面", { w: 400, h: 400, strength: 0 });
  ok(/stop-opacity="0.8"/.test(fW.svg) && !fZ.svg.includes("<rect x=\"0\" y=\"0\" width=\"400\" height=\"400\" filter") && G.finish("版画", { w: 400, h: 400, id: "試験" }).繊維?.png?.h === 400,
    "gen.finish は種類を直接書け、strength で全体の強さが変わる（0 で粒子が消える）。版画は繊維の画像も返す");
  let thrownF = "", thrownF2 = ""; try { G.finish("油絵", { w: 10, h: 10 }); } catch (e) { thrownF = e.message; } try { G.finish({ 汚れ: {} }, { w: 10, h: 10 }); } catch (e) { thrownF2 = e.message; }
  ok(/仕上げの組「油絵」はありません/.test(thrownF) && /種類「汚れ」はありません/.test(thrownF2), "gen.finish はない組・ない種類をエラーにする", `${thrownF} ／ ${thrownF2}`);
  const noFinish = withRecipe.filter((x) => !(x.finish === "なし" || fsets.includes(x.finish))).map((x) => x.id);
  ok(!noFinish.length, "作風の部品か組がある作風は、どれも仕上げの組（finish）を持ち、gen.finish にある組か「なし」", noFinish.join("・"));
  const px = outs.pixel, cellRects = (px.人物.match(/<rect /g) || []).length;
  ok(cellRects > 50 && !/<path /.test(px.人物) && px.人物.includes('fill="#1B1830"') && px.人物.includes('fill="#F6C7A0"') && px.升目(geo.circle(200, 200, 30), "#ABCDEF").includes('fill="#ABCDEF"'), "pixel は升目の四角だけで人物を描き（外側に輪郭の升目）、升目(形, 色) で飾りを同じ格子に落とせる", `${cellRects} 個`);
  ok(G.recipe.pixel(fig, { area, cell: 16, hits: 1 }).人物.includes('fill="#F6C7A0"'), "pixel は升目が粗くても細い腕・手の色が残る（3×3 の点で数える）");
  const gl = outs.glass;
  ok((gl.人物.match(/stroke="#17120E"/g) || []).length > 30 && gl.前.includes('stroke-width="8"') && !G.recipe.glass(fig, { area, window: false, halo: false }).地, "glass は人物を色面（鉛線で囲む）に分け、窓の枠を 前 に返す。window・halo が false なら地は空", `${(gl.人物.match(/stroke="#17120E"/g) || []).length} 面`);
  // 区分2 の「地の模様が主役」（style_cmp_7_grounds）：人物は ligne の条件、地だけが作風ごと
  const ad = outs.artdeco, ad0 = G.recipe.artdeco(fig, { area, rays: false, frame: false });
  ok(ad.前.includes("<polygon") && ad.人物.includes('stroke="#C9A227"') && (ad.地.match(/<line /g) || []).length === 37 && !ad0.地.includes("<line ") && ad0.前 === "", "artdeco は金の放射線（rays 本＋1）・額縁（前）・金の輪郭の人物を描き、false で外せる");
  let thrown8 = ""; try { G.recipe.artdeco(fig, { area, rays: 2 }); } catch (e) { thrown8 = e.message; }
  ok(/4〜120 の整数/.test(thrown8), "artdeco の rays が範囲外ならエラー", thrown8);
  const sl = outs.streamline, slR = G.recipe.streamline(fig, { area, speed: { side: "right" } });
  const xs = (svg) => [...svg.matchAll(/<line x1="([\d.]+)"[^>]*x2="([\d.]+)"/g)].map((m) => +m[2] - +m[1]);
  ok(xs(sl.地).length > 5 && xs(sl.地).every((d) => d < 0) && xs(slR.地).every((d) => d > 0) && !sl.人物.includes("stroke="), "streamline の速度線は人物の縁から side の側（初期は左）へ流れ、人物は輪郭なし", `${xs(sl.地).length} 本`);
  const md = outs.memphisDesign;
  ok(md.地.includes("<polyline") && md.人物.includes('stroke="#111111"') && md.地 === G.recipe.memphisDesign(fig, { area }).地 && typeof G.recipe.memphis === "function" && G.recipe.memphis !== G.recipe.memphisDesign, "memphisDesign は図形の柄の地と太い黒の輪郭（同じ条件なら同じ地）。コーポレート・メンフィス（memphis）とは別の部品");
  const cs = outs.constructivism;
  ok(cs.人物.startsWith('<path d="') && cs.人物.split("<path")[1].includes('fill="#EFE6D2"') && cs.人物.includes('fill="#D7261E"') && cs.人物.includes('fill="#1A1A1A"') && !G.recipe.constructivism(fig, { area, halo: 0 }).人物.split("<path")[1].includes('fill="#EFE6D2" stroke="#EFE6D2"'), "constructivism は黒の平塗りに赤い胴、紙の色の縁（halo）で帯から浮かせる。halo 0 で縁なし");
  const af = outs.afrofuturism, af0 = G.recipe.afrofuturism(fig, { area, rings: false, dim: 0 });
  const circles = (svg) => (svg.match(/<circle /g) || []).length, dims = (svg) => (svg.match(/<rect [^>]*fill="#1E0B36" opacity=/g) || []).length;
  ok(circles(af.地) === circles(af0.地) + 5 && dims(af.地) === 1 && dims(af0.地) === 0 && af0.地.includes("<polygon"), "afrofuturism は文様の帯を地の色で沈め、人物の後ろに同心円（3つ＋間の線2本）を足す。rings false・dim 0 で外せる");
  // 区分2 の残り（style_cmp_8_rest）：紙と切り貼り・かすれ・汚し・線の陰影
  const co = outs.collage, co0 = G.recipe.collage(fig, { area, tape: false, shadow: 0 });
  ok(co.人物.includes('fill="#FFFFFF" stroke="#FFFFFF"') && co.人物.includes('opacity="0.8"') && !co0.人物.includes('opacity="0.8"') && !co0.人物.includes('fill="#000000"') && co.人物.includes('fill="#000000"'), "collage は人物を白い縁の切り抜き＋落ち影＋テープにし、tape false・shadow 0 で外せる");
  const pk = outs.punk, pk0 = G.recipe.punk(fig, { area, offset: 0, dirt: 0, streaks: 0 });
  ok(pk.人物.includes('fill="#FFE600"') && !pk0.人物.includes('fill="#FFE600"') && pk.前.includes("<circle") && pk0.前 === "" && pk.人物.includes("clip-path"), "punk は粗い網点の人物にずれた蛍光色の版を敷き、コピーの汚れを 前 に置く（0 で外せる）");
  const gu = outs.grunge, gu0 = G.recipe.grunge(fig, { area, wear: 0 }), smooth = G.recipe.grunge(fig, { area, wear: 0, rough: 0.001 });
  ok((gu.人物.match(/fill="#EFE8D8"/g) || []).length === 1 && !gu0.人物.includes('fill="#EFE8D8"') && gu0.人物.length > smooth.人物.length * 1.2, "grunge は縁を荒らした人物（rough。荒らすほど点が多い）にすり切れの粒を足す（wear 0 で粒なし）", `${gu0.人物.length} ／ ${smooth.人物.length}`);
  const ws = outs.wabisabi, ws0 = G.recipe.wabisabi(fig, { area, enso: false, seal: false });
  const strokes = (svg) => (svg.match(/fill="#2B2926"/g) || []).length;
  ok(strokes(ws.人物) > 20 && strokes(ws.人物) < strokes(G.recipe.wabisabi(fig, { area, gaps: 0 }).人物) + 25 && ws.地.includes('fill="#B83A2E"') && !ws0.地.includes('fill="#B83A2E"') && strokes(ws.地) === 2 && strokes(ws0.地) === 0, "wabisabi は輪郭を途切れた墨の筆の線にし、円相（2筆）と朱の印を地に置く。false で外せる", `${strokes(ws.人物)} 筆`);
  let thrown9 = ""; try { G.recipe.wabisabi(fig, { area, gaps: 1 }); } catch (e) { thrown9 = e.message; }
  ok(/0 以上 1 未満/.test(thrown9), "wabisabi の gaps が範囲外ならエラー", thrown9);
  const ch = outs.chicano, ch0 = G.recipe.chicano(fig, { area, rays: false, clouds: false, halo: false });
  ok(ch.人物.includes('fill="#F2F2F2" stroke="#F2F2F2"') && !ch0.人物.includes('fill="#F2F2F2" stroke="#F2F2F2"') && (ch.地.match(/<line /g) || []).length === 72 && !ch0.地.includes("<line "), "chicano は灰色の人物を白い縁で黒の地から浮かせ、光の線（rays 本）と雲を描く。false で外せる");
  let thrown6 = ""; try { G.recipe.psychedelic(fig, { area, ramp: 0 }); } catch (e) { thrown6 = e.message; }
  ok(/1〜20 の整数/.test(thrown6), "psychedelic の ramp が範囲外ならエラー", thrown6);
  const badPreset = presets.filter((p) => { const r = G.recipe.preset(fig, p.id, { area }); return !(r.地 && r.人物 && checkSvg(r.地 + r.人物).length === 0); });
  ok(!badPreset.length, "条件の組は、どれも元の部品で地と人物を描ける", badPreset.map((p) => p.id).join("・"));
  const fv = G.recipe.preset(fig, "fauvism", { area, colors: { 胴: "#123456" } }).人物;
  ok(fv.includes('fill="#123456"') && fv.includes('fill="#3FA34D"') && fv.includes('stroke="#1E2A78"'), "条件の組の一部（colors の胴だけ）を上書きすると、残りの色・輪郭はそのまま");
  let thrown5 = ""; try { G.recipe.preset(fig, "no-such", { area }); } catch (e) { thrown5 = e.message; }
  ok(/条件の組「no-such」はありません/.test(thrown5) && /japonisme/.test(thrown5), "ない条件の組はエラー（ある組の名前を出す）", thrown5);
  // 小さく置いた人物：小さな島を混ぜる面積が置く大きさに合わせて小さくなるので、手・腕が残る
  const tiny = G.figure("figure.png", { x: 0, y: 0, w: 120, h: 120 });
  ok(Object.keys(tiny.parts).length === 15 && tiny.options.islands < 300, "gen.figure は小さく置いても部位が取れる（小さな島の面積が置く大きさに合わせて小さくなる）", `islands ${tiny.options.islands.toFixed(1)}`);
}

console.log("写真のふちを整える（photo_clip.mjs）");
{
  // 200×100 画素の写真：中央に 160×60 の不透明な四角。上の辺に深さ3画素のくぼみを2つ、ふちに半透明（128）の1画素
  const w = 200, h = 100, px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, inRect = x >= 20 && x < 180 && y >= 20 && y < 80, dent = y < 23 && ((x >= 60 && x < 66) || (x >= 120 && x < 126));
    px[i] = 120; px[i + 1] = 120; px[i + 2] = 120;
    px[i + 3] = inRect && !dent ? 255 : (x === 19 || x === 180 || y === 19 || y === 80) && x >= 19 && x <= 180 && y >= 19 && y <= 80 ? 128 : 0;
  }
  const png = { w, h, data: px }, e = { box: { x: 10, y: 10, w: 20, h: 10 } };   // 1画素 = 0.1mm（くぼみの深さ 0.3mm）
  const r = photoClip(png, e);
  const nums = (d) => [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  // 紙面の座標 → 写真の画素に戻し、外形の点（曲線の通る点）がすべて不透明な所（くぼみの底より内側）にあるか
  const ends = (d) => [...d.matchAll(/[MLC][^MLCZ]*/g)].map((m) => nums(m[0]).at(-1));
  const opaque = (x, y) => px[(Math.round(y) * w + Math.round(x)) * 4 + 3] === 255;
  const inside = ends(r.d).every(([X, Y]) => opaque((X - 10) / 0.1 - 0.5, (Y - 10) / 0.1 - 0.5));
  // くぼみの真上（x=63・123 の列）でも、外形は不透明な所を通る（くぼみの底 y=23 より下）
  const overDent = ends(r.d).filter(([X, Y]) => [63, 123].some((c) => Math.abs((X - 10) / 0.1 - 0.5 - c) < 4) && (Y - 10) / 0.1 - 0.5 < 40);
  ok(r.corners >= 4 && inside && overDent.every(([, Y]) => (Y - 10) / 0.1 - 0.5 >= 22.5) && /Z$/.test(r.d), "四角い切り抜きは4つの角を残し、外形はどこでも不透明な所（くぼみの上では底より内側）を通る", r.d.slice(0, 300));
  let err = "";
  try { photoClip({ w: 4, h: 4, data: new Uint8Array(64).fill(255) }, { box: { x: 0, y: 0, w: 4, h: 4 } }); } catch (x) { err = x.message; }
  ok(/透明な所がありません/.test(err), "背景が透明でない写真には使えないと知らせる", err);
  // 丸い切り抜きは直線にならず、曲線（C）でつなぐ
  const c = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) c[(y * w + x) * 4 + 3] = Math.hypot(x - 100, y - 50) < 40 ? 255 : 0;
  const rc = photoClip({ w, h, data: c }, e);
  const rad = ends(rc.d).map(([X, Y]) => Math.hypot((X - 10) / 0.1 - 0.5 - 100, (Y - 10) / 0.1 - 0.5 - 50));
  ok(rc.corners === 0 && (rc.d.match(/C/g) || []).length >= 4 && rad.every((v) => v > 35 && v < 40.5), "丸い切り抜きは角を作らず、元の丸に沿った曲線でつなぐ", JSON.stringify(rad.map((v) => +v.toFixed(1))));
  // 道具として：--apply で design.json の clip に書く
  const name = "zz_test_photo_clip", dir = join(ROOT, name);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "assets", "cut.png"), encodePng(w, h, px));
  writeFileSync(join(dir, "design.json"), JSON.stringify({ format: A4, design: { mode: "free" }, product: {}, store: {}, images: { cut: "assets/cut.png" }, colors: {}, fonts: {}, layers: [{ id: "層", elements: [{ id: "切り抜き", type: "image", src: "cut", box: { x: 10, y: 10, w: 20, h: 10 } }] }] }));
  try {
    const out = execFileSync(process.execPath, [join(ROOT, "tools", "photo_clip.mjs"), name, "切り抜き", "--apply"], { cwd: ROOT, stdio: "pipe" }).toString();
    const el = JSON.parse(readFileSync(join(dir, "design.json"), "utf8")).layers[0].elements[0];
    ok(el.clip?.d === r.d && /clip を書きました/.test(out), "--apply で、その要素の clip.d に外形を書く", out.trim());
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log("ラフ案の見比べ（rough.mjs）");
{
  const name = "zz_test_rough", dir = join(ROOT, name);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "design.json"), JSON.stringify({ format: A4, layers: [] }));
  const run = () => { try { return { code: 0, out: execFileSync(process.execPath, [join(ROOT, "tools", "rough.mjs"), name], { cwd: ROOT, stdio: "pipe" }).toString() }; } catch (e) { return { code: e.status, out: e.stdout.toString() + e.stderr.toString() }; } };
  try {
    let x = run();
    ok(x.code !== 0 && /roughs\.json がありません/.test(x.out), "roughs.json がなければ、書き方を案内して止まる", x.out.trim());
    const shapes = (label) => [{ type: "text", box: { x: 20, y: 20, w: 120, h: 20 }, label, tone: 0.9 }, { type: "line", points: [[0, 200], [210, 80]], width: 1, color: "#1E5AA8" }, { type: "poly", points: [[30, 200], [180, 120], [185, 130]], tone: 0.6 }, { type: "glow", box: { x: 60, y: 60, w: 120, h: 120 }, tone: 0 }, { type: "ellipse", box: { x: 70, y: 150, w: 60, h: 60 }, tone: 0.4 }, { type: "rect", box: "full", tone: 0.15 }];
    writeFileSync(join(dir, "roughs.json"), JSON.stringify({ roughs: [{ name: "一本の線", note: "線がつなぐ", shapes: shapes("商品名") }, { name: "ステージ", shapes: shapes("キャッチ") }, { name: "光の輪", shapes: shapes("商品名") }] }));
    x = run();
    const png = join(dir, "review", "roughs.png"), im = existsSync(png) && readPng(png);
    ok(x.code === 0 && im && im.w > 3 * 360 && !existsSync(join(dir, "review", "_roughs.html")), "roughs.json の案を横に並べた roughs.png を作る（作業用の HTML は残さない）", x.out.trim());
    writeFileSync(join(dir, "roughs.json"), JSON.stringify({ roughs: [{ name: "一案だけ", shapes: shapes("商品名") }] }));
    ok(/2〜4 案/.test(run().out), "案が1つだけなら止まる");
    writeFileSync(join(dir, "roughs.json"), JSON.stringify({ roughs: [{ name: "A", shapes: [{ type: "star", box: "full" }] }, { name: "B", shapes: [{ type: "rect", box: "full", tone: 2 }] }] }));
    x = run();
    ok(x.code !== 0 && /type は rect・ellipse/.test(x.out), "知らない形の種類は、使える種類を挙げて止まる", x.out.trim());
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log("要素の一覧（outline.mjs）・中身の移し替え（split_svg.mjs）");
{
  const name = "zz_test_split", dir = join(ROOT, name), file = join(dir, "design.json");
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const big = Array.from({ length: 200 }, (_, i) => `<circle cx="${i % 200}" cy="${(i * 7) % 290}" r="1.25" fill="#123456"/>`).join("");
  const d0 = { format: A4, design: { mode: "free" }, product: { title: "見出しの文言" }, store: {}, images: {}, colors: {}, fonts: { main: { family: "Noto Sans JP", weight: 700 } }, layers: [
    { id: "文字", elements: [{ id: "題", type: "text", bind: "product.title", box: { x: 10, y: 10, w: 100, h: 12 }, font: "main", size: 20, color: "#000000" }] },
    { id: "絵", elements: [{ id: "点の群れ", type: "custom", svg: big, gen: { script: "source/generate.mjs", params: { count: 200 } } }, { id: "小さな線", type: "custom", svg: '<path d="M0,0 L10,10"/>' }] }] };
  writeFileSync(file, JSON.stringify(d0, null, 2));
  try {
    const o = outline(dir), md = renderOutline(o, name);
    ok(o.rows.length === 3 && o.rows[0].what === "product.title「見出しの文言」" && o.rows[0].where === "10,10 100×12" && /svg \d+KB/.test(o.rows[1].what) && /count/.test(o.rows[1].how), "outline は層・名札・種類・位置・中身・作り方を表にする（組み立て前は box）", JSON.stringify(o.rows));
    ok(/\| 文字 \| 題 \| text \|/.test(md) && !md.includes("circle"), "outline の表には custom の中身そのものを出さない");
    let r = splitSvg(dir, { min: 4 });
    ok(r.moved.length === 1 && r.moved[0].id === "点の群れ" && readFileSync(file, "utf8") === JSON.stringify(d0, null, 2), "split_svg は --apply がなければ移すものを出すだけ（小さな中身は移さない）", JSON.stringify(r));
    r = splitSvg(dir, { min: 4, apply: true });
    const d1 = JSON.parse(readFileSync(file, "utf8")), el = d1.layers[1].elements[0];
    ok(!el.svg && el.svgFile === r.moved[0].file && unwrapSvg(readFileSync(join(dir, el.svgFile), "utf8")) === big && el.gen.params.count === 200 && d1.layers[1].elements[1].svg && r.after < r.before / 3, "split_svg --apply は中身を assets/gen/ に移し、読み戻すと元と同じ（作り方の記録・小さな中身は残す）", JSON.stringify(r));
    ok(!splitSvg(dir, { min: 4 }).moved.length, "もう一度実行しても、移すものはない");
    ok(/assets\/gen\//.test(outline(dir).rows[1].what), "outline は移した中身のファイルと大きさを出す", outline(dir).rows[1].what);
    // 移した後に古い形のスクリプトで svg を書き直した（svg と svgFile の両方）→ 組み立ては止まり、split_svg で移し直せる
    const d2 = JSON.parse(readFileSync(file, "utf8")); d2.layers[1].elements[0].svg = '<rect width="5" height="5"/>'.repeat(3); writeFileSync(file, JSON.stringify(d2, null, 2));
    let x; try { x = { code: 0, out: execFileSync(process.execPath, [join(ROOT, "tools", "build.mjs"), name], { cwd: ROOT, stdio: "pipe" }).toString() }; } catch (e) { x = { code: e.status, out: e.stdout.toString() + e.stderr.toString() }; }
    ok(x.code !== 0 && /svg と svgFile の両方があります/.test(x.out), "svg と svgFile の両方がある要素は、組み立てずに移し直しを案内する", x.out.trim());
    r = splitSvg(dir, { min: 4, apply: true });
    ok(r.moved.length === 1 && unwrapSvg(readFileSync(join(dir, JSON.parse(readFileSync(file, "utf8")).layers[1].elements[0].svgFile), "utf8")) === '<rect width="5" height="5"/>'.repeat(3), "split_svg は、両方ある要素の新しい svg で、その要素のファイルを上書きする（小さくても）", JSON.stringify(r));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const run = async (design) => {
  const { assets } = loadAssets(TMP, design);
  const r = await renderDesign(browser, TMP, design, assets);
  await r.page.close();
  return r;
};

try {
  console.log("検査");
  let r = await run(base());
  ok(!r.errors.length, "見本の商品はエラーなしで組める", show(r.errors));
  {
    // 原則の検査（自由構成だけ。docs/principles.md）
    const pr = async (layers, extra = {}, product = {}) => {
      const d = { format: A4, design: { mode: "free", ...extra }, product, store: {}, images: {}, colors: {}, fonts: { bold: { family: "Noto Sans JP", weight: 900 }, light: { family: "Noto Sans JP", weight: 400 } }, layers: [{ id: "層", elements: layers }] };
      const { assets } = loadAssets(TMP, d);
      const x = await renderDesign(browser, TMP, d, assets);
      try { return await principleWarnings(x.page, d, x.elements, x.W, x.H); } finally { await x.page.close(); }
    };
    const kinds = (w) => w.map((x) => x.id.replace(/^原則：/, ""));
    const paper = { id: "地", type: "rect", box: "full", fill: "#FFFFFF" };
    let w = await pr([{ id: "柱", type: "rect", box: { x: 8, y: 20, w: 50, h: 250 }, fill: "#111111" }, paper], { principles: { focus: "柱" } });
    ok(kinds(w).includes("重心") && /左に寄って/.test(show(w)), "重い要素が片側に寄ると、重心の注意が出る", show(w));
    w = await pr([{ id: "柱", type: "rect", box: { x: 80, y: 40, w: 50, h: 217 }, fill: "#111111" }, paper], { principles: { focus: "柱" } });
    ok(!kinds(w).includes("重心") && !kinds(w).includes("階層") && !kinds(w).includes("図と地"), "中央の濃い主役だけなら、重心・階層・図と地の注意は出ない", show(w));
    w = await pr([{ id: "柱", type: "rect", box: { x: 8, y: 20, w: 50, h: 250 }, fill: "#111111" }, paper], { principles: { focus: "柱", ok: ["重心"] } });
    ok(!kinds(w).includes("重心"), "principles.ok に書いた検査は注意しない", show(w));
    w = await pr([paper], { principles: { ok: ["重さ"] } });
    ok(w.some((x) => x.id === "原則" && /「重さ」/.test(x.msg)) && kinds(w).includes("階層") && /focus/.test(show(w)), "ok に検査にない名前を書くと注意し、主役がなければ書くよう案内する", show(w));
    w = await pr([{ id: "見出し", type: "rect", box: { x: 20, y: 30, w: 170, h: 120 }, fill: "#111111" }, { id: "主役", type: "rect", box: { x: 95, y: 200, w: 20, h: 20 }, fill: "#BBBBBB" }, paper], { principles: { focus: "主役" } });
    ok(/主役「主役」より目に入る強さが大きい要素があります：「見出し」/.test(show(w)), "主役より強い脇役があると、階層の注意で名前を出す", show(w));
    w = await pr([{ id: "主役", type: "rect", box: { x: 50, y: 70, w: 110, h: 160 }, fill: "#8A8A8A" }, { id: "地", type: "rect", box: "full", fill: "#8E8E8E" }], { principles: { focus: "主役" } });
    ok(kinds(w).includes("図と地"), "主役が地とほぼ同じ色だと、図と地の注意が出る", show(w));
    w = await pr([{ id: "主役", type: "rect", box: { x: 50, y: 70, w: 110, h: 160 }, fill: "#202020" }, { id: "地", type: "rect", box: "full", fill: "#F0F0F0" }], { principles: { focus: "主役" } });
    ok(!kinds(w).includes("図と地"), "主役が地から分かれていれば、図と地の注意は出ない", show(w));
    const t = (id, bind, x, font, size, extra = {}) => ({ id, type: "text", bind, box: { x, y: 30 + 60 * ["a", "b", "c", "d"].indexOf(id.slice(-1)), w: 150, h: 50 }, font, size, color: "#111111", ...extra });
    w = await pr([t("太い_a", "product.a", 30, "bold", 80), t("混ぜ_b", "product.b", 30, "light", 50), t("空き_c", "product.c", 30, "light", 20), paper], {}, { a: "春", b: "雅 Air", c: "春の　セール" });
    ok(/「太い_a」/.test(w.find((x) => x.id === "原則：文字の太さ")?.msg) && /「混ぜ_b」/.test(w.find((x) => x.id === "原則：和欧")?.msg) && /「空き_c」/.test(w.find((x) => x.id === "原則：空白")?.msg), "極太の大きな文字・和欧が同じ大きさの大きな文字・空白文字の空きを注意する", show(w));
    w = await pr([t("細い_a", "product.a", 30, "light", 80), t("和だけ_b", "product.b", 30, "light", 50), paper], {}, { a: "春", b: "雅" });
    ok(!["文字の太さ", "和欧", "空白"].some((k) => kinds(w).includes(k)), "細めの大きな文字・和文だけなら、文字組みの注意は出ない", show(w));
    w = await pr([t("左_a", "product.a", 20, "light", 20), t("左_b", "product.a", 21.5, "light", 20), paper], {}, { a: "見出し" });
    ok(/「左_[ab]」と「左_[ab]」の左端/.test(w.find((x) => x.id === "原則：整列")?.msg), "左揃えの文字の左端が少しだけずれると、整列の注意が出る", show(w));
    w = await pr([t("左_a", "product.a", 20, "light", 20), t("左_b", "product.a", 20, "light", 20), t("中_c", "product.a", 21.5, "light", 20, { align: "center" }), paper], {}, { a: "見出し" });
    ok(!kinds(w).includes("整列"), "揃った端と、揃えの向きが違う文字は、整列の注意を出さない", show(w));
    const stripes = Array.from({ length: 40 }, (_, i) => ({ id: `縞${i}`, type: "rect", box: { x: 30 + i * 3, y: 60, w: 3, h: 150 }, fill: i % 2 ? "#FF0000" : "#00A300" }));
    w = await pr([...stripes, paper]);
    ok(kinds(w).includes("補色"), "明るさが同じ赤と緑が隣り合うと、補色の注意が出る", show(w));
    w = await pr([...["#E53935", "#FDD835", "#43A047", "#1E88E5", "#8E24AA"].map((c, i) => ({ id: `色${i}`, type: "rect", box: { x: 10 + i * 38, y: 40, w: 36, h: 200 }, fill: c })), paper]);
    ok(kinds(w).includes("色の数"), "色の系統が多いと、色の数の注意が出る", show(w));
    {
      // runs：文言の一部だけ大きさ・書体・字間を変える（大きな和文＋小さな欧文の添え）
      const rd = (runs) => ({ format: A4, design: { mode: "free" }, product: { name: "雅 Air" }, store: {}, images: {}, colors: {}, fonts: { mincho: { family: "Zen Old Mincho", weight: 400 }, latin: { family: "Montserrat", weight: 400 } },
        layers: [{ id: "層", elements: [{ id: "商品名", type: "text", bind: "product.name", box: { x: 20, y: 20, w: 170, h: 70 }, font: "mincho", size: 170, color: "#5B6570", align: "left", runs }, paper] }] });
      const go = async (d) => { const { assets } = loadAssets(TMP, d); const x = await renderDesign(browser, TMP, d, assets); try { return { ...x, pw: await principleWarnings(x.page, d, x.elements, x.W, x.H) }; } finally { await x.page.close(); } };
      let x = await go(rd([{ match: "Air", size: 22, font: "latin", letterSpacing: 0.35 }]));
      const sizes = [...x.svg.matchAll(/<tspan font-family="([^"]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)/g)].map((m) => [m[1], +m[2], m[3]]);
      const big = sizes.find((t) => t[2].includes("雅")), small = sizes.find((t) => t[0] === "Montserrat");
      ok(!x.errors.length && big && small && small[1] < big[1] / 5 && /<tspan[^>]*Montserrat[^>]*letter-spacing="[\d.]+"/.test(x.svg), "runs は match の文字だけ、大きさ・書体・字間を変える", show(x.errors) + JSON.stringify(sizes));
      ok(!x.pw.some((w) => w.id === "原則：和欧"), "runs で欧文を小さくすると、和欧の注意は出ない", show(x.pw));
      ok(x.svg.replace(/<[^>]+>/g, "").includes("雅 Air"), "runs を使っても文言（bind）はそのまま一続きで残る");
      {
        const sp = [...x.svg.matchAll(/<tspan font-family="([^"]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)/g)].find((m) => m[3] === " ");
        ok(sp && sp[1] === "Montserrat", "runs の区間のすぐ隣の空白は、区間の大きさ・書体で組む", JSON.stringify(sp?.slice(1)));
      }
      x = await go(rd([{ match: "Pro", size: 22 }]));
      ok(x.warnings.some((w) => w.id === "商品名" && /「Pro」が文言の中にありません/.test(w.msg)), "runs の match が文言にないと注意", show(x.warnings));
      x = await go(rd([{ size: 22 }]));
      ok(x.errors.some((w) => w.id === "商品名" && /match/.test(w.msg)), "runs に match がないとエラー", show(x.errors));
    }
    {
      // 縦組み（vertical）と縦中横（tcy）
      const vd = (extra) => ({ format: A4, design: { mode: "free" }, product: { p: "10月31日（土）まで、1本2,980円" }, store: {}, images: {}, colors: {}, fonts: { g: { family: "Noto Sans JP", weight: 700 } },
        layers: [{ id: "層", elements: [{ id: "縦", type: "text", bind: "product.p", box: { x: 150, y: 20, w: 30, h: 250 }, font: "g", size: 30, color: "#111111", vertical: true, valign: "top", ...extra }, paper] }] });
      const go = async (d) => { const { assets } = loadAssets(TMP, d); const x = await renderDesign(browser, TMP, d, assets); await x.page.close(); return x; };
      let x = await go(vd({ tcy: true }));
      const drawn = [...x.svg.matchAll(/<text[^>]*data-tcy-draw="1"[^>]*>(?:<tspan[^>]*>)?([^<]*)/g)].map((m) => m[1]);
      ok(!x.errors.length && /writing-mode: vertical-rl/.test(x.svg) && JSON.stringify(drawn) === JSON.stringify(["10", "31", "1"]), "縦組みは writing-mode で組み、縦中横は桁区切りのない 1〜3 桁の数字だけ横に並べる（2,980 は寝かせたまま）", show(x.errors) + JSON.stringify(drawn));
      const bb = x.elements.find((e) => e.id === "縦");
      ok(bb && bb.h > 4 * bb.w, "縦組みの文字は縦に長い範囲に組まれる", JSON.stringify(bb));
      ok(x.warnings.filter((w) => /SVG ファイルを Illustrator/.test(w.msg)).length === 1 && x.svg.replace(/<[^>]+>/g, "").includes("10月31日（土）まで、1本2,980円"), "縦組みは SVG ファイルの注意を1回だけ出し、文言は一続きで残る", show(x.warnings));
      x = await go(vd({ knockout: true, panel: { fill: "#000000" } }));
      ok(x.errors.some((w) => w.id === "縦" && /縦組み/.test(w.msg)), "縦組みでくり抜きを使うとエラー", show(x.errors));
      const hd = vd({}); delete hd.layers[0].elements[0].vertical; hd.layers[0].elements[0].tcy = true; hd.layers[0].elements[0].box = { x: 20, y: 20, w: 170, h: 20 };
      x = await go(hd);
      ok(x.warnings.some((w) => w.id === "縦" && /縦組み（vertical: true）の文字にだけ/.test(w.msg)), "横組みに tcy を書くと注意", show(x.warnings));
      // 縦組みの範囲は列の実際の長さで測る（横組みの測り方だと、枠から大きくはみ出してもエラーにならなかった）
      const span = (x) => x.page.evaluate(() => { let a = 1e9, b = -1e9; for (const t of document.querySelectorAll("#縦 text:not([data-tcy-draw])")) for (let i = 0; i < t.getNumberOfChars(); i++) { const e = t.getExtentOfChar(i); a = Math.min(a, e.y); b = Math.max(b, e.y + e.height); } return [a, b]; });
      const vgo = async (d) => { const { assets } = loadAssets(TMP, d); return renderDesign(browser, TMP, d, assets); };
      for (const va of ["top", "middle", "bottom"]) {
        const lo = vd({ valign: va, minSize: 30, box: { x: 150, y: 20, w: 30, h: 40 } }); lo.product.p = "これはとても長い縦組みの文言で枠に入りません";
        x = await vgo(lo); await x.page.close();
        ok(x.errors.some((w) => w.id === "縦" && /枠に入りません/.test(w.msg)), `縦組みの長文が枠からはみ出すとエラー（${va}）`, show(x.errors));
        const fit = vd({ valign: va, box: { x: 150, y: 20, w: 30, h: 40 } }); fit.product.p = "縦組みの文言です";
        x = await vgo(fit); const [a, b] = await span(x); await x.page.close();
        ok(!x.errors.length && a >= 20 - 0.6 && b <= 60 + 0.6, `縦組みは縮めて枠の中に収める（${va}）`, show(x.errors) + JSON.stringify([a, b]));
        // 縦中横が複数あっても、重ねた数字は透明にした数字の場所の真ん中に来る
        const tc = vd({ valign: va, tcy: true }); tc.product.p = "10月31日まで";
        x = await vgo(tc);
        const off = await x.page.evaluate(() => {
          const t = [...document.querySelectorAll("#縦 text")].find((t) => t.querySelector('[data-tcy="1"]') && !/_(縁|影)/.test(t.id)), draws = [...document.querySelectorAll('#縦 [data-tcy-draw="1"]')], out = [];
          let at = 0, di = 0;
          for (const s of t.querySelectorAll("tspan")) { const n = s.textContent.length; if (s.dataset.tcy) { const r0 = t.getExtentOfChar(at), r1 = t.getExtentOfChar(at + n - 1); out.push(+draws[di++].getAttribute("y") - (r0.y + r1.y + r1.height) / 2); } at += n; }
          return out;
        });
        await x.page.close();
        ok(off.length === 2 && off.every((v) => Math.abs(v) < 0.05), `複数の縦中横が列の中の場所とずれない（${va}）`, JSON.stringify(off));
      }
      // 名札は枠の外に付け、小さい枠でも中の文字を隠さない
      {
        const sm = vd({}); sm.layers[0].elements[0] = { id: "小", type: "text", bind: "product.p", box: { x: 30, y: 60, w: 40, h: 4 }, font: "g", size: 9, color: "#111111" };
        x = await vgo(sm);
        const lab = await x.page.evaluate(() => { drawOverlay(document.querySelector("svg"), { labels: true, grid: false }); const t = [...document.querySelectorAll("#__overlay text")].find((t) => t.textContent === "小"); const r = t.previousElementSibling.getBBox(); return [r.y, r.y + r.height]; });
        await x.page.close();
        ok(lab[1] <= 60 + 0.01 || lab[0] >= 64 - 0.01, "名札は枠の外に付き、小さい枠の文字を隠さない", JSON.stringify(lab));
      }
      {
        // 置き場所の決め方：枠の外が全部ふさがっていても枠の中には付けない（枠の中に付いて自身の文字を隠していた。キャンペーン名の要素）
        const pg = await browser.newPage();
        await pg.addScriptTag({ path: join(ROOT, "components", "engine.js") });
        const spots = await pg.evaluate(() => {
          const S = drawOverlay.spot, b = { x: 10, y: 2, width: 50, height: 20 };
          return {
            // 上は紙の外、下はほかの文字の枠 → 下（ほかの文字には重なるが、自身の文字は隠さない）
            blocked: S(b, 20, 4.5, 210, 297, [], [b, { x: 0, y: 22, width: 210, height: 10 }]),
            // 上はほかの名札、下はほかの文字 → 文字を隠さない上を選ぶ
            prefer: S({ x: 10, y: 50, width: 50, height: 20 }, 20, 4.5, 210, 297, [{ x: 10, y: 45.5, width: 20, height: 4.5 }], [{ x: 0, y: 70, width: 210, height: 10 }]),
            // 紙面の上下いっぱいの要素だけ、枠の中に付ける
            full: S({ x: 10, y: 0, width: 50, height: 297 }, 20, 4.5, 210, 297, [], []),
          };
        });
        await pg.close();
        const outside = (r, y0, y1) => r.y + r.height <= y0 + 0.01 || r.y >= y1 - 0.01;
        ok(outside(spots.blocked, 2, 22), "名札は、外の置き場所がふさがっていても自身の枠の中に入らない", JSON.stringify(spots.blocked));
        ok(spots.prefer.y < 50, "名札は、ほかの名札と重なっても文字を隠さないほうに付く", JSON.stringify(spots.prefer));
        ok(spots.full.y === 0, "紙面の上下いっぱいの要素は、名札を枠の中に付ける", JSON.stringify(spots.full));
      }
    }
    const tpl = base();
    ok(!(await (async () => { const { assets } = loadAssets(TMP, tpl); const x = await renderDesign(browser, TMP, tpl, assets); try { return await principleWarnings(x.page, tpl, x.elements, x.W, x.H); } finally { await x.page.close(); } })()).length, "型（自由構成でない作品）は原則を測らない");
  }
  {
    // 承認した文言（価格・注意書きなど）を opacity・clip で見えなくすると止める。同じ文言を2つに分けて見せる作りは、合わせて見えていれば通す
    const hide = (f) => { const d = base(); for (const e of d.layers.flatMap((l) => l.elements).filter((e) => /^product\.(price|notes)$/.test(e.bind))) f(e); return d; };
    const about = (list, re) => ["価格表示", "注意書き文"].every((id) => list.some((w) => w.id === id && re.test(w.msg)));
    r = await run(hide((e) => (e.opacity = 0)));
    ok(about(r.errors, /透明で見えません/), "価格・注意書きを opacity 0 にするとエラー", show(r.errors));
    r = await run(hide((e) => (e.opacity = 0.3)));
    ok(about(r.warnings, /かなり薄く/) && !r.errors.some((w) => /透明/.test(w.msg)), "opacity が薄い（0.4 未満）と注意", show(r.warnings));
    r = await run(hide((e) => (e.clip = { x: 0, y: 0, w: 0.1, h: 0.1 })));
    ok(about(r.errors, /すべて隠れています/), "clip で文字がすべて隠れるとエラー", show(r.errors));
    r = await run(hide((e) => (e.clip = { x: 0, y: 0, w: 210, h: e.box.y + e.box.h / 2 })));
    ok(about(r.warnings, /一部が隠れています/), "clip で文字の一部が隠れると注意", show(r.warnings));
    const split = base(), els = split.layers[0].elements, note = split.layers.flatMap((l) => l.elements).find((e) => e.bind === "product.notes"), cut = note.box.y + note.box.h / 2;
    note.clip = { x: 0, y: 0, w: 210, h: cut };
    els.unshift({ ...structuredClone(note), id: "注意書き文（下）", color: "#C0392B", clip: { x: 0, y: cut, w: 210, h: 297 - cut } });
    r = await run(split);
    ok(!r.errors.concat(r.warnings).some((w) => /注意書き文/.test(w.id) && /clip/.test(w.msg)), "同じ文言を clip で上下に分けた2つの要素は、合わせて見えていれば通す", show(r.warnings));
    // くり抜き（panel＋knockout）の文字：中の文字を透明にするのは見せ方なので通す。要素ごと透明・切り抜きで隠すのは止める
    const knock = (extra) => { const d = base(); d.layers[0].elements.unshift({ id: "抜き文字", type: "text", bind: "product.catch", box: { x: 20, y: 110, w: 170, h: 40 }, font: "catch", size: 40, color: "#FFFFFF", panel: { fill: "#D72D2D", radius: 2 }, knockout: true, allowOverlap: true, ...extra }); return d; };
    const onKnock = (list, re) => list.some((w) => w.id === "抜き文字" && re.test(w.msg));
    r = await run(knock({}));
    ok(!onKnock(r.errors.concat(r.warnings), /透明|薄く|clip/), "くり抜きの文字は、中の文字が透明でも見えなくする検査に掛からない", show(r.errors.concat(r.warnings)));
    r = await run(knock({ opacity: 0 }));
    ok(onKnock(r.errors, /透明で見えません/), "くり抜きの文字も、要素ごと opacity 0 にするとエラー", show(r.errors));
    r = await run(knock({ clip: { x: 0, y: 0, w: 0.1, h: 0.1 } }));
    ok(onKnock(r.errors, /すべて隠れています/), "くり抜きの文字も、clip ですべて隠すとエラー", show(r.errors));
  }

  console.log("手描き風の部品（sketch）");
  {
    const withSketch = (extra) => {
      const d = base();
      d.layers[0].elements.push(
        { id: "zz_四角", type: "rect", box: { x: 20, y: 120, w: 60, h: 30 }, radius: 4, fill: "#7FB3C8", sketch: { preset: "crosshatch", outline: "#2E2822", hatch: "#4E8AA3" } },
        { id: "zz_丸", type: "circle", cx: 150, cy: 140, r: 15, fill: "none", stroke: "#D8341F", strokeWidth: 1, sketch: "marker" },
        { id: "zz_矢印", type: "arrow", box: { x: 90, y: 125, w: 30, h: 20 }, fill: "#F2C14E", sketch: "pencil-soft" },
        ...extra);
      return d;
    };
    const r1 = await run(withSketch([]));
    ok(!r1.errors.length && (r1.svg.match(/data-sketch="1"/g) || []).length === 3, "rect・circle・arrow に sketch を付けると、手描きの線で描き直す", show(r1.errors));
    ok(/<rect[^>]*fill="#7FB3C8"/.test(r1.svg) && /clip-path="url\(#sk_1\)"/.test(r1.svg), "正確な形の塗りは残し、hatch の斜線は形で切り抜く");
    ok(r1.svg === (await run(withSketch([]))).svg, "同じ design.json なら、手描きの線も毎回同じ");
    ok(!/\d\.\d{3,}/.test(r1.svg.match(/<g data-sketch="1">[\s\S]*?<\/g>/)[0]), "手描きの線の座標は丸める");
    const d99 = withSketch([]);
    d99.layers[0].elements.find((e) => e.id === "zz_丸").sketch = { preset: "marker", seed: 99 };
    const seeded = await run(d99);
    ok(seeded.svg !== r1.svg, "sketch の seed を変えると、線の形が変わる");
    const dw = withSketch([]);
    dw.layers[0].elements.find((e) => e.id === "zz_丸").sketch = { preset: "marker", strokeWidth: 3 };
    const wide = await run(dw), ring = wide.svg.match(/<g id="zz_丸"[\s\S]*?<\/g><\/g>/)?.[0] ?? "";
    ok(/stroke-width="3"/.test(ring) && !/stroke-width="1"/.test(ring), "sketch に直接書いた strokeWidth は、元の形の線の太さより強い", ring.slice(0, 160));
    const bad = await run(withSketch([{ id: "zz_文字", type: "text", text: "テスト", box: { x: 20, y: 160, w: 60, h: 10 }, font: Object.keys(base().fonts)[0], size: 12, color: "#000000", sketch: "marker" }]));
    ok(has(bad.errors, /台紙（panel）にだけ使えます/), "panel のない文字に sketch を付けるとエラー", show(bad.errors));
    const bad2 = await run(withSketch([{ id: "zz_帯", type: "rect", box: { x: 20, y: 160, w: 60, h: 10 }, fill: "#000000", sketch: "nope" }]));
    ok(has(bad2.errors, /ひな形「nope」がありません/), "知らないひな形の sketch はエラー", show(bad2.errors));
    const panel = await run(withSketch([{ id: "zz_台紙つき", type: "text", text: "テスト", box: { x: 20, y: 160, w: 60, h: 10 }, font: Object.keys(base().fonts)[0], size: 12, color: "#000000", panel: { fill: "#FFFFFF" }, sketch: { preset: "pencil-soft", outline: "#2E2822" } }]));
    ok(!panel.errors.length && (panel.svg.match(/data-sketch="1"/g) || []).length === 4, "文字の台紙（panel）にも sketch を付けられる（文字は描き直さない）", show(panel.errors));
  }

  for (const amount of [-1980, "abc", 0, 19.8]) {
    const d = base(); d.product.price.amount = amount;
    r = await run(d);
    ok(has(r.errors, /価格/) && !r.svg.replace(/data:[^"]+/g, "").includes("NaN"), `価格 ${JSON.stringify(amount)} はエラー`, show(r.errors));
  }
  { const d = base(); delete d.product.price.taxIncluded; r = await run(d); ok(has(r.errors, /taxIncluded/), "税込・税抜の指定がなければエラー", show(r.errors)); }

  for (const key of ["features", "notes"]) {
    const d = base(); d.product[key] = [];
    r = await run(d);
    ok(has(r.errors, new RegExp(`product\\.${key}.*空`)), `${key} が空の一覧ならエラー`, show(r.errors));
  }
  { const d = base(); d.product.catch = "  "; r = await run(d); ok(has(r.errors, /product\.catch.*空/), "空白だけのキャッチはエラー", show(r.errors)); }
  {
    const d = base(); d.layers.flatMap((l) => l.elements).find((e) => e.type === "list").items = [];
    r = await run(d);
    ok(has(r.errors, /直接書いた items が空/), "一覧の要素に items: [] を書いて特徴を消すとエラー", show(r.errors));
  }

  {
    const d = base(); d.rules = { minTextPt: 12 };
    r = await run(d);
    ok(has(r.errors, /小さすぎ/), "取引先の最小12ptより小さい文字（販売元 9pt など）はエラー", show(r.errors));
    const d2 = base(); d2.layers[0].elements[0].size = 5; d2.layers[0].elements[0].minSize = 3;
    r = await run(d2);
    ok(has(r.errors, /小さすぎ/), "最初から5ptで指定した文字はエラー（最小7pt）", show(r.errors));
  }

  {
    const d = base(); d.rules = { ngWords: ["最強"] };
    d.layers[0].elements.unshift({ id: "手描き", type: "custom", svg: '<text x="20" y="150" font-size="6">最強の一枚</text>' });
    r = await run(d);
    ok(has(r.errors, /使えない言葉「最強」/), "custom の中の文字も取引先の使えない言葉で止める", show(r.errors));
  }

  {
    const d = base(); d.images.product = join(TMP, "product_photo.png"); writeFileSync(d.images.product, makePng(60, 40, (x) => (x < 30 ? [200, 30, 30, 255] : [245, 245, 245, 255])));
    r = await run(d);
    ok(!has(r.errors, /見つかりません/) && /<image[^>]+data:image\/png/.test(r.svg), "商品画像に写真（PNG）を渡すと写真として置かれる", show(r.errors));
  }

  {
    const evil = join(TMP, "evil.svg");
    writeFileSync(evil, '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><rect width="10" height="10" fill="#f00" onload="window.__pwned=1"/><image href="https://example.com/x.png" width="5" height="5"/><script>window.__pwned=2</script></svg>');
    const d = base(); d.images.companyLogo = evil;
    const { assets } = loadAssets(TMP, d);
    const rr = await renderDesign(browser, TMP, d, assets);
    const pwned = await rr.page.evaluate(() => window.__pwned);
    await rr.page.close();
    ok(has(rr.errors, /動きを付ける命令/) && has(rr.errors, /外のファイル/) && has(rr.errors, /<script>/), "SVG の on〜・外部参照・script はエラー", show(rr.errors));
    ok(!pwned && !/onload|example\.com|<script/.test(rr.svg), "取り除いた命令は動かず、出力にも残らない", `pwned=${pwned}`);
  }

  {
    // 色の初期値（data-roles）に外部参照を入れても、色を当てた後の検査で止める
    const evil = join(TMP, "evil_color.svg");
    writeFileSync(evil, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" data-roles='{"本体":{"default":"url(file:///etc/passwd#paint)","fixed":true}}'><rect width="10" height="10" data-fill="本体"/></svg>`);
    const d = base(); d.images.companyLogo = evil;
    r = await run(d);
    ok(has(r.errors, /色でない値/) && !/file:/.test(r.svg), "イラストの色に url(file:…) を入れるとエラーになり、出力に残らない", show(r.errors));
    const d2 = base(); d2.colors.main = "url(https://example.com/x.svg#p)";
    r = await run(d2);
    ok(has(r.errors, /色「main」/), "作品の colors に色でない値があればエラー", show(r.errors));
    for (const bad of ["#12345", "notacolor"]) {
      const d3 = base(); d3.colors.main = bad;
      r = await run(d3);
      ok(has(r.errors, /色「main」/), `作品の colors に無効な色 ${bad} があればエラー`, show(r.errors));
    }
  }

  console.log("写真の見せ方（image の fit・focus・frame・outline・shadow）");
  {
    // 切り抜き商品（背景が透明・中に縦長の四角）と、背景のある写真（左が赤・右が青）
    writeFileSync(join(TMP, "cut.png"), makePng(400, 600, (x, y) => (x > 120 && x < 280 && y > 60 && y < 540 ? [40, 160, 220, 255] : [0, 0, 0, 0])));
    writeFileSync(join(TMP, "photo.png"), makePng(1200, 600, (x) => (x < 600 ? [220, 40, 40, 255] : [40, 60, 220, 255])));
    writeFileSync(join(TMP, "tiny.png"), makePng(40, 20, () => [120, 120, 120, 255]));
    const withPhotos = (els) => { const d = base(); Object.assign(d.images, { cut: join(TMP, "cut.png"), photo: join(TMP, "photo.png"), tiny: join(TMP, "tiny.png") }); d.layers[0].elements.unshift(...els.map((e) => ({ allowOverlap: true, ...e }))); return d; };
    const elOf = (r, id) => r.elements.find((x) => x.id === id);
    const near = (a, b) => Math.abs(a - b) < 0.05;

    r = await run(withPhotos([{ id: "写真A", type: "image", src: "photo", box: { x: 20, y: 120, w: 60, h: 40 } }, { id: "写真B", type: "image", src: "photo", box: { x: 100, y: 120, w: 30, h: 20 } }]));
    const piece = readFileSync(join(TMP, "photo.png")).toString("base64").slice(-80, -20);   // この写真だけにある並び
    ok(!r.errors.length && r.svg.split(piece).length - 1 === 1 && (r.svg.match(/<use /g) || []).length >= 2 && !/ href="data:/.test(r.svg), "同じ写真を2回使っても、元の画像は1回だけ埋め込む（xlink:href だけ）", show(r.errors));
    const A = elOf(r, "写真A");
    ok(near(A.x, 20) && near(A.w, 60) && near(A.y, 125) && near(A.h, 30), "指定がなければ今までどおり縦横比を保って枠に収める（範囲は写真の四角）", JSON.stringify(A));

    r = await run(withPhotos([{ id: "丸", type: "image", src: "photo", box: { x: 20, y: 120, w: 40, h: 40 }, fit: "cover", frame: "circle" }]));
    const R = elOf(r, "丸");
    ok(!r.errors.length && near(R.x, 20) && near(R.w, 40) && /clipPath[^>]*><path d="M0\.5,0 A/.test(r.svg), "cover＋frame の範囲（検査・名札）は枠。はみ出した写真では数えない", JSON.stringify(R));
    const vb = await diffBrowser();
    try {
      const shotOf = async (focus) => { const d = withPhotos([{ id: "寄せ", type: "image", src: "photo", box: { x: 20, y: 120, w: 40, h: 40 }, fit: "cover", focus }]); return (await shootPng(vb, d, loadAssets(TMP, d).assets, { width: 400, tmp: join(TMP, "render") })).png; };
      ok((await diffPng(vb, await shotOf([0, 0.5]), await shotOf([1, 0.5]))).changed, "focus で写真のどこを枠に合わせるかが変わる（左寄せ＝赤・右寄せ＝青）");
    } finally { await vb.close(); }

    for (const [bad, re, label] of [[{ fit: "fill" }, /fit は/, "fit"], [{ focus: [2, 0] }, /focus は/, "focus"], [{ frame: "star" }, /frame の形/, "frame"], [{ shadow: "soft" }, /shadow の type/, "shadow"]]) {
      r = await run(withPhotos([{ id: "誤り", type: "image", src: "photo", box: { x: 20, y: 120, w: 40, h: 40 }, ...bad }]));
      ok(has(r.errors, re), `${label} の書き間違いはエラー`, show(r.errors));
    }
    for (const frame of ["rect", "rounded", "circle", "arch", "blob", { shape: "blob", seed: 7 }, { shape: "rounded", radius: 2 }, { d: "M0,0 L1,0 L0.5,1 Z" }]) {
      r = await run(withPhotos([{ id: "形", type: "image", src: "photo", box: { x: 20, y: 120, w: 40, h: 30 }, fit: "cover", frame }]));
      ok(!r.errors.length && /clip-path="url\(#/.test(r.svg), `frame ${JSON.stringify(frame)} で切り抜ける`, show(r.errors));
    }

    // 重なりの検査：背景が透明な写真は、見えている中身（不透明な画素）に文字が乗ったときだけ注意する。傾けても同じ
    {
      const lay = (extra, text) => { const d = withPhotos([{ id: "切り抜き", type: "image", src: "cut", box: { x: 20, y: 200, w: 40, h: 60 }, ...extra }]); d.product.memo = "余白"; d.layers[0].elements.unshift({ id: "メモ", type: "text", bind: "product.memo", box: text, font: "catch", size: 9, color: "#111111" }); return d; };
      const onCut = (r) => r.warnings.some((w) => /^メモ/.test(w.id) && /「切り抜き」/.test(w.msg));
      // 写真は 40×60 の枠いっぱい。中身（不透明）は横 32〜48・縦 205〜255
      r = await run(lay({}, { x: 20.5, y: 230, w: 10, h: 8 }));
      ok(!onCut(r), "透明な余白に乗った文字は、写真との重なりを注意しない", show(r.warnings));
      r = await run(lay({}, { x: 33, y: 230, w: 14, h: 8 }));
      ok(onCut(r), "見えている中身に乗った文字は、今までどおり注意する", show(r.warnings));
      r = await run(lay({ rotate: 90 }, { x: 21, y: 226, w: 14, h: 8 }));
      ok(onCut(r), "傾けた写真でも、回った後の中身の位置で調べる（90度回すと中身が横に寝る）", show(r.warnings));
      r = await run(lay({ rotate: 90 }, { x: 37, y: 205, w: 6, h: 6 }));
      ok(!onCut(r), "傾けた写真の、回った後の透明な所に乗った文字は注意しない", show(r.warnings));
      // 生成スクリプトが作った全面の画像（紙の粒など質感の層）は、文字が乗っても注意しない
      const tex = (gen) => { const d = withPhotos([{ id: "質感", type: "image", src: "photo", box: { x: 0, y: 0, w: 210, h: 297 }, fit: "cover", allowOverlap: false, ...(gen ? { gen: { script: "source/generate.mjs" } } : {}) }]); d.product.memo = "質感"; d.layers[0].elements.push({ id: "メモ", type: "text", bind: "product.memo", box: { x: 30, y: 230, w: 30, h: 10 }, font: "catch", size: 12, color: "#111111" }); return d; };
      const onTex = (r) => r.warnings.some((w) => /「質感」/.test(w.msg));
      r = await run(tex(true));
      ok(!onTex(r), "生成スクリプトが作った全面の画像（質感の層）には、重なりの注意を出さない", show(r.warnings));
      r = await run(tex(false));
      ok(onTex(r), "生成でない全面の写真には、今までどおり重なりを注意する", show(r.warnings));
    }

    // フチ・影：画像（PNG）で作り、写真の後ろに置く。枠を動かすと一緒に動く
    const fx = (svg, part) => Number((svg.match(new RegExp(`<image x="([^"]+)"[^>]*data-part="${part}"`)) || [])[1]);
    const sticker = (x) => withPhotos([{ id: "商品", type: "image", src: "cut", box: { x, y: 120, w: 40, h: 60 }, outline: true, shadow: "drop" }]);
    r = await run(sticker(20));
    const r2 = await run(sticker(30));
    ok(!r.errors.length && !has(r.warnings, /透明ではない/) && /data-part="フチ"/.test(r.svg) && /data-part="影"/.test(r.svg) && !/<filter[^>]*_効果/.test(r.svg), "切り抜き商品の白フチと落ち影は画像で作る（SVG のフィルターは使わない）", show(r.warnings));
    ok(near(fx(r2.svg, "フチ") - fx(r.svg, "フチ"), 10) && near(fx(r2.svg, "影") - fx(r.svg, "影"), 10), "枠を動かすと、フチと影も同じだけ動く", `${fx(r.svg, "フチ")} → ${fx(r2.svg, "フチ")}`);
    r = await run(withPhotos([{ id: "四角い写真", type: "image", src: "photo", box: { x: 20, y: 120, w: 60, h: 30 }, outline: { color: "#FFFFFF", width: 2 } }]));
    ok(has(r.warnings, /背景が透明ではない/), "背景が透明でない写真に、切り抜きなしで白フチを付けると注意", show(r.warnings));
    r = await run(withPhotos([{ id: "写真カード", type: "image", src: "photo", box: { x: 20, y: 120, w: 60, h: 30 }, fit: "cover", frame: "rounded", outline: true }]));
    ok(!has(r.warnings, /透明ではない/) && /data-part="フチ"/.test(r.svg), "枠で切り抜いた写真のフチは、枠の形に付く（注意は出ない）", show(r.warnings));
    r = await run(withPhotos([{ id: "足元", type: "image", src: "cut", box: { x: 20, y: 120, w: 40, h: 60 }, shadow: { type: "ground", opacity: 0.4 }, rotate: 10 }]));
    ok(!r.errors.length && /<ellipse [^>]*data-ground="1"[^>]*transform="rotate\(-10 /.test(r.svg) && /stop-opacity="0.4"/.test(r.svg), "足元の影は楕円のぼかしで、傾けても水平のまま", show(r.errors));
    const cy = Number((r.svg.match(/<ellipse cx="[^"]+" cy="([^"]+)"[^>]*data-ground/) || [])[1]);
    ok(cy > 170 && cy < 180, "足元の影は、透明な余白ではなく中身の下端に付く", `cy=${cy}（中身の下端は約 174mm）`);

    r = await run(withPhotos([{ id: "絵にフチ", type: "image", src: "product", box: { x: 20, y: 120, w: 40, h: 40 }, outline: true }]));
    ok(has(r.warnings, /写真（PNG・JPG・WebP）だけ/), "SVG の絵に fit・frame・outline・shadow を書くと、効かないことを注意する", show(r.warnings));
    r = await run(withPhotos([{ id: "粗い", type: "image", src: "tiny", box: { x: 20, y: 120, w: 40, h: 40 }, fit: "cover" }]));
    ok(has(r.warnings, /粗めです/), "cover で拡大した分も、解像度の注意に数える", show(r.warnings));
  }

  console.log("見出しの文字加工（多重フチ・立体・グラデーション・文字の中の写真・弧・くり抜き）");
  {
    writeFileSync(join(TMP, "wave.png"), makePng(300, 120, (x, y) => [20 + (x % 40), 90 + (y % 60), 160, 255]));
    const head = (extra, more = []) => { const d = base(); d.images.wave = join(TMP, "wave.png"); d.product.head = "大感謝祭"; d.layers[0].elements.unshift({ id: "見出し", type: "text", bind: "product.head", box: { x: 20, y: 110, w: 170, h: 40 }, font: "catch", size: 60, color: "#FFE14D", allowOverlap: true, ...extra }, ...more); return d; };
    const textOf = (svg, id) => (svg.match(new RegExp(`<g id="${id}"[\\s\\S]*?</g>\\s*(?=<g id=|</g>)`)) || [""])[0];
    r = await run(head({ outline: [{ width: 1.2, color: "#D72D2D" }, { width: 3, color: "#1E3A6B" }, { width: 2.2, color: "#FFFFFF" }] }));
    const ws = ["見出し_縁", "見出し_縁2", "見出し_縁3"].map((id) => Number((r.svg.match(new RegExp(`id="${id}"[^>]*>\\s*<tspan[^>]*stroke-width="([\\d.]+)"`)) || [])[1]));
    ok(!r.errors.length && ws[0] > ws[1] && ws[1] > ws[2] && /id="見出し_縁3"[^>]*>\s*<tspan[^>]*stroke="#D72D2D"/.test(r.svg), "outline を並べると、外側から太い順に多重フチを重ねる", JSON.stringify(ws));
    ok(!r.warnings.some((w) => w.id === "見出し" && /明るさの差/.test(w.msg)), "読みやすさは、文字にいちばん近い縁（内側）の色と比べる", show(r.warnings));
    r = await run(head({ extrude: { dx: 2, dy: 2, color: "#7A1B12", steps: 6 }, fill: { gradient: ["#FFD34E", "#D7262B"], angle: 90 } }));
    ok(!r.errors.length && (r.svg.match(/id="見出し_立体_\d+"/g) || []).length === 6 && ((id) => id && r.svg.includes(`fill="url(#${id})"`))((r.svg.match(/<linearGradient id="([\w-]+)"/) || [])[1]), "extrude は奥へ steps 段の立体、fill.gradient は文字のグラデーション", show(r.errors));
    r = await run(head({ fill: { image: "wave" }, outline: { width: 1, color: "#1E3A6B" } }));
    ok(!r.errors.length && /data-part="写真の塗り"/.test(r.svg) && /<clipPath id="[\w-]+" clipPathUnits="userSpaceOnUse"><path d="M[^"]+" fill="#000000" transform="translate\(/.test(r.svg) && /fill-opacity="0"[^>]*>大感謝祭|>大感謝祭</.test(r.svg), "fill.image は文字の輪郭（パス）で写真を切り抜き、文字そのものは透明にして残す（検索・承認の照合のため）", show(r.warnings));
    ok(!/letter-spacing="[^"]*" data-tsume/.test(textOf(r.svg, "見出し")), "文字の中に写真を入れる見出しは、詰め（palt）を使わない（輪郭と位置をそろえる）");
    r = await run(head({ fill: { image: "wave" } }));
    ok(has(r.warnings, /outline（縁取り）を付けて/), "文字の中に写真で、縁取りがないと注意", show(r.warnings));
    r = await run(head({ fill: { image: "nothing" }, outline: { width: 1, color: "#FFFFFF" } }));
    ok(has(r.errors, /文字の中に入れる写真「nothing」/), "fill.image の写真がないとエラー", show(r.errors));
    r = await run(head({ arc: 0.15, outline: { width: 1, color: "#FFFFFF" } }));
    const rot = (r.svg.match(/id="見出し"[^>]*rotate="([^"]+)"/) || [, ""])[1].split(" ").map(Number);
    ok(!r.errors.length && rot.length === 4 && rot[0] < 0 && rot[3] > 0 && Math.abs(rot[0] + rot[3]) < 0.01 && /id="見出し_縁"[^>]*rotate=/.test(r.svg), "arc は1文字ずつ弧に沿って傾け（左右対称）、縁も同じに並べる", rot.join(" "));
    r = await run(head({ knockout: { behind: "#333333" }, panel: { fill: "#FFFFFF", pad: 2 } }));
    ok(!r.errors.length && /<mask id="([\w-]+)"><rect[^>]*fill="#FFFFFF"\/>(<path [^>]*fill="#000000"[^>]*\/>){4}<\/mask>[\s\S]*<rect [^>]*mask="url\(#\1\)"|<rect [^>]*mask="url\(#([\w-]+)\)"[\s\S]*<mask id="\3"><rect[^>]*fill="#FFFFFF"\/>(<path [^>]*fill="#000000"[^>]*\/>){4}<\/mask>/.test(r.svg), "knockout は台紙（panel）から文字の輪郭を抜く（mask は初期の単位）", show(r.errors));
    ok(!r.warnings.some((w) => w.id === "見出し" && /明るさの差/.test(w.msg)), "くり抜きの読みやすさは、台紙の色と behind（抜けて見える色）で比べる", show(r.warnings));
    r = await run(head({ knockout: { behind: "#F5F5F5" }, panel: { fill: "#FFFFFF", pad: 2 } }));
    ok(r.warnings.some((w) => w.id === "見出し" && /明るさの差/.test(w.msg)), "くり抜きで台紙と抜けて見える色が近いと注意", show(r.warnings));
    r = await run(head({ knockout: true }));
    ok(has(r.errors, /knockout（くり抜き）は panel/), "knockout は panel がないとエラー", show(r.errors));
    const need = glyphNeeds(head({ fill: { image: "wave" } })), g2 = await glyphsFor(head({ fill: { image: "wave" } })), fam = [...need.keys()][0];
    ok(need.size === 1 && [...need.get(fam)].join("") === "大感謝祭" && Object.keys(g2).length === 4 && Object.keys(g2).every((k) => k.startsWith(fam + "/")), "文字の形で切り抜く要素の文字だけ、書体から輪郭を取り出す", JSON.stringify([...need]));
  }

  console.log("自由構成の部品");
  {
    const d = base(), top = d.layers[0].elements;
    top.unshift({ id: "液体", type: "blobs", seed: 3, count: 6, colors: ["#FFD400", "#3FB6E8"], place: "edges" });
    top.unshift({ id: "傾き文字", type: "text", bind: "product.catch", box: { x: 120, y: 120, w: 60, h: 14 }, font: "catch", size: 20, color: "text", rotate: -12, allowOverlap: true });
    top.unshift({ id: "丸切り抜き", type: "illustration", src: "product", box: { x: 20, y: 120, w: 60, h: 40 }, clip: { cx: 50, cy: 140, r: 18 }, opacity: 0.9 });
    top.unshift({ id: "ぼかし影", type: "custom", svg: '<defs><filter id="bl"><feGaussianBlur stdDeviation="2"/></filter><radialGradient id="rg"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient></defs><ellipse cx="150" cy="200" rx="20" ry="4" fill="url(#rg)" filter="url(#bl)"/>' });
    r = await run(d);
    ok(!r.errors.length, "blobs・rotate・clip・opacity・filter・radialGradient が使える", show(r.errors));
    ok(/<path d="M[^"]+C[^"]+Z"/.test(r.svg) && /rotate\(-12 /.test(r.svg) && /clip-path="url\(#clip_1\)"/.test(r.svg), "出力に液体の形・傾き・切り抜きが入る");
    ok(/inkscape:groupmode="layer"/.test(r.svg), "層が Inkscape などでレイヤーとして開ける形で出る");
  }
  {
    const d = base();
    d.layers[0].elements.unshift({ id: "端の傾き", type: "text", bind: "product.catch", box: { x: 100, y: 8, w: 80, h: 14 }, font: "catch", size: 20, color: "text", rotate: 30, allowOverlap: true });
    r = await run(d);
    ok(has(r.errors, /紙の端から/) && r.errors.some((x) => x.id === "端の傾き"), "傾けて紙の端にかかった文字はエラー", show(r.errors));
  }
  {
    const d = base();
    d.layers[0].elements.unshift({ id: "直書き", type: "custom", svg: '<text x="100" y="150" font-size="8">キラリクロス</text>' });
    r = await run(d);
    ok(has(r.errors, /商品情報の文字「キラリクロス」/), "custom の中に商品名を直接書くとエラー", show(r.errors));
    const d2 = base();
    d2.layers[0].elements.unshift({ id: "外部画像", type: "custom", svg: '<filter id="x"><feImage href="https://example.com/a.png"/></filter>' });
    r = await run(d2);
    ok(has(r.errors, /<feImage>/), "外のファイルを読む feImage は使えない", show(r.errors));
  }
  {
    // 絵（illustration）の SVG の中の文字も、承認の照合に入らないのでエラー
    writeFileSync(join(TMP, "text_art.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#FF0000"/><text x="1" y="8" font-size="6">半額</text></svg>');
    const d = base(); d.images.文字の絵 = join(TMP, "text_art.svg");
    d.layers[0].elements.unshift({ id: "文字の絵", type: "illustration", src: "文字の絵", box: { x: 20, y: 120, w: 30, h: 30 } });
    r = await run(d);
    ok(r.errors.some((x) => x.id === "文字の絵" && /SVG の中に文字（<text>）/.test(x.msg)), "絵の SVG の中に文字があるとエラー（承認の照合に入らないため）", show(r.errors));
  }
  {
    // bind は product・store だけ（ほかの場所の文字は承認の控えに入らない）
    const d = base(); d.copy = { head: "全品90%OFF" };
    d.layers[0].elements.unshift({ id: "ほかの場所", type: "text", bind: "copy.head", box: { x: 20, y: 120, w: 80, h: 14 }, font: "catch", size: 20, color: "text", allowOverlap: true });
    r = await run(d);
    ok(r.errors.some((x) => x.id === "ほかの場所" && /product\.〜 か store\.〜/.test(x.msg)), "bind が product・store 以外を指すとエラー", show(r.errors));
  }
  {
    // ほかの要素の中の定義を参照する custom は、黙って描かれないので注意（△）。自分の中の定義なら注意しない
    const d = base();
    d.layers[0].elements.unshift({ id: "定義の要素", type: "custom", svg: '<defs><linearGradient id="g_共有"><stop offset="0" stop-color="#FF0000"/></linearGradient></defs><rect x="10" y="120" width="5" height="5" fill="url(#g_共有)"/>' },
      { id: "参照する要素", type: "custom", svg: '<rect x="20" y="120" width="5" height="5" fill="url(#g_共有)"/>' });
    r = await run(d);
    ok(r.warnings.some((x) => x.id === "参照する要素" && /中にない名前（g_共有）/.test(x.msg)) && !r.warnings.some((x) => x.id === "定義の要素" && /中にない名前/.test(x.msg)), "custom がほかの要素の中の定義を参照すると注意（自分の中の定義は注意しない）", show(r.warnings));
  }
  {
    // custom の中の文字は、商品情報でなくても、極小・紙の端でもエラー（text 部品の検査を通らないため）
    const d = base();
    d.layers[0].elements.unshift({ id: "端の極小", type: "custom", svg: '<text x="1" y="3" font-size="1">ちいさな文字</text>' });
    r = await run(d);
    ok(r.errors.some((x) => x.id === "端の極小" && /custom の中に文字/.test(x.msg)), "custom の中に文字を書くとエラー（極小・紙の端でもすり抜けない）", show(r.errors));
  }
  {
    // 中で同じ名前（g）のグラデーションを持つ赤・青の素材を並べても、それぞれの色のまま
    const grad = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/></svg>`;
    writeFileSync(join(TMP, "red.svg"), grad("#FF0000")); writeFileSync(join(TMP, "blue.svg"), grad("#0000FF"));
    const d = base(); Object.assign(d.images, { 赤: join(TMP, "red.svg"), 青: join(TMP, "blue.svg") });
    d.layers[0].elements.unshift(
      { id: "赤い絵", type: "illustration", src: "赤", box: { x: 20, y: 120, w: 30, h: 30 } },
      { id: "青い絵", type: "illustration", src: "青", box: { x: 60, y: 120, w: 30, h: 30 } },
      { id: "赤い custom", type: "custom", svg: '<defs><linearGradient id="g"><stop offset="0" stop-color="#FF0000"/></linearGradient></defs><rect x="100" y="120" width="10" height="10" fill="url(#g)"/>' });
    const { assets } = loadAssets(TMP, d);
    const rr = await renderDesign(browser, TMP, d, assets);
    const got = await rr.page.evaluate(() => Object.fromEntries(["赤い絵", "青い絵", "赤い custom"].map((id) => {
      const ref = document.getElementById(id).querySelector("rect").getAttribute("fill").match(/#([^)]+)/)[1];
      return [id, document.getElementById(ref)?.querySelector("stop").getAttribute("stop-color")];
    })));
    await rr.page.close();
    ok(got["赤い絵"] === "#FF0000" && got["青い絵"] === "#0000FF" && got["赤い custom"] === "#FF0000", "素材の中の同じ名前（id）がぶつからず、赤・青がそれぞれの色になる", JSON.stringify(got));
  }
  {
    const d = base(); d.images.product = "";
    r = await run(d);
    ok(!r.errors.length && has(r.warnings, /仮画像/) && r.svg.includes("仮画像（product）"), "画像がまだなければ仮画像を表示し、注意にとどめる", show(r.errors));
    const d2 = base(); d2.layers[0].elements.unshift({ id: "斜め切り抜き", type: "illustration", src: "compare", show: "after", box: { x: 20, y: 120, w: 80, h: 56 }, clip: { d: "M60,110 L110,110 L110,180 L40,180 Z" } });
    r = await run(d2);
    ok(!r.errors.length && /<clipPath id="clip_1"><path d="M60,110/.test(r.svg), "clip に path（d）を書くと、斜めの形で切り抜ける", show(r.errors));
  }

  {
    // 濃い色の塊の上に濃い文字を置くと、実際に描かれた色で「読みにくい」と気づく。台紙を付けると消える
    const mk = (panel) => {
      const d = base(), top = d.layers[0].elements;
      top.unshift({ id: "暗い文字", type: "text", bind: "product.catch", box: { x: 30, y: 120, w: 120, h: 18 }, font: "catch", size: 30, color: "#12304A", on: "background", allowOverlap: true, rotate: -6, ...(panel ? { panel: { fill: "#FFFFFF", radius: 3, shadow: true } } : {}) });
      top.push({ id: "暗い塊", type: "rect", box: { x: 25, y: 110, w: 130, h: 40 }, fill: "#1B2A3A" });
      return d;
    };
    r = await run(mk(false));
    ok(r.warnings.some((w) => w.id === "暗い文字" && /明るさの差が小さい所/.test(w.msg)), "背景の色（実際に描かれた色）が文字と近いと注意が出る", show(r.warnings));
    r = await run(mk(true));
    ok(!r.warnings.some((w) => w.id === "暗い文字" && /明るさの差/.test(w.msg)), "台紙（panel）を付けると注意が消える", show(r.warnings));
    ok(/<g id="暗い文字"[^>]*transform="rotate\(-6 [^>]*><rect[^>]+filter="url\(#__panel_shadow\)"/.test(r.svg), "台紙は文字と同じ要素の中にあり、一緒に傾く");
  }
  {
    // palt を持たない書体（Zen Old Mincho）の約物は文字間隔で詰める。SVG ファイルでは外し、書体が置き換わっても重ならない
    const d = base();
    d.fonts.catch = { family: "Zen Old Mincho", weight: 700 };
    d.product.catch = "重ねるたび、無垢な素肌へ";
    r = await run(d);
    const id = d.layers.flatMap((l) => l.elements).find((e) => e.bind === "product.catch").id;
    ok(r.svg.includes('data-tsume="1"'), "palt のない書体の約物は、確認画面・PDF 用に詰める");
    ok(!portableSvg(r.svg).includes("data-tsume"), "SVG ファイル用には約物の詰めを外す");
    const before = await fallbackOverlaps(browser, r.svg), after = await fallbackOverlaps(browser, portableSvg(r.svg));
    ok(before.some((w) => w.id === id && /「、無」/.test(w.msg)), "詰めたままの SVG は、書体が置き換わると重なると監査が気づく", show(before));
    ok(!after.some((w) => w.id === id), "詰めを外した SVG は、書体が置き換わっても重ならない", show(after));
  }

  console.log("新規制作の流れ（商品情報 → compose → approve → build → export）");
  {
    const dir = join(TMP, "work"), name = "_test_tmp/work", file = join(dir, "design.json");
    mkdirSync(dir, { recursive: true });
    const node = (args, allow = false) => {
      try { return { code: 0, out: execFileSync(process.execPath, [join(ROOT, "tools", args[0]), name, ...args.slice(1)], { cwd: ROOT, stdio: "pipe" }).toString() }; }
      catch (e) { if (!allow) throw e; return { code: e.status, out: e.stdout.toString() + e.stderr.toString() }; }
    };
    const save = (d) => writeFileSync(file, JSON.stringify(d, null, 2));
    const load = () => JSON.parse(readFileSync(file, "utf8"));
    // 商品情報だけを書いた段階（layers はまだない）。approve は止まらない
    save({ title: "work", format: A4, client: null, product: structuredClone(src.product), store: structuredClone(src.store), images: src.images });
    let x = node(["approve.mjs"], true);
    ok(x.code === 0, "組み立て前（layers なし）でも approve が止まらない", x.out.trim());
    node(["compose.mjs", "sale", "features-3"]);
    x = node(["export.mjs"], true);
    ok(x.code !== 0 && /承認した文言・価格と違う/.test(x.out), "compose で増えた固定の文字（番号）は、approve し直すまで書き出さない", x.out.trim());
    node(["approve.mjs"]);
    x = node(["build.mjs"], true);
    ok(x.code === 0, "compose の後に approve すれば build が通る", x.out.trim());
    { const d0 = load(); const keep = d0.images.product; d0.images.product = ""; save(d0);
      const y = node(["export.mjs"], true);
      ok(y.code !== 0 && /仮画像/.test(y.out), "仮画像のままでは書き出さない", y.out.trim());
      d0.images.product = keep; save(d0); }

    let d = load(); d.product.price.amount = 2980; save(d);
    x = node(["build.mjs"], true);
    ok(x.code !== 0 && /承認した文言・価格と違います：product\.price\.amount：1980 → 2980/.test(x.out), "承認後に価格が変わると build がエラー", x.out.trim());
    x = node(["export.mjs"], true);
    ok(x.code !== 0, "承認後に価格が変わると書き出さない", x.out.trim());

    d.product.price.amount = 1980;
    d.layers.flatMap((l) => l.elements).find((e) => e.bind === "product.name").text = "未承認の商品名";
    save(d);
    x = node(["export.mjs"], true);
    ok(x.code !== 0 && /elements\..*未承認の商品名/.test(x.out), "要素の text で商品名を上書きしても、承認と違えば書き出さない", x.out.trim());

    const els = () => d.layers.flatMap((l) => l.elements), reset = () => { d = load(); for (const e of els()) { if (e.id === "商品名") delete e.text; delete e.items; delete e.joiner; } save(d); };
    reset();
    els().find((e) => e.bind === "product.features.0").items = []; save(d);
    x = node(["export.mjs"], true);
    ok(x.code !== 0 && /elements\..*items.*"\[\]"/.test(x.out), "要素に items: [] を足して特徴を消しても、承認と違えば書き出さない", x.out.trim());
    reset();
    els().find((e) => Array.isArray(d.product[e.bind?.split(".")[1]])).joiner = "未承認の文言"; save(d);
    x = node(["export.mjs"], true);
    ok(x.code !== 0 && /elements\..*joiner.*未承認の文言/.test(x.out), "一覧のつなぎ方（joiner）に文言を入れても、承認と違えば書き出さない", x.out.trim());
    reset();
    els().find((e) => e.bind === "product.name").bind = "product.catch"; save(d);
    x = node(["export.mjs"], true);
    ok(x.code !== 0 && /elements\.商品名\.bind："product\.name" → "product\.catch"/.test(x.out), "商品名の参照先（bind）を付け替えたら書き出さない", x.out.trim());

    // build の後に商品名を変え、確かめて承認し直してから書き出す。SVG も PDF と同じ新しい内容になる
    d = load(); els().find((e) => e.bind === "product.catch" && e.id === "商品名").bind = "product.name"; save(d);
    node(["build.mjs"]);
    d.product.name = "テスト用の新しい名前"; save(d);
    node(["approve.mjs"]); node(["export.mjs"]);
    const svg = readFileSync(join(dir, "export", readdirSync(join(dir, "export")).find((f) => f.endsWith(".svg"))), "utf8");
    ok(svg.includes("テスト用の新しい名前"), "書き出した SVG は書き出し時の内容（前の design.svg ではない）");
  }

  console.log("アート作品（new_work --intent art → approve → build → zoom → export）");
  {
    // new_work は直下の README を変えない（作品一覧は works_index）。念のため元に戻す。作品フォルダも消す
    const art = "zz_test_art", promo = "zz_test_promo", readme = join(ROOT, "README.md");
    const keep = existsSync(readme) ? readFileSync(readme, "utf8") : null;
    const hadComplete = existsSync(join(ROOT, "complete"));   // complete.mjs の試験で作る。もともとなければ消す
    const tool = (args, allow = false) => {
      try { return { code: 0, out: execFileSync(process.execPath, [join(ROOT, "tools", args[0]), ...args.slice(1)], { cwd: ROOT, stdio: "pipe" }).toString() }; }
      catch (e) { if (!allow) throw e; return { code: e.status, out: e.stdout.toString() + e.stderr.toString() }; }
    };
    try {
      const dir = join(ROOT, art), file = join(dir, "design.json");
      tool(["new_work.mjs", art, "A4-landscape", "--intent", "art"]);
      let d = JSON.parse(readFileSync(file, "utf8"));
      ok(JSON.stringify([d.product, d.store, d.images]) === "[{},{},{}]" && d.design?.intent === "art", "アートの初期化では商品・店・素材が空で、design.intent が art", JSON.stringify(d));
      ok(!readdirSync(join(dir, "assets")).length, "アートの初期化ではロゴをコピーしない", readdirSync(join(dir, "assets")).join("・"));
      const wr = readFileSync(join(dir, "README.md"), "utf8");
      ok(/■ 一枚の仕組み/.test(wr) && /■ 難所/.test(wr) && /■ 作風の手がかり/.test(wr) && !/sample_store_logo/.test(wr), "作品 README の注文書欄にアート用のひな形が入り、ロゴの行がない");
      const cat = (kind) => tool(["catalog.mjs", kind]).out.trim().split("\n").map((l) => l.split("｜")[0]);
      for (const kind of ["techniques", "artstyles", "kvpatterns"]) {
        const ids = cat(kind);
        ok(ids.length && new Set(ids).size === ids.length, `catalog ${kind} の id が重複しない`, ids.join("・"));
        const one = tool(["catalog.mjs", kind, ids.at(-1)]).out;
        ok(/作り方：/.test(one) && /注意：/.test(one), `catalog ${kind} <id> で作り方と注意が出る`, one.trim());
      }
      ok(keep === null || readFileSync(readme, "utf8") === keep, "new_work は直下 README を変えない");
      const today = new Date().toLocaleDateString("sv-SE");
      ok(new RegExp(`^# ${art} —`, "m").test(wr) && wr.includes("| 状態 | 注文書確認中 |") && wr.includes(`| 作成日 | ${today} |`), "new_work は作品 README に作品名・状態（注文書確認中）・作成日を入れる", wr.slice(0, 600));
      ok(/\| 形式 \| A4横（フリップ）（A4-landscape） \|/.test(wr), "new_work は作品 README の形式の欄を埋める", wr.slice(0, 900));
      ok(!readmeBlanks(dir).length, "注文書確認中の作品は、README の上の表が空でも注意しない");
      writeFileSync(join(dir, "README.md"), wr.replace("| 状態 | 注文書確認中 |", "| 状態 | 作成中 |"));
      ok(JSON.stringify(readmeBlanks(dir)) === JSON.stringify(["題", "用途・置く場所", "取引先の基準", "ユーザー"]), "作成中になっても README の上の表がひな形のままなら、空の欄を挙げる", JSON.stringify(readmeBlanks(dir)));
      writeFileSync(join(dir, "README.md"), wr);

      // 文字なし・画像なしの作品として組み、approve・build・zoom・export まで通す
      Object.assign(d, { colors: { paper: "#F3EFE5", ink: "#1D2B36" }, fonts: {}, layers: [
        { id: "絵", elements: [{ id: "円の列", type: "custom", svg: Array.from({ length: 12 }, (_, i) => `<circle cx="${30 + i * 20}" cy="105" r="${2 + i}" fill="#1D2B36"/>`).join("") }] },
        { id: "背景", elements: [{ id: "紙", type: "rect", box: "full", fill: "paper" }] },
      ] });
      writeFileSync(file, JSON.stringify(d, null, 2));
      tool(["approve.mjs", art]);
      let x = tool(["build.mjs", art], true);
      ok(x.code === 0 && !/pattern/.test(x.out), "文字なし・画像なしのアートは build が通る", x.out.trim());
      ok(Array.isArray(d.design.methods) && /design\.methods/.test(x.out), "描き方（design.methods）が未記録のアートは注意（△）が出る", x.out.trim());
      const ih = readFileSync(join(dir, "index.html"), "utf8");
      ok(ih.includes('href="../works_index.html"') && ih.includes("一覧に戻る") && /data-z="1"[^>]*>原寸/.test(ih) && ih.includes('href="review/preview.png"') && /\(297 \* z\) \+ "mm"/.test(ih), "確認画面に「一覧に戻る」・拡大（原寸は mm）・確認画像へのリンクがある");
      const png = readFileSync(join(dir, "review", "thumbnail.png"));
      ok(png.readUInt32BE(16) === 600, "build で横 600px の縮小画像（thumbnail.png）ができる", `横 ${png.readUInt32BE(16)}px`);

      x = tool(["zoom.mjs", art, "20", "80", "60", "40"], true);
      const zp = join(dir, "review", "zoom_20_80.png");
      ok(x.code === 0 && existsSync(zp) && readFileSync(zp).readUInt32BE(16) === Math.round((60 / 25.4) * 400), "zoom.mjs は指定の範囲を 400dpi で描き直す", x.out.trim());
      x = tool(["zoom.mjs", art, "250", "180", "60", "40"], true);
      ok(x.code !== 0 && /紙面の外/.test(x.out), "zoom.mjs で紙面の外にはみ出す範囲はエラー", x.out.trim());

      x = tool(["export.mjs", art], true);
      ok(x.code === 0 && readdirSync(join(dir, "export")).some((f) => f.endsWith(".pdf")), "文字なし・画像なしのアートは書き出せる", x.out.trim());

      // 素材なしの流れ：下絵（assets/draft/）→ generate（gen.figure）→ build → approve → export。書き出しに下絵は入らない
      {
        mkdirSync(join(dir, "assets", "draft"), { recursive: true });
        copyFileSync(join(TMP, "figure.png"), join(dir, "assets", "draft", "figure.png"));   // 「下絵から人物」の試験で作った塗り分け図
        mkdirSync(join(dir, "source"), { recursive: true });
        writeFileSync(join(dir, "source", "generate.mjs"), `export default ({ gen }) => { const fig = gen.figure("assets/draft/figure.png", { x: 150, y: 20, w: 170, h: 170 }); return { "人物": gen.el("path", { d: gen.geo.d(fig.silhouette), fill: "#1D2B36" }) }; };\n`);
        const dd = JSON.parse(readFileSync(file, "utf8")); dd.layers[0].elements.push({ id: "人物", type: "custom", svg: "" }); writeFileSync(file, JSON.stringify(dd, null, 2));
        x = tool(["generate.mjs", art, "--build"], true);
        ok(x.code === 0 && /作り直しました：人物/.test(x.out), "下絵から generate --build で人物を作り、組み立てまで通る", x.out.trim());
        tool(["approve.mjs", art]);
        x = tool(["export.mjs", art], true);
        const ex = readFileSync(join(dir, "export", `${art}.svg`), "utf8");
        ok(x.code === 0 && /<path d="M[^"]{200,}" fill="#1D2B36"/.test(ex) && !/draft|base64/.test(ex), "下絵から作った人物は書き出せ、書き出した SVG に下絵（画像）は入らない", x.out.trim());
        const dp = JSON.parse(readFileSync(file, "utf8")); dp.images = { 下絵: "assets/draft/figure.png" }; dp.layers[0].elements.push({ id: "下絵の写真", type: "image", src: "下絵", box: { x: 10, y: 10, w: 40, h: 40 } }); writeFileSync(file, JSON.stringify(dp, null, 2));
        x = tool(["export.mjs", art], true);
        ok(x.code !== 0 && /下絵/.test(x.out), "下絵を紙面に置くと書き出さない", x.out.trim());
        writeFileSync(file, JSON.stringify(JSON.parse(readFileSync(file, "utf8"), (k, v) => (k === "images" ? {} : v)), null, 2));
        const dq = JSON.parse(readFileSync(file, "utf8")); dq.layers[0].elements = dq.layers[0].elements.filter((e) => e.id !== "下絵の写真"); writeFileSync(file, JSON.stringify(dq, null, 2));
      }

      // 面付け（format.imposition）：A5 の印刷用だけ。条件が合わなければ何も書き出さずに止める。A5 縦は A4 横に2枚並べる
      {
        const d0 = readFileSync(file, "utf8"), fm = (f) => { const dd = JSON.parse(d0); dd.format = f; writeFileSync(file, JSON.stringify(dd, null, 2)); };
        rmSync(join(dir, "export"), { recursive: true, force: true });
        fm({ size: "A4", orientation: "landscape", imposition: "A4-2up" });
        x = tool(["export.mjs", art], true);
        ok(x.code !== 0 && /面付け/.test(x.out) && !existsSync(join(dir, "export")), "A5 でない作品の面付けはエラーで、何も書き出さない", x.out.trim());
        fm({ size: "A5", orientation: "portrait", imposition: "A4-3up" });
        x = tool(["export.mjs", art], true);
        ok(x.code !== 0 && /面付け/.test(x.out) && !existsSync(join(dir, "export")), "ない面付けの名前はエラーで、何も書き出さない", x.out.trim());
        fm({ size: "A5", orientation: "portrait", imposition: "A4-2up" });
        x = tool(["export.mjs", art], true);
        const two = join(dir, "export", `${art}_A5_A4面付け.pdf`), box = existsSync(two) && (readFileSync(two, "latin1").match(/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/) || []).slice(1).map(Number);
        ok(x.code === 0 && existsSync(join(dir, "export", `${art}_A5.pdf`)) && box && Math.abs(box[0] - 841.9) < 2 && Math.abs(box[1] - 595.3) < 2, "A5 縦の A4-2up は、A5 の PDF と A4 横の面付けの PDF を書き出す", `${x.out.trim()} ${JSON.stringify(box)}`);
        writeFileSync(file, d0);
        rmSync(join(dir, "export"), { recursive: true, force: true }); tool(["export.mjs", art]);
      }

      d.design.methods = ["scatter"];
      d.layers[0].elements.push({ id: "網目", type: "custom", svg: '<defs><pattern id="zz_dot" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#1D2B36"/></pattern></defs><rect x="150" y="40" width="60" height="60" fill="url(#zz_dot)"/>' });
      writeFileSync(file, JSON.stringify(d, null, 2));
      x = tool(["build.mjs", art], true);
      ok(x.code === 0 && /網目：模様（pattern）/.test(x.out), "custom に pattern があると注意（△）が出る（エラーにはしない）", x.out.trim());
      ok(!/design\.methods/.test(x.out), "描き方を記録すると、その注意は消える", x.out.trim());
      const maskSvg = (units) => `<defs><mask id="zz_m"${units}><rect width="297" height="210" fill="#FFF"/><circle cx="60" cy="100" r="20" fill="#000"/></mask></defs><rect x="20" y="60" width="100" height="80" fill="#1D2B36" mask="url(#zz_m)"/>`;
      ok(has(printWarnings(dir, { layers: [{ elements: [{ id: "穴", type: "custom", svg: maskSvg(' maskUnits="userSpaceOnUse" x="0" y="0" width="297" height="210"') }] }] }, {}), /maskUnits="userSpaceOnUse"/), "custom の mask に maskUnits=\"userSpaceOnUse\" があると注意（△）が出る");
      ok(!has(printWarnings(dir, { layers: [{ elements: [{ id: "穴", type: "custom", svg: maskSvg("") }] }] }, {}), /maskUnits/), "初期の単位の mask には注意を出さない");
      {
        // 技法の数と持ち場（docs/art_hearing.md の 5）
        const art = (methods, roles) => ({ layers: [], design: { intent: "art", methods, ...(roles ? { roles } : {}) } });
        const four = ["halftone", "line-screen", "overprint", "brush-ink"], role = Object.fromEntries(four.map((m) => [m, "版"]));
        ok(!has(printWarnings(dir, art(["halftone", "overprint", "brush-ink", "paper-texture"]), {}), /design\.roles|個あります/), "数える技法が3つ（紙の質感は数えない）なら、持ち場がなくても注意しない");
        ok(has(printWarnings(dir, art(four), {}), /持ち場（design\.roles）が書かれていない技法があります：halftone・line-screen・overprint・brush-ink/), "数える技法が4つで持ち場がないと注意（△）が出る");
        ok(has(printWarnings(dir, art([...four, "paper-texture"], role), {}), /paper-texture/) && !has(printWarnings(dir, art([...four, "paper-texture"], { ...role, "paper-texture": "紙の手触り" }), {}), /design\.roles/), "4つ以上なら数えない技法にも持ち場が要り、全部書くと注意は消える");
        ok(has(printWarnings(dir, art(four, { ...role, halftone: " " }), {}), /書かれていない技法があります：halftone/), "空白だけの持ち場は書かれていないとみなす");
        const nine = [...four, "photo-shape", "contour", "scatter", "weave", "woodblock"];
        ok(has(printWarnings(dir, art(nine, Object.fromEntries(nine.map((m) => [m, "x"]))), {}), /数える技法が 9 個あります/), "数える技法が9つ以上なら注意（△）が出る");
        ok(!has(printWarnings(dir, art([...nine.slice(0, 8), "paper-texture", "negative-space"], Object.fromEntries([...nine, "paper-texture", "negative-space"].map((m) => [m, "x"]))), {}), /個あります/), "8つ＋数えない技法2つなら数の注意は出ない");
      }
      const big = join(TMP, "heavy");
      mkdirSync(big, { recursive: true });
      writeFileSync(join(big, "design.json"), " ".repeat((HEAVY_MB + 0.5) * 1024 * 1024) + "{}");
      ok(has(printWarnings(big, { layers: [] }, {}), /MB がめやす/), `design.json が ${HEAVY_MB}MB を超えると注意が出る`);

      // 販促（--intent なし）は今までどおり：商品・店の初期値とロゴが入る
      tool(["new_work.mjs", promo, "A4-portrait"]);
      const p = JSON.parse(readFileSync(join(ROOT, promo, "design.json"), "utf8"));
      // 店の初期値とロゴは common_assets/store_defaults.json から入る（ファイルがなければ、店の文言は空・ロゴなし）
      const hf = join(ROOT, "common_assets", "store_defaults.json"), house = existsSync(hf) ? JSON.parse(readFileSync(hf, "utf8")) : {};
      const logos = (house.logos || []).filter((l) => existsSync(join(ROOT, "common_assets", l.file))), pr = readFileSync(join(ROOT, promo, "README.md"), "utf8");
      ok(p.product.price && !p.design && p.store.message === (house.store?.message ?? "") && p.store.seller && Object.keys(p.images).join() === ["product", ...logos.map((l) => l.key)].join()
        && logos.every((l, _, __, f = l.file.split("/").pop()) => p.images[l.key] === `assets/${f}` && existsSync(join(ROOT, promo, "assets", f)) && pr.includes(`| ${f} | ${l.label} | ${l.source} |`)),
        "--intent なしの new_work は、商品の初期値と、store_defaults.json の店の初期値・ロゴ（images・assets/・README の素材の表）を入れる", JSON.stringify([p.store, p.images]));
      x = tool(["new_work.mjs", "zz_test_bad", "A4-portrait", "--intent", "sale"], true);
      ok(x.code !== 0 && !existsSync(join(ROOT, "zz_test_bad")), "--intent に art 以外を書くとエラーで、フォルダを作らない", x.out.trim());

      // complete.mjs：書き出しが最後まで済んだ作品だけを complete/ へ移し、確認画面を作り直す
      x = tool(["complete.mjs", promo], true);
      ok(x.code !== 0 && /まだ書き出していません/.test(x.out) && existsSync(join(ROOT, promo)), "書き出していない作品は complete へ移さない", x.out.trim());
      const svgOut = join(dir, "export", `${art}.svg`);
      renameSync(svgOut, svgOut + ".bak");
      x = tool(["complete.mjs", art], true);
      ok(x.code !== 0 && /途中で止まって/.test(x.out) && existsSync(dir), "書き出しの SVG がない（途中で止まった）作品は complete へ移さない", x.out.trim());
      renameSync(svgOut + ".bak", svgOut);
      x = tool(["complete.mjs", art], true);
      const moved = join(ROOT, "complete", art);
      ok(x.code === 0 && !existsSync(dir) && existsSync(join(moved, "design.json")) && readFileSync(join(moved, "index.html"), "utf8").includes("../../fonts/"), "complete は作品を complete/ へ移し、確認画面の書体へのパスを1段深く作り直す", x.out.trim());
      mkdirSync(join(dir, "export"), { recursive: true }); writeFileSync(join(dir, "design.json"), "{}"); writeFileSync(join(dir, "export", `${art}.svg`), "x");
      x = tool(["complete.mjs", art], true);
      ok(x.code !== 0 && /もうあります/.test(x.out) && existsSync(dir), "complete/ に同じ名前の作品があれば移さない", x.out.trim());
    } finally {
      for (const n of [art, promo]) rmSync(join(ROOT, n), { recursive: true, force: true });
      rmSync(join(ROOT, "complete", art), { recursive: true, force: true });
      if (!hadComplete) rmSync(join(ROOT, "complete"), { recursive: true, force: true });
      if (keep !== null) writeFileSync(readme, keep);
    }
  }

  if (process.argv.includes("--all")) {
    console.log("すべての組み合わせ");
    const { styles, layouts, formats } = catalog();
    let n = 0, bad = [];
    for (const ly of layouts) for (const st of styles) {
      const fm = formats.find((f) => f.id === ly.format);
      const res = await run(compose({ ...structuredClone(src), format: fm.format }, st.id, ly.id));
      n++;
      if (res.errors.length) bad.push(`${ly.id} × ${st.id}：${show(res.errors)}`);
    }
    ok(!bad.length, `${n} 組み合わせがエラーなし`, bad.join("\n      "));
  }
} finally {
  await browser.close();
  rmSync(TMP, { recursive: true, force: true });
}
console.log(failed ? `失敗：${failed} 件` : "すべて通りました");
process.exitCode = failed ? 1 : 0;
