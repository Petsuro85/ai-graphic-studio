// build.mjs と export.mjs が共通で使う部品（Chrome を探す、design.json を読む、ブラウザで組み立てる）
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, readdirSync } from "node:fs";
import { join, resolve, dirname, extname, relative, isAbsolute } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { partSketches, unwrapSvg, genSignature, LIB, inputPath, fileDigest, readPointer, sayValue } from "./gen.mjs";
import { glyphsFor } from "./glyphs.mjs";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function fail(msg) {
  console.error("エラー：" + msg);
  process.exit(1);
}

export function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const env = process.env, list = ({
    win32: () => [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean).flatMap((b) => [
      join(b, "Google/Chrome/Application/chrome.exe"), join(b, "Microsoft/Edge/Application/msedge.exe")]),
    darwin: () => ["/Applications", join(homedir(), "Applications")].flatMap((b) => [
      join(b, "Google Chrome.app/Contents/MacOS/Google Chrome"), join(b, "Microsoft Edge.app/Contents/MacOS/Microsoft Edge")]),
    linux: () => ["google-chrome", "chromium", "chromium-browser", "microsoft-edge"].map((c) => { try { return execSync(`command -v ${c}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } }),
  }[process.platform] || (() => []))();
  return list.find((p) => p && existsSync(p)) || fail("Chrome または Edge が見つかりません。インストールするか、環境変数 CHROME_PATH に場所を入れてください");
}

// extraArgs：Chrome に足す起動の指定（例：見た目の比較では GPU を使わない "--disable-gpu"）
export async function openBrowser({ extraArgs = [] } = {}) {
  let puppeteer;
  try { puppeteer = (await import("puppeteer-core")).default; }
  catch { fail("道具が入っていません。このフォルダで npm install を実行してください"); }
  return puppeteer.launch({ executablePath: findChrome(), headless: true, args: ["--allow-file-access-from-files", "--font-render-hinting=none", ...extraArgs] });
}

// fonts.css に入っている書体名の一覧
const fontFamilies = () => new Set([...readFileSync(join(ROOT, "fonts/fonts.css"), "utf8").matchAll(/font-family: '([^']+)'/g)].map((m) => m[1]));
// 書体ごとに入っている太さ（fonts.css の @font-face）。{ "<書体名>": Set(太さ) }
export const fontWeights = () => {
  const out = {};
  for (const [, b] of readFileSync(join(ROOT, "fonts/fonts.css"), "utf8").matchAll(/@font-face\s*{([^}]*)}/g)) {
    const f = (b.match(/font-family:\s*['"]?([^;'"]+)/) || [])[1], w = +(b.match(/font-weight:\s*(\d+)/) || [])[1];
    if (f && w) (out[f] ??= new Set()).add(w);
  }
  return out;
};

// 作品フォルダを開き、design.json を読んで最低限の形を確かめる
// layers: false のときは、組み立て前（layers がまだない）でも止めない（approve 用）
// contents: false のときは、生成した中身（svgFile）を読まない（generate.mjs 用。中身が消えていても作り直せるように）
export function loadDesign(name, { layers = true, contents = true } = {}) {
  if (!name) fail("作品フォルダ名を指定してください（例：node tools/build.mjs sample_pop）");
  const dir = resolve(ROOT, name), file = join(dir, "design.json");
  if (!existsSync(file)) fail(`${relative(ROOT, file)} がありません`);
  let d;
  try { d = JSON.parse(readFileSync(file, "utf8")); } catch (e) { fail(`design.json の書き方に誤りがあります：${e.message}`); }
  const f = d.format || fail("format（紙の大きさ）がありません");
  if (f.unit === "px") { if (!(f.widthPx > 0 && f.heightPx > 0)) fail("画面用（unit: px）は widthPx・heightPx を書いてください"); }
  else if (!f.widthMm && !["A3", "A4", "A5"].includes(f.size)) fail("format.size は A3・A4・A5 のどれか（または widthMm・heightMm）にしてください。印刷は A3 までを想定しています");
  if (layers && !Array.isArray(d.layers)) fail("layers（層の一覧）がありません");
  // 生成した custom の中身（svgFile。assets/gen/ の SVG）を読み込む。design.json には参照だけがある
  for (const e of (d.layers || []).flatMap((l) => l.elements || [])) {
    if (!e.svgFile) continue;
    if (typeof e.svg === "string") fail(`要素「${e.id}」に svg と svgFile の両方があります（古い形のスクリプトで作り直した後など）。node tools/split_svg.mjs ${name} --apply で、新しい svg を ${e.svgFile} へ移し直してください`);
    const p = resolve(dir, e.svgFile), r = relative(dir, p);
    if (r.startsWith("..") || isAbsolute(r)) fail(`要素「${e.id}」の svgFile（${e.svgFile}）が作品フォルダの外を指しています。生成した中身は作品の assets/gen/ に置きます`);
    if (!contents) continue;
    if (!existsSync(p)) fail(`要素「${e.id}」の中身 ${e.svgFile} がありません（node tools/generate.mjs ${name} で作り直してください）`);
    e.svg = unwrapSvg(readFileSync(p, "utf8"));
  }
  const fams = fontFamilies();
  for (const [role, v] of Object.entries(d.fonts || {})) if (!fams.has(v.family)) fail(`書体「${v.family}」（${role}）は fonts/ に入っていません`);
  // 取引先の基準（clients/<取引先>/rules.json）。design.json には書かず、組み立てのたびに読む
  if (d.client) {
    const rf = join(ROOT, "clients", d.client, "rules.json");
    if (!existsSync(rf)) fail(`取引先「${d.client}」の基準 clients/${d.client}/rules.json がありません（基準がなければ client を null にする）`);
    try { d.rules = JSON.parse(readFileSync(rf, "utf8")); } catch (e) { fail(`clients/${d.client}/rules.json の書き方に誤りがあります：${e.message}`); }
  }
  return { dir, design: d };
}

// 下絵（生成画像など、形の元にだけ使う画像）の置き場所。完成品には使わない
// 生成スクリプトは gen.photo("assets/draft/a.png", …) のように場所で読む。images に入れると紙面に置けてしまうので、検査がエラーにする
export const DRAFT_DIR = "assets/draft";
// 紙面に置く素材（images）と生成した中身（svgFile）のうち、下絵にあたるものを返す（「名前（場所）」の並び）
//   - 置き場所が assets/draft/ の中（Windows・Mac は大文字小文字を区別しないので、assets/Draft/ なども同じに扱う）
//   - 中身が下絵のどれかと同じファイル（assets/ の直下などへ写したもの・生成スクリプトがそのまま返したもの）
export function draftImages(dir, design) {
  const low = (p) => p.toLowerCase(), root = low(resolve(dir, DRAFT_DIR));
  const inDraft = (rel) => { const r = relative(root, low(resolve(dir, rel))); return !r.startsWith("..") && !isAbsolute(r); };
  // 下絵の中身の印（assets/ の中の、名前が draft のフォルダをすべて見る）
  const digests = new Set(), walk = (p) => { for (const n of readdirSync(p, { withFileTypes: true })) { const f = join(p, n.name); if (n.isDirectory()) walk(f); else if (n.isFile()) digests.add(fileDigest(f)); } };
  const assets = join(dir, "assets");
  if (existsSync(assets)) for (const n of readdirSync(assets, { withFileTypes: true })) if (n.isDirectory() && low(n.name) === "draft") walk(join(assets, n.name));
  const isDraft = (rel) => { if (!rel) return false; if (inDraft(rel)) return true; const p = resolve(dir, rel); return digests.size > 0 && existsSync(p) && statSync(p).isFile() && digests.has(fileDigest(p)); };
  const found = Object.entries(design.images || {}).filter(([, rel]) => isDraft(rel)).map(([k, rel]) => `${k}（${rel}）`);
  for (const e of (design.layers || []).flatMap((l) => l.elements || [])) if (isDraft(e.svgFile)) found.push(`要素「${e.id}」の svgFile（${e.svgFile}）`);
  return found;
}

// 素材を読み込む。画像は埋め込み用の data URI に、SVG はイラストとして文字のまま渡す
// まだない素材（パスが空・ファイルがない）は仮画像にする。missing に入るので、書き出しは止まる
export function loadAssets(dir, design) {
  const out = {}, missing = [];
  const types = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
  // 紙面で使っている素材の名前（image・illustration の src と、文字の中の写真 fill.image）。使っていない空の欄（ひな形の images.product など）では書き出しを止めない
  const els = Array.isArray(design.layers) ? design.layers.flatMap((l) => l.elements || []) : null;
  const used = els && new Set(els.flatMap((e) => [e.src, e.fill?.image]).filter(Boolean));
  for (const [key, rel] of Object.entries(design.images || {})) {
    const p = rel ? resolve(dir, rel) : "";
    if (!rel || !existsSync(p)) { if (!used || used.has(key)) missing.push(rel || `${key}（未提供）`); out[key] = { placeholder: true }; continue; }
    const ext = extname(p).toLowerCase();
    if (ext === ".svg") out[key] = { svg: readFileSync(p, "utf8") };
    else if (types[ext]) out[key] = { dataUri: `data:${types[ext]};base64,${readFileSync(p).toString("base64")}` };
    else fail(`素材 ${rel} は使えない形式です（PNG・JPG・WebP・SVG）`);
  }
  return { assets: out, missing };
}

// ブラウザで design.json を組み立てる。戻り値は { svg, W, H, errors, warnings, elements }
// 確認画像の横幅（px）。印刷用は dpi から、画面用は実寸
export const previewPx = (design, W, dpi) => (design.format.unit === "px" ? W : Math.round((W / 25.4) * dpi));

export async function renderDesign(browser, dir, design, assets) {
  const page = await browser.newPage();
  const html = join(dir, "review", "_render.html");
  mkdirSync(dirname(html), { recursive: true });
  const rel = (p) => relative(dirname(html), join(ROOT, p)).split("\\").join("/");
  // 手描き風（sketch）の要素があるときだけ Rough.js を読み込む。設定は Node 側で gen.mjs の partSketches が作る（gen.sketch と同じひな形・換算）
  const sketches = partSketches(design), rough = join(ROOT, "node_modules", "roughjs", "bundled", "rough.js");
  const roughTag = Object.keys(sketches).length && existsSync(rough) ? `<script src="${rel("node_modules/roughjs/bundled/rough.js")}"></script>` : "";
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${rel("fonts/fonts.css")}">${roughTag}<script src="${rel("components/engine.js")}"></script><style>body{margin:0}</style><body></body>`);
  await page.goto(pathToFileURL(html).href, { waitUntil: "load" });
  const glyphs = await glyphsFor(design);   // 文字の形で切り抜く所（fill.image・knockout）の文字の輪郭
  const result = await page.evaluate(async (design, assets, sketches, glyphs) => {
    for (const a of Object.values(assets)) if (a.dataUri) {
      const im = new Image(); im.src = a.dataUri; await im.decode(); a.w = im.naturalWidth; a.h = im.naturalHeight;
    }
    return window.renderDesign(design, assets, sketches, glyphs);
  }, design, assets, sketches, glyphs);
  return { page, ...result };
}

// SVG ファイル（design.svg・書き出しの .svg）用に、書体に合わせて約物を詰めた文字間隔（data-tsume）を外す
// SVG には書体が入っていないので、開く PC で別の書体に置き換わると、その書体の詰め（palt）と二重に詰まって文字が重なる
// 確認画面・PDF・PNG は書体を読み込んで組むので、詰めたまま使う
export const portableSvg = (svg) => svg.replace(/<tspan letter-spacing="[^"]*" data-tsume="1">([^<]*)<\/tspan>/g, "$1");

// SVG を別の PC で開いたときの重なりの監査。書体を代わりの書体（Mac・Windows の標準の書体）に差し替えて組み、
// 文字の送り幅が、その書体での本来の送り幅より大きく詰まっている所（後ろの文字が重なる所）を探す
const SERIF = new Set(["Zen Old Mincho", "Playfair Display"]);
const FALLBACKS = [
  ["Mac（ヒラギノ）", "'Hiragino Mincho ProN', serif", "'Hiragino Sans', sans-serif"],
  ["Windows（游書体）", "'Yu Mincho', serif", "'Yu Gothic', sans-serif"],
  ["Windows（MS 書体）", "'MS Mincho', serif", "'MS Gothic', sans-serif"],
];
export async function fallbackOverlaps(browser, svg) {
  const page = await browser.newPage(), found = new Map();
  try {
    for (const [env, serif, sans] of FALLBACKS) {
      // 画像の data URI は重く、文字の検査には要らないので外す
      const s = svg.replace(/href="data:[^"]*"/g, 'href=""').replace(/font-family="([^"]*)"/g, (_, f) => `font-family="${SERIF.has(f) ? serif : sans}"`);
      await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0">${s}</body>`, { waitUntil: "load" });
      const hits = await page.evaluate(() => {
        const out = [], cache = {}, svg = document.querySelector("svg");
        // その書体・大きさ・詰め（palt）で、1文字だけを組んだときの送り幅
        const natural = (el, c) => {
          const cs = getComputedStyle(el), key = [cs.fontFamily, cs.fontWeight, cs.fontSize, cs.fontFeatureSettings, c].join("|");
          if (key in cache) return cache[key];
          const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
          for (const p of ["font-family", "font-weight", "font-size", "font-feature-settings"]) t.style.setProperty(p, cs.getPropertyValue(p));
          t.textContent = c; svg.appendChild(t);
          const w = t.getComputedTextLength(); t.remove();
          return (cache[key] = w);
        };
        for (const t of svg.querySelectorAll("text")) {
          // 縦組みの文字は1字ずつ縦に送る（和文の送りは書体が変わっても1字分）ので、横の送りでは測らない
          if (/vertical/.test(t.getAttribute("style") || "")) continue;
          const owner = t.closest("[data-el]")?.id || t.id;
          // 文字の位置（UTF-16 の単位）ごとに、その文字と、文字を持つ要素（tspan）を対応させる
          const chars = [];
          const walk = (n) => { for (const c of n.childNodes) if (c.nodeType === 3) { for (const ch of c.data) for (let k = 0; k < ch.length; k++) chars.push({ ch, el: n, first: k === 0 }); } else walk(c); };
          walk(t);
          const n = Math.min(chars.length, t.getNumberOfChars());
          for (let i = 0; i < n; i++) {
            const a = chars[i], j = i + a.ch.length;
            if (!a.first || j >= n || /\s/.test(a.ch) || /\s/.test(chars[j].ch)) continue;
            const w = natural(a.el, a.ch);
            const step = t.getStartPositionOfChar(j).x - t.getStartPositionOfChar(i).x;
            if (w > 0 && step < w * 0.6) out.push({ id: owner, pair: a.ch + chars[j].ch });
          }
        }
        return out;
      });
      for (const h of hits) {
        const k = `${h.id}/${h.pair}`;
        if (!found.has(k)) found.set(k, { ...h, envs: [] });
        if (!found.get(k).envs.includes(env)) found.get(k).envs.push(env);
      }
    }
  } finally {
    await page.close();
  }
  return [...found.values()].map((h) => ({ id: h.id, msg: `SVG を書体の入っていない PC で開くと、「${h.pair}」の文字が重なるおそれがあります（${h.envs.join("・")}の書体に置き換えて確かめた結果。PDF・PNG は問題ありません）` }));
}

// 作品 README の上の表で、ひな形のまま（<!-- … --> や <ひとこと…>）の欄を返す。注文書確認中（聞き取りの途中）なら空でよいので返さない
// build.mjs が注意にする。題（見出しの「— 」の後ろ）・用途・形式・スタイル × 型・取引先の基準・ユーザーを見る
export const README_FIELDS = ["用途・置く場所", "形式", "スタイル × 型", "取引先の基準", "ユーザー"];
export function readmeBlanks(dir) {
  const f = join(dir, "README.md");
  if (!existsSync(f)) return [];
  const t = readFileSync(f, "utf8"), state = t.match(/^\| 状態 \| (.*?) \|$/m)?.[1] ?? "";
  if (/注文書確認中/.test(state)) return [];
  const out = [];
  if (/^# .*— <[^>]*>/m.test(t)) out.push("題");
  for (const k of README_FIELDS) { const v = t.match(new RegExp(`^\\| ${k} \\| (.*?) \\|$`, "m"))?.[1]; if (v === undefined || /^<!--/.test(v.trim()) || !v.trim()) out.push(k); }
  return out;
}

// 書き出しの崩れと重さの注意（build.mjs が出す）。描画の検査（engine.js）では分からない、PDF の閲覧ソフトとファイルの大きさの問題
//   custom・イラストの <pattern>：Chrome の PDF を Mac のプレビューなどで開くと、模様の大きさがずれて表示されることがある
//   custom・イラストの maskUnits="userSpaceOnUse" の <mask>：Mac のプレビューでは mask が効かない（初期の単位なら効く。2026-11-04 に最小の例で確認）
//   design.json が 5MB 超：読み込み・書き出しが重くなる
export const HEAVY_MB = 5;
// アートの技法の数（docs/art_hearing.md の 5）：上限と、数えない技法（仕上げと構図）
export const MAX_METHODS = 8;
export const UNCOUNTED_METHODS = ["paper-texture", "negative-space"];
export function printWarnings(dir, design, assets) {
  const out = [];
  // 書体に入っていない太さ：画面ではブラウザが近い太さ（または太字のまね）で出し、くり抜き・画像入りの文字は輪郭が取れない
  const weights = fontWeights();
  for (const [role, f] of Object.entries(design.fonts || {})) {
    const have = weights[f.family];
    if (have && !have.has(+f.weight)) out.push({ id: `書体（${role}）`, msg: `書体「${f.family}」に太さ ${f.weight} は入っていません（入っている太さ：${[...have].sort((a, b) => a - b).join("・")}）。画面では近い太さで出ますが、くり抜き（knockout）や画像入りの文字は輪郭を取り出せません。fonts の weight を入っている太さにしてください` });
  }
  for (const e of (design.layers || []).flatMap((l) => l.elements || [])) {
    const svg = e.type === "custom" ? e.svg : e.type === "illustration" ? assets[e.src]?.svg : "";
    if (/<pattern\b/i.test(svg || "")) out.push({ id: e.id, msg: "模様（pattern）を使っています。Mac のプレビューなど一部の PDF 閲覧ソフトで、模様の大きさがずれて表示されることがあります。円や線を直接並べる形にすると確実です" });
    if (/<mask\b[^>]*\bmaskUnits\s*=\s*["']userSpaceOnUse/i.test(svg || "")) out.push({ id: e.id, msg: "mask に maskUnits=\"userSpaceOnUse\" を書いています。Mac のプレビューで PDF を開くと mask が効かず、くり抜いた所が埋まって表示されます。maskUnits・x・y・width・height を書かない（初期の単位）か、生成スクリプトの gen.geo で形そのものを引いてください" });
  }
  // 作り方の条件・スクリプト・道具の版を変えたのに、作り直していない要素（中身が古い）
  const scripts = {};
  for (const e of (design.layers || []).flatMap((l) => l.elements || [])) {
    if (!e.gen?.sig || !e.gen.script) continue;
    const sp = join(dir, e.gen.script);
    if (!existsSync(sp)) continue;
    scripts[sp] ??= readFileSync(sp, "utf8");
    const now = genSignature(scripts[sp], { ...e.gen, lib: LIB });
    if (now !== e.gen.sig) out.push({ id: e.id, msg: `作り方（gen.params・スクリプト・道具の版）が、前に作ったときと違います。node tools/generate.mjs <作品名> で作り直すと、今の条件の形になります${JSON.stringify(e.gen.lib) !== JSON.stringify(LIB) ? "（道具の版が変わっています。作り直すと形が少し変わることがあります）" : ""}` });
    // 作るときに読んだ設定（配色・形式・素材の名前など）を変えたのに、作り直していない
    const moved = Object.entries(e.gen.uses || {}).filter(([p, v]) => JSON.stringify(readPointer(design, p)) !== JSON.stringify(v));
    if (moved.length) {
      const list = moved.slice(0, 3).map(([p, v]) => `${p.slice(1).replace(/\//g, ".")}：${sayValue(v)} → ${sayValue(readPointer(design, p))}`).join("、") + (moved.length > 3 ? ` ほか ${moved.length - 3} か所` : "");
      out.push({ id: e.id, msg: `作るときに使った設定（${list}）が、前に作ったときから変わっています。node tools/generate.mjs <作品名> で作り直すと、今の設定の形になります` });
    }
    // 読み込んだファイル（写真・マスク・ひな形）を差し替えたのに、作り直していない
    const gone = [], changed = [];
    for (const [k, d] of Object.entries(e.gen.inputs || {})) { const f = inputPath(dir, k); if (!existsSync(f)) gone.push(k); else if (fileDigest(f) !== d) changed.push(k); }
    if (gone.length) out.push({ id: e.id, msg: `作るときに読み込んだファイル（${gone.join("・")}）がありません。ファイルを戻すか、生成スクリプトの読み込み先を直して node tools/generate.mjs <作品名> で作り直してください` });
    if (changed.length) out.push({ id: e.id, msg: `作るときに読み込んだファイル（${changed.join("・")}）が、前に作ったときから変わっています。node tools/generate.mjs <作品名> で作り直すと、今のファイルの形になります` });
  }
  if (design.design?.intent === "art" && !design.design.methods?.length) out.push({ id: "design.methods", msg: "アート作品の描き方（技法）が記録されていません。design.json の design.methods に技法の id（node tools/catalog.mjs artmethods）を入れてください。次の作品で同じ描き方が続いていないかを確かめるのに使います" });
  // 技法の数と持ち場（docs/art_hearing.md の 5）：紙の質感・大きな余白は数えない。4つ以上は持ち場が要り、9つ以上は使わない
  if (design.design?.intent === "art" && design.design.methods?.length) {
    const methods = design.design.methods, roles = design.design.roles || {}, counted = methods.filter((m) => !UNCOUNTED_METHODS.includes(m));
    if (counted.length > MAX_METHODS) out.push({ id: "design.methods", msg: `数える技法が ${counted.length} 個あります（${MAX_METHODS} 個まで。紙の質感・大きな余白は数えない）。束ねる規則に要らない技法を外してください（docs/art_hearing.md の 5）` });
    const blank = methods.filter((m) => typeof roles[m] !== "string" || !roles[m].trim());
    if (counted.length >= 4 && blank.length) out.push({ id: "design.roles", msg: `技法が4つ以上あるのに、持ち場（design.roles）が書かれていない技法があります：${blank.join("・")}。注文書の「描き方（技法）と役割」の持ち場を1行ずつ写してください。書けない技法は外します（docs/art_hearing.md の 5）` });
  }
  const file = join(dir, "design.json"), mb = existsSync(file) ? statSync(file).size / 1024 / 1024 : 0;
  if (mb > HEAVY_MB) out.push({ id: "design.json", msg: `design.json が ${mb.toFixed(1)}MB あります（${HEAVY_MB}MB がめやす）。読み込みと書き出しが重くなります。点や線の数・座標の小数の桁を減らせないか確かめてください` });
  return out;
}

export function pageLabel(design, W, H) {
  const f = design.format;
  if (f.unit === "px") return `画面用（${W}×${H}px）`;
  return `${f.size || "自由"}${f.orientation === "landscape" ? "横" : "縦"}（${W}×${H}mm）`;
}

// 承認した文言・価格の控え（<作品>/approved.json）と、いまの design.json の画面に出る文言を比べる
// 対象は product・store と、文字を出す要素ごとの「何を出すか」（bind・text・items・一覧のつなぎ方 joiner）
// custom・絵の中の文字（<text>）は検査がエラーにするので、控えには入れない（bind は product・store だけを指せる）
// 参照先（bind）の付け替え・要素の削除・text での上書きも、ここで違いになる
// 戻り値：控えがなければ null、あれば違いの一覧（「product.price.amount：1980 → 2980」の形）
export const APPROVED = "approved.json";
const flat = (v, p, out) => {
  // 空の一覧・空の項目も「空」という値として残す（items: [] の追加を見逃さない）
  if (v && typeof v === "object" && Object.keys(v).length) for (const [k, x] of Object.entries(v)) flat(x, `${p}.${k}`, out);
  else out[p] = v && typeof v === "object" ? JSON.stringify(v) : v;
  return out;
};
export const wording = (design) => {
  const elements = {};
  for (const e of (design.layers || []).flatMap((l) => l.elements || [])) {
    const shown = { bind: e.bind, text: e.text, items: e.items, joiner: e.joiner };
    for (const k of Object.keys(shown)) if (shown[k] === undefined) delete shown[k];
    if (Object.keys(shown).length) elements[e.id] = shown;
  }
  return { product: design.product ?? {}, store: design.store ?? {}, elements };
};
export function approvedDiff(dir, design) {
  const file = join(dir, APPROVED);
  if (!existsSync(file)) return null;
  const was = JSON.parse(readFileSync(file, "utf8")), a = {}, b = {};
  const now = wording(design);
  for (const k of ["product", "store", "elements"]) { flat(was[k] ?? {}, k, a); flat(now[k], k, b); }
  const show = (v) => (v === undefined ? "（なし）" : JSON.stringify(v));
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).map((k) => `${k}：${show(a[k])} → ${show(b[k])}`);
}
