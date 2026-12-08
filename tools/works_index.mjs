// 作業場所の作品を集めて、一覧（works_index）を作る（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/works_index.mjs [作業場所のフォルダ]   … 省略時はこの道具がある場所
//         --no-thumbs を付けると、縮小画像を作らない（作り置きがあれば使う）
// 出力（作業場所の直下）：
//   works_index.html    … ダブルクリックで開く一覧（縮小画像・検索・絞り込み・作品へのリンク・下絵の指示文のひな形とコピー）
//   works_index.md      … AI が作品を探すときに読む表
//   works_index/thumbs/ … 一覧用の小さな画像（JPG）。元（review/thumbnail.png、なければ preview.png）が変わっていなければ作り直さない
// 探す場所：直下・complete/・complete/archives/（保管）・lib_bench/（検証）。design.json がある所だけを作品とする（それより深くは探さない）
// - 作品フォルダの中には何も書き込まない。作品の README.md（見出し・説明・状態・作成日）・design.json・export/・review/ から読む
// - 作業場所の README.md に旧方式の「作品一覧」の表が残っていれば、作品の README にない状態・作成日・説明を補うのに使う（書き換えない）
// - 「状態」（README に書いた制作段階）・「置き場所」・「書き出しの有無」・「検査の結果」は別々に扱う。complete/ にある・export/ があるだけで承認済みとはしない
// - 一覧は file:// で開く前提。画像は <img> で表示するだけ（一覧の中で画素を読まない）
// new_work・build・export・complete は、終わった後に refreshIndex() で一覧を作り直す（テンプレート開発用のフォルダでは作らない）
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, statSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ROOT, openBrowser } from "./lib.mjs";
import { pageSize } from "./page.mjs";

export const OUT_HTML = "works_index.html", OUT_MD = "works_index.md", THUMB_DIR = "works_index/thumbs";
const COMPLETE = "complete", ARCHIVES = "archives", BENCH = "lib_bench";
// 作業場所の直下にある、作品ではないフォルダ（design.json がなければそもそも作品にしないが、念のため）
const NOT_WORKS = new Set([COMPLETE, BENCH, "clients", "common_assets", "components", "docs", "fonts", "node_modules", "reference", "styles", "tools", "works_index"]);
const FIELD_KEYS = ["用途・置く場所", "形式", "スタイル × 型", "取引先の基準", "ユーザー", "状態", "作成日"];
export const STATUS_KEYS = ["注文書確認中", "作成中", "確認中", "承認済み", "書き出し済み", "検証のみ", "不明"];
export const PLACES = { work: "作業中", complete: "完成", archive: "保管", bench: "検証" };
const plain = (s) => String(s || "").replace(/\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`/g, (_, a, b, c) => a ?? b ?? c).trim();
const DATE = /\b(20\d\d)-(\d\d)-(\d\d)\b/;
const DESC_MAX = 100;   // 説明は短く（README の最初の段落が長い作品がある）

const read = (p) => { try { return readFileSync(p, "utf8"); } catch { return null; } };
const readJson = (p) => { const t = read(p); if (t == null) return undefined; try { return JSON.parse(t); } catch { return null; } };   // undefined：ない、null：壊れている
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const mtime = (p) => { try { return statSync(p).mtimeMs; } catch { return 0; } };
const list = (p) => (isDir(p) ? readdirSync(p) : []);
const skip = (name) => name.startsWith(".") || name.startsWith("_");
const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

// 下絵の指示文のひな形（styles/draft_prompts.json）。作業場所の styles/ を先に、なければこの道具のある場所の styles/ を読む。読めなくても一覧は作る
export const PROMPTS_FILE = "styles/draft_prompts.json";
export function loadPrompts(base) {
  for (const b of [base, ROOT]) {
    const j = readJson(join(b, PROMPTS_FILE));
    if (j === undefined) continue;
    if (!j || !Array.isArray(j.prompts)) return { prompts: [], warning: `${PROMPTS_FILE} の書き方に誤りがあるので、下絵の指示文を出していません` };
    return { prompts: j.prompts.filter((x) => x && typeof x.text === "string" && x.name) };
  }
  return { prompts: [] };
}

// id → 名前（スタイル・型・アートの作風・描き方）。styles/ が読めなくても止めない
function names(root) {
  const j = (f) => readJson(join(root, "styles", f)) || {};
  const map = (a) => new Map((a || []).map((x) => [x.id, x.name]));
  return { styles: map(j("styles.json").styles), layouts: map(j("layouts.json").layouts), formats: map(j("layouts.json").formats),
    artStyles: map(j("art_styles.json").artStyles), methods: map(j("art_methods.json").methods) };
}

// 作品の README.md：見出し（# 名前 — 作品名）・最初の説明の段落・項目の表（形式・状態・作成日 など）
// 状態は表のほか、古い作品の「状態：…」「- 状態：…」の行からも読む
export function parseWorkReadme(text) {
  const out = { title: "", desc: "", fields: {}, date: "" };
  if (!text) return out;
  const lines = text.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  const h1 = lines.findIndex((l) => /^# /.test(l));
  if (h1 >= 0) {
    const h = lines[h1].slice(2).trim(), m = h.match(/\s[—–-]\s(.+)$/);
    out.title = (m ? m[1] : h).trim();
    if (/[<>]/.test(out.title)) out.title = "";   // ひな形のまま（<作品名> — <ひとことで…>）
    // 見出しのすぐ後の段落だけ（注文書の枠・■ の項目・表・引用は説明にしない）
    let fence = false;
    for (const l of lines.slice(h1 + 1)) {
      const s = l.trim();
      if (s.startsWith("```")) { fence = !fence; if (out.desc) break; continue; }
      if (fence) continue;
      if (!s) { if (out.desc) break; continue; }
      if (/^(>|\||#|- |\* |■)/.test(s)) { if (out.desc) break; continue; }
      if (/^状態[：:]/.test(s)) continue;
      out.desc += s;
    }
    if (out.desc.length > DESC_MAX) out.desc = out.desc.slice(0, DESC_MAX) + "…";
  }
  for (const l of lines) {
    if (!/^\s*\|/.test(l)) continue;
    const c = cells(l), k = plain(c[0]);
    if (c.length >= 2 && FIELD_KEYS.includes(k) && !(k in out.fields) && c[1]) out.fields[k] = c[1];
  }
  if (!("状態" in out.fields)) {
    const line = lines.find((l) => /^\s*(?:[-*]\s+)?(?:\*\*)?状態(?:\*\*)?[：:]/.test(l));
    if (line) out.fields["状態"] = line.replace(/^\s*(?:[-*]\s+)?(?:\*\*)?状態(?:\*\*)?[：:]\s*/, "").split("。")[0].trim();
  }
  const d = (out.fields["作成日"] || "").match(DATE);
  if (d) out.date = d[0];
  return out;
}

// 作業場所の README.md の「作品一覧」の節にある表：| `フォルダ/` | 内容 | 状態 | 作成日 |（ほかの節の表は読まない）
export function parseIndexTable(text) {
  const rows = new Map();
  let inSection = false;
  for (const l of (text || "").replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    if (/^#{1,6}\s/.test(l)) { inSection = /作品一覧/.test(l); continue; }
    if (!inSection || !/^\s*\|/.test(l)) continue;
    const c = cells(l), m = (c[0] || "").match(/^`([^`<>]+?)\/?`$/);
    if (!m) continue;
    const key = m[1].replace(/\/$/, "");
    if (!rows.has(key)) rows.set(key, { desc: c[1] || "", status: c[2] || "", date: ((c[3] || "").match(DATE) || [""])[0] });   // 同じ作品の行が2つあれば上（新しい方）
  }
  return rows;
}

// README の状態の言葉を、一覧の分類にそろえる（「練習（保管）・」のような置き場所の前置きは外す。保管は置き場所で表す）
export function statusKey(s) {
  const value = plain(s).replace(/^練習（保管）・/, "").split(/[（(・。、 ]/)[0].trim();
  if (["完成", "書き出し済"].includes(value)) return "書き出し済み";
  if (value === "検証") return "検証のみ";
  return STATUS_KEYS.includes(value) ? value : "不明";
}

const ORIENT = { portrait: "縦", landscape: "横" };
function formatOf(d, nm) {
  const f = d?.format || {}, id = d?.design?.format;
  let label = (id && nm.formats.get(id)) || "", w = 0, h = 0;
  [w, h] = pageSize(f);
  if (f.unit === "px") label ||= `${w}×${h}px`;
  else label ||= f.size && !f.widthMm ? `${f.size}${ORIENT[f.orientation] || ""}` : w && h ? `${w}×${h}mm` : "";
  const shape = !(w > 0 && h > 0) ? "" : Math.abs(w / h - 1) < 0.03 ? "正方形" : w > h ? "横長" : "縦長";
  return { label, shape, unit: f.unit === "px" ? "px" : "mm", width: w || null, height: h || null };
}

// 検証（テンプレート開発の試作・比較・能力テスト）か：lib_bench/ に置いた作品、README の状態が「検証」、または用途に「検証」「テスト」と書いた作品。
// 作業場所の直下にある draft_verify_*・style_cmp_*・pin_cmp_* なども design.json の intent は art なので、置き場所と intent だけでは分けられない
const VERIFY_USE = /検証|テスト/;
export function isVerify(place, fields, indexRow) {
  if (place === "bench") return true;
  if (statusKey(fields["状態"] || indexRow?.status || "") === "検証のみ") return true;
  return VERIFY_USE.test(plain(fields["用途・置く場所"]));
}

// 1作品の情報を集める（dir：作品フォルダ、rel：作業場所から見た場所、place：置き場所の種類）
export function readWork(dir, rel, place, indexRow, nm) {
  const name = rel.split("/").pop(), r = parseWorkReadme(read(join(dir, "README.md"))), f = r.fields;
  const design = readJson(join(dir, "design.json")), dd = design?.design || {};
  const fm = formatOf(design, nm);
  const exportDir = join(dir, "export");
  const exports = list(exportDir).filter((x) => /\.(pdf|png|jpe?g|svg)$/i.test(x) && !skip(x)).sort((a, b) => {
    const rank = (x) => ["pdf", "png", "jpg", "jpeg", "svg"].indexOf(x.split(".").pop().toLowerCase());
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const check = readJson(join(dir, "review", "check.json"));
  const checkState = check === undefined ? "未検査" : check === null || !Array.isArray(check.errors) ? "不明"
    : check.errors.length ? "エラー" : check.warnings?.length ? "注意あり" : "問題なし";
  const checkTime = mtime(join(dir, "review", "check.json"));
  const intent = isVerify(place, f, indexRow) ? "検証" : dd.intent === "art" ? "アート" : "販促";
  const style = intent === "販促"
    ? (dd.style ? [nm.styles.get(dd.style) || dd.style, nm.layouts.get(dd.layout) || dd.layout].filter(Boolean).join(" × ") : dd.mode === "free" ? "自由構成" : plain(f["スタイル × 型"]))
    : (dd.artStyle || []).map((id) => nm.artStyles.get(id) || id).join("・");
  const w = { name, path: rel, place, placeName: PLACES[place], title: r.title || (design?.title && design.title !== name ? design.title : ""),
    desc: tableDesc(indexRow) || r.desc, intent, style, methods: (dd.methods || []).map((id) => nm.methods.get(id) || id).join("・"),
    client: design?.client || "", user: plain(f["ユーザー"]), use: plain(f["用途・置く場所"]),
    format: fm.label, shape: fm.shape, unit: fm.unit, width: fm.width, height: fm.height,
    html: existsSync(join(dir, "index.html")), readme: existsSync(join(dir, "README.md")),
    preview: existsSync(join(dir, "review", "preview.png")), exports, check: checkState,
    checkErrors: check?.errors?.length || 0, checkWarnings: check?.warnings?.length || 0,
    checkStale: Boolean(checkTime && mtime(join(dir, "design.json")) > checkTime + 1000),
    designBroken: design === null, date: "", dateGuess: false, thumb: "", thumbSrc: thumbSource(dir) };
  const fromExport = exports.length ? new Date(Math.min(...exports.map((x) => mtime(join(exportDir, x))))).toISOString().slice(0, 10) : "";
  w.date = r.date || indexRow?.date || "";
  if (!w.date) { w.date = fromExport || new Date(mtime(join(dir, "design.json")) || mtime(dir)).toISOString().slice(0, 10); w.dateGuess = true; }
  w.sourceStatus = f["状態"] || indexRow?.status || "";
  w.statusKey = w.sourceStatus ? statusKey(w.sourceStatus) : place === "bench" ? "検証のみ" : "不明";
  const rest = plain(w.sourceStatus).replace(/^練習（保管）・/, "");
  w.statusDetail = rest !== w.statusKey ? rest.replace(new RegExp(`^${w.statusKey}[（(]?`), "").replace(/[）)]$/, "") : "";
  return w;
}

// 旧方式の表の「内容」は人が短く書いた説明なので、README の段落より先に使う（形式だけの「（A4横（フリップ））」は使わない）
const tableDesc = (row) => (row?.desc && !/^（[^）]*(?:）[^）]*)?）$/.test(row.desc.trim()) ? plain(row.desc) : "");

// 縮小画像の元：build が作る review/thumbnail.png → review/preview.png（古い作品は thumbnail がない）
function thumbSource(dir) {
  for (const n of ["thumbnail.png", "preview.png"]) if (existsSync(join(dir, "review", n))) return join(dir, "review", n);
  return null;
}

// 作業場所の作品をすべて集め、README の作品一覧とのずれを注意として返す（assets_index.mjs も作品の場所を知るのに使う）
export function collectWorks(base) {
  const table = parseIndexTable(read(join(base, "README.md"))), works = [], warnings = [], nm = names(base);
  const row = (rel) => table.get(rel) || [...table].find(([k]) => k.split("/").pop() === rel.split("/").pop())?.[1];
  const add = (dir, rel, place) => {
    if (!existsSync(join(dir, "design.json"))) return;
    try { works.push(readWork(dir, rel, place, row(rel), nm)); }
    catch (e) { warnings.push(`\`${rel}/\` を読めませんでした：${String(e.message).split("\n")[0]}`); }
  };
  const sub = (rel) => list(join(base, rel)).filter((n) => !skip(n) && isDir(join(base, rel, n)));
  for (const n of sub("")) if (!NOT_WORKS.has(n)) add(join(base, n), n, "work");
  for (const n of sub(COMPLETE)) if (n !== ARCHIVES) add(join(base, COMPLETE, n), `${COMPLETE}/${n}`, "complete");
  for (const n of sub(`${COMPLETE}/${ARCHIVES}`)) add(join(base, COMPLETE, ARCHIVES, n), `${COMPLETE}/${ARCHIVES}/${n}`, "archive");
  for (const n of sub(BENCH)) add(join(base, BENCH, n), `${BENCH}/${n}`, "bench");

  const paths = new Set(works.map((w) => w.path));
  for (const [p] of table) {
    if (paths.has(p)) continue;
    const moved = works.filter((w) => w.name === p.split("/").pop());
    warnings.push(moved.length ? `README の作品一覧の \`${p}/\` は、実際は \`${moved.map((w) => w.path).join("・")}/\` にあります` : `README の作品一覧の \`${p}/\` が見つかりません`);
  }
  const byName = new Map();
  for (const w of works) byName.set(w.name, [...(byName.get(w.name) || []), w.path]);
  for (const [n, ps] of byName) if (ps.length > 1) warnings.push(`同じ名前の作品が ${ps.length} か所にあります（${ps.join("・")}）。道具には置き場所つきの名前で渡してください`);
  for (const w of works) {
    if (w.place === "bench") continue;
    if (w.designBroken) warnings.push(`\`${w.path}/design.json\` の書き方に誤りがあり、形式・作風を読めませんでした`);
    if (!w.readme) warnings.push(`\`${w.path}/\` に README.md がありません`);
    else if (!w.sourceStatus) warnings.push(`\`${w.path}/\` の状態が README に書かれていません`);
    if (w.sourceStatus && w.statusKey === "不明") warnings.push(`\`${w.path}/\` の状態「${plain(w.sourceStatus)}」を分類できません。作品の README の状態を ${STATUS_KEYS.slice(0, 5).join("・")} のどれかにしてください`);
    if (w.dateGuess) warnings.push(`\`${w.path}/\` の作成日が見つからないため、${w.exports.length ? "書き出したファイル" : "design.json"}の日付（${w.date}）を推定として使いました（作品の README の表に「| 作成日 | YYYY-MM-DD |」を書くと直る）`);
  }
  works.sort((a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path));
  return { works, warnings };
}

// 縮小画像を作る（元より新しい作り置きがあれば使う）。使われなくなったものは消す。Chrome で元の画像を開いて縮小して撮る
// items：[{ src（元の画像）, name（縮小画像のファイル名。.png なら背景を透かした PNG、ほかは JPG）, label（注意に出す名前）}]。できたものは item.thumb に dirRel から見た場所を入れる
export async function makeThumbFiles(base, items, { dirRel = THUMB_DIR, create = true, max = 480 } = {}) {
  const dir = join(base, dirRel), keep = new Set(), errors = [], todo = [];
  for (const it of items) {
    if (!it.src) continue;
    const out = join(dir, it.name);
    keep.add(it.name);
    if (existsSync(out) && mtime(out) >= mtime(it.src)) it.thumb = `${dirRel}/${it.name}`;
    else if (create) todo.push({ it, out });
  }
  if (todo.length) {
    mkdirSync(dir, { recursive: true });
    const browser = await openBrowser();
    try {
      const page = await browser.newPage();
      for (const { it, out } of todo) {
        try {
          await page.goto(pathToFileURL(it.src).href, { waitUntil: "load" });
          const png = it.name.endsWith(".png");   // 透明な素材は PNG にして、背景を透かす
          const size = await page.evaluate((max, png) => {
            const im = document.images[0] || document.querySelector("svg");
            const nw = im.naturalWidth || im.getBoundingClientRect().width || max, nh = im.naturalHeight || im.getBoundingClientRect().height || max;
            const s = Math.min(1, max / Math.max(nw, nh)), width = Math.max(1, Math.round(nw * s)), height = Math.max(1, Math.round(nh * s));
            const bg = png ? "transparent" : "#fff";
            document.documentElement.style.cssText = `margin:0;background:${bg}`; document.body && (document.body.style.cssText = `margin:0;background:${bg}`);
            im.style.cssText = `display:block;margin:0;width:${width}px;height:${height}px`;
            return { width, height };
          }, max, png);
          await page.setViewport(size);
          await page.screenshot({ path: out, clip: { x: 0, y: 0, ...size }, ...(png ? { type: "png", omitBackground: true } : { type: "jpeg", quality: 82 }) });
          it.thumb = `${dirRel}/${it.name}`;
        } catch (e) { errors.push(`\`${it.label}\` の縮小画像を作れませんでした：${String(e.message).split("\n")[0]}`); }
      }
    } finally { await browser.close(); }
  }
  if (create) for (const f of list(dir)) if (!keep.has(f)) rmSync(join(dir, f), { force: true });
  return errors;
}

export async function makeThumbs(base, works, { create = true, max = 480 } = {}) {
  const items = works.map((w) => ({ w, src: w.thumbSrc, name: w.path.replace(/\//g, "__") + ".jpg", label: `${w.path}/` }));
  const errors = await makeThumbFiles(base, items, { create, max });
  for (const it of items) if (it.thumb) it.w.thumb = it.thumb;
  return errors;
}

const md = (s) => String(s || "").replace(/\|/g, "／").replace(/\r?\n/g, " ");
const checkLabel = (w) => w.check + (w.check === "エラー" ? `${w.checkErrors}件` : w.check === "注意あり" ? `${w.checkWarnings}件` : "") + (w.checkStale ? "（確認画像が古い）" : "");
export function renderMarkdown(works, warnings, when) {
  const n = (k) => works.filter((w) => w.place === k).length;
  const L = [`# 作品インデックス（works_index）`, "", `> \`node tools/works_index.mjs\` が作った表です（${when}）。手で直さず、作品の README.md を直してから作り直してください。`, "",
    `作品 ${works.length} 件（作業中 ${n("work")}・完成 ${n("complete")}・保管 ${n("archive")}・検証 ${n("bench")}）。新しい順。`, "",
    "| 作品 | 作品名・内容 | 種類 | 状態 | 作成日 | 形式 | 作風・技法 | 書き出し | 検査 |", "|---|---|---|---|---|---|---|---|---|"];
  for (const w of works) L.push(`| \`${w.path}/\` | ${md([w.title, w.desc].filter(Boolean).join("：") || w.name)} | ${w.intent} | ${md([w.statusKey, w.statusDetail].filter(Boolean).join("："))} | ${w.date}${w.dateGuess ? "（推定）" : ""} | ${md(w.format)} | ${md([w.style, w.methods].filter(Boolean).join("／"))} | ${w.exports.length ? w.exports.map((x) => x.split(".").pop().toUpperCase()).filter((x, i, a) => a.indexOf(x) === i).join("・") : ""} | ${checkLabel(w)} |`);
  if (warnings.length) L.push("", "## 注意", "", ...warnings.map((w) => `- ${w}`));
  return L.join("\n") + "\n";
}

export function renderHtml(works, warnings, when, prompts = []) {
  const data = works.map(({ thumbSrc, ...w }) => w);
  const json = JSON.stringify({ works: data, warnings, when, statusOrder: STATUS_KEYS, prompts }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>作品インデックス</title>
<style>
:root { --bg:#f6f4ef; --card:#fff; --ink:#24221f; --sub:#6b665e; --line:#e2ddd3; --accent:#2f6fde; --done:#2e7d4f; --wip:#b26a00; --bad:#c0392b; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:14px/1.6 system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI","Meiryo",sans-serif; }
header { position:sticky; top:0; z-index:1; background:rgba(246,244,239,.95); border-bottom:1px solid var(--line); padding:12px 20px; }
h1 { font-size:18px; margin:0 0 8px; }
h1 small { font-weight:400; color:var(--sub); font-size:13px; margin-left:8px; }
.bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.bar input, .bar select { font:inherit; padding:6px 10px; border:1px solid var(--line); border-radius:6px; background:#fff; }
.bar input { flex:1 1 220px; min-width:0; }
#count { color:var(--sub); }
main { padding:16px 20px 40px; }
.grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:16px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:10px; overflow:hidden; display:flex; flex-direction:column; }
.thumb { display:block; position:relative; aspect-ratio:1/1; background:#ebe7de; color:var(--sub); font-size:12px; }
.thumb img { position:absolute; inset:8px; width:calc(100% - 16px); height:calc(100% - 16px); object-fit:contain; display:block; filter:drop-shadow(0 1px 3px rgba(0,0,0,.25)); }
.thumb span { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; }
@media (max-width:520px) { header, main { padding-left:16px; padding-right:16px; } .bar select { flex:1 1 40%; } }
.body { padding:10px 12px 12px; display:flex; flex-direction:column; gap:4px; flex:1; }
.name { font-family:ui-monospace,Menlo,Consolas,monospace; font-size:12px; color:var(--sub); word-break:break-all; }
.title { font-weight:700; }
.desc { color:var(--sub); font-size:12.5px; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.meta { display:flex; flex-wrap:wrap; gap:4px 8px; font-size:12px; color:var(--sub); }
.tags { display:flex; flex-wrap:wrap; gap:4px; }
.badge { display:inline-block; padding:0 8px; border-radius:99px; font-size:12px; color:#fff; background:var(--wip); }
.badge.done { background:var(--done); } .badge.plain { background:#8a847a; } .badge.bad { background:var(--bad); } .badge.line { background:none; color:var(--sub); border:1px solid var(--line); }
.links { margin-top:auto; padding-top:6px; display:flex; flex-wrap:wrap; gap:4px 12px; font-size:13px; }
.links a { color:var(--accent); text-decoration:none; }
.links a:hover { text-decoration:underline; }
details { margin-top:24px; color:var(--sub); }
.empty { padding:40px; text-align:center; color:var(--sub); }
.prompts { margin:0 0 16px; background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px 14px; color:var(--ink); }
.prompts > summary { cursor:pointer; font-weight:700; }
.prompts > summary small { font-weight:400; color:var(--sub); margin-left:8px; }
.prompt { border-top:1px solid var(--line); margin-top:10px; padding-top:10px; display:flex; flex-direction:column; gap:6px; }
.prompt h2 { font-size:15px; margin:0; }
.prompt .sub { color:var(--sub); font-size:12.5px; }
.prompt ul { margin:0; padding-left:20px; font-size:12.5px; }
.prompt pre { margin:0; padding:10px 12px; background:#f3f1ec; border:1px solid var(--line); border-radius:6px; white-space:pre-wrap; word-break:break-word; font:12px/1.55 ui-monospace,Menlo,Consolas,monospace; max-height:320px; overflow:auto; }
.prompt .row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.prompt button { font:inherit; padding:5px 14px; border:1px solid var(--accent); border-radius:6px; background:var(--accent); color:#fff; cursor:pointer; }
.prompt .done { color:var(--done); font-size:12.5px; }
.chips { display:flex; flex-wrap:wrap; gap:4px 10px; font-size:12px; color:var(--sub); }
.chip { display:inline-flex; align-items:center; gap:4px; }
.chip i { width:14px; height:14px; border-radius:3px; border:1px solid rgba(0,0,0,.15); display:inline-block; }
</style>
</head>
<body>
<header>
  <h1>作品インデックス<small id="when"></small></h1>
  <div class="bar">
    <input id="q" aria-label="作品を検索" type="search" placeholder="検索（作品名・内容・作風・技法・取引先など）">
    <select id="intent" aria-label="種類"><option value="">すべての種類</option></select>
    <select id="status" aria-label="状態"><option value="">すべての状態</option></select>
    <select id="place" aria-label="置き場所"><option value="">すべての置き場所</option></select>
    <select id="format" aria-label="形式"><option value="">すべての形式</option></select>
    <select id="style" aria-label="作風"><option value="">すべての作風</option></select>
    <select id="exp" aria-label="書き出し"><option value="">書き出し：すべて</option><option value="yes">書き出しあり</option><option value="no">書き出しなし</option></select>
    <select id="sort" aria-label="並び順"><option value="newest">作成日：新しい順</option><option value="oldest">作成日：古い順</option><option value="name">作品名順</option></select>
    <span id="count"></span>
  </div>
</header>
<main>
  <details class="prompts" id="prompts" hidden><summary>下絵の指示文（画像生成のひな形）<small id="promptCount"></small></summary><div id="promptList"></div></details>
  <div class="grid" id="grid"></div>
  <div class="empty" id="empty" hidden>条件に合う作品がありません</div>
  <details id="warn" hidden><summary>注意（<span id="warnCount"></span>件）</summary><ul id="warnList"></ul></details>
</main>
<script type="application/json" id="data">${json}</script>
<script>
const D = JSON.parse(document.getElementById("data").textContent), $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const url = (p) => p.split("/").map(encodeURIComponent).join("/");
$("when").textContent = "作成 " + D.when + "・" + D.works.length + "件";
const opt = (id, values) => { for (const v of values) $(id).insertAdjacentHTML("beforeend", "<option>" + esc(v) + "</option>"); };
const present = (order, key) => order.filter((v) => D.works.some((w) => w[key] === v));
const styles = (w) => (w.style || "").split(/・| × /).filter(Boolean);
opt("intent", present(["販促", "アート", "検証"], "intent"));
opt("status", present(D.statusOrder, "statusKey"));
opt("place", present(["作業中", "完成", "保管", "検証"], "placeName"));
opt("format", [...new Set(D.works.map((w) => w.format).filter(Boolean))].sort());
opt("style", [...new Set(D.works.flatMap(styles))].sort((a, b) => a.localeCompare(b, "ja")));
function card(w) {
  const open = w.html ? url(w.path) + "/index.html" : "";
  const exp = w.exports.map((x) => '<a href="' + url(w.path) + "/export/" + url(x) + '" title="' + esc(x) + '">' + esc(x.split(".").pop().toUpperCase()) + "</a>").join("・");
  const links = [open && '<a href="' + open + '">作品を開く</a>', w.preview && '<a href="' + url(w.path) + '/review/preview.png">確認画像</a>', exp && "<span>書き出し：" + exp + "</span>", w.readme && '<a href="' + url(w.path) + '/README.md">README</a>'].filter(Boolean).join("");
  const meta = [w.date + (w.dateGuess ? "（推定）" : ""), w.format, w.style, w.methods && "技法 " + w.methods, w.client && "取引先 " + w.client].filter(Boolean).map((m) => "<span>" + esc(m) + "</span>").join("");
  const st = w.statusKey === "書き出し済み" || w.statusKey === "承認済み" ? " done" : w.statusKey === "不明" || w.statusKey === "検証のみ" ? " plain" : "";
  const ck = w.check === "エラー" ? " bad" : w.check === "問題なし" ? " done" : " plain";
  const ckText = w.check + (w.check === "エラー" ? " " + w.checkErrors + "件" : w.check === "注意あり" ? " " + w.checkWarnings + "件" : "") + (w.checkStale ? "・確認画像が古い" : "");
  const img = w.thumb ? '<img loading="lazy" alt="" src="' + url(w.thumb) + '">' : "<span>画像なし</span>";
  return '<article class="card"><' + (open ? 'a class="thumb" href="' + open + '"' : 'div class="thumb"') + ">" + img + "</" + (open ? "a" : "div") + '><div class="body">' +
    '<div class="tags"><span class="badge' + st + '">' + esc(w.statusKey) + '</span><span class="badge line">' + esc(w.intent) + '</span><span class="badge line">' + esc(w.placeName) + '</span><span class="badge' + ck + '" title="検査（build）の結果">検査：' + esc(ckText) + "</span></div>" +
    (w.statusDetail ? '<div class="desc">' + esc(w.statusDetail) + "</div>" : "") + '<div class="name">' + esc(w.path) + "/</div>" + (w.title ? '<div class="title">' + esc(w.title) + "</div>" : "") + (w.desc ? '<div class="desc" title="' + esc(w.desc) + '">' + esc(w.desc) + "</div>" : "") +
    '<div class="meta">' + meta + '</div><div class="links">' + links + "</div></div></article>";
}
function show() {
  const q = $("q").value.trim().toLowerCase().split(/\\s+/).filter(Boolean), v = (id) => $(id).value;
  const hit = D.works.filter((w) => (!v("intent") || w.intent === v("intent")) && (!v("status") || w.statusKey === v("status")) && (!v("place") || w.placeName === v("place")) &&
    (!v("format") || w.format === v("format")) && (!v("style") || styles(w).includes(v("style"))) && (!v("exp") || (v("exp") === "yes") === w.exports.length > 0) &&
    q.every((k) => [w.path, w.title, w.desc, w.statusKey, w.statusDetail, w.intent, w.style, w.methods, w.client, w.use, w.user, w.format].join(" ").toLowerCase().includes(k)));
  const byDate = (a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path);
  const sort = v("sort");
  hit.sort(sort === "name" ? (a, b) => (a.title || a.name).localeCompare(b.title || b.name, "ja") || a.path.localeCompare(b.path) : sort === "oldest" ? (a, b) => -byDate(a, b) : byDate);
  $("grid").innerHTML = hit.map(card).join(""); $("empty").hidden = hit.length > 0; $("count").textContent = hit.length + " / " + D.works.length + "件";
}
for (const id of ["q", "intent", "status", "place", "format", "style", "exp", "sort"]) $(id).addEventListener("input", show);
// 下絵の指示文：全文とコピーのボタン（ダブルクリックで開いた一覧でもコピーできるよう、使えなければ選択してコピーする）
function copyText(text, done) {
  const fallback = () => { const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select(); let r = false; try { r = document.execCommand("copy"); } catch (e) {} t.remove(); done(r); };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => done(true), fallback); else fallback();
}
if (D.prompts.length) {
  $("prompts").hidden = false; $("promptCount").textContent = D.prompts.length + "件・〈 〉を書き換えて使う（「選ぶ」の欄は候補から1つ）";
  $("promptList").innerHTML = D.prompts.map((p, i) => '<section class="prompt"><h2>' + esc(p.name) + "</h2>" +
    (p.use ? '<div class="sub">' + esc(p.use) + "</div>" : "") +
    '<div class="sub">' + [p.tool && "生成：" + p.tool, p.save && "置き場所：" + p.save, "出典（道具・指示文・日付）は作品の README の素材欄へ"].filter(Boolean).map(esc).join("　") + "</div>" +
    ((p.fill || []).length ? "<ul>" + p.fill.map((f) => "<li><b>" + esc(f.key) + "</b>　" + esc(f.hint) + ((f.options || []).length ? "<br>選ぶ：" + f.options.map(esc).join("／") : "") + ((f.notes || []).length ? "<br><small>" + f.notes.map(esc).join("／") + "</small>" : "") + "</li>").join("") + "</ul>" : "") +
    ((p.colors || []).length ? '<div class="chips">' + p.colors.map((c) => '<span class="chip"><i style="background:' + esc(c.hex) + '"></i>' + esc(c.part) + " " + esc(c.hex) + "</span>").join("") + "</div>" : "") +
    '<pre id="promptText' + i + '">' + esc(p.text) + "</pre>" +
    '<div class="row"><button type="button" data-copy="' + i + '">指示文をコピー</button><span class="done" id="promptDone' + i + '"></span></div>' +
    ((p.tips || []).length ? "<ul>" + p.tips.map((t) => "<li>" + esc(t) + "</li>").join("") + "</ul>" : "") + "</section>").join("");
  $("promptList").addEventListener("click", (e) => {
    const i = e.target.getAttribute && e.target.getAttribute("data-copy"); if (i == null) return;
    copyText(D.prompts[i].text, (ok) => { $("promptDone" + i).textContent = ok ? "コピーしました" : "コピーできませんでした。上の全文を選んでコピーしてください"; });
  });
}
if (D.warnings.length) { $("warn").hidden = false; $("warnCount").textContent = D.warnings.length; $("warnList").innerHTML = D.warnings.map((w) => "<li>" + esc(w.replace(/\`/g, "")) + "</li>").join(""); }
show();
</script>
</body>
</html>
`;
}

export async function buildIndex(base, { thumbs = true, now = new Date() } = {}) {
  const { works, warnings } = collectWorks(base);
  const errors = await makeThumbs(base, works, { create: thumbs });
  const p = (n) => String(n).padStart(2, "0");
  const when = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`;
  const pr = loadPrompts(base);
  const all = [...warnings, ...errors, ...(pr.warning ? [pr.warning] : [])];
  writeFileSync(join(base, OUT_HTML), renderHtml(works, all, when, pr.prompts));
  writeFileSync(join(base, OUT_MD), renderMarkdown(works, all, when));
  return { works, warnings: all };
}

// 道具（new_work・build・export・complete）の最後に呼ぶ。一覧の失敗は道具の結果（終了コード）を変えず、知らせるだけ
// テンプレート開発用のフォルダ（dev_progress.md がある所）と、環境変数 WORKS_INDEX=off のときは作らない
export async function refreshIndex(base = ROOT) {
  if (process.env.WORKS_INDEX === "off" || existsSync(join(base, "dev_progress.md"))) return null;
  try {
    const r = await buildIndex(base);
    console.log(`作品一覧を更新しました：${OUT_HTML}（${r.works.length}件）`);
    return r;
  } catch (e) {
    console.log(`△ 作品一覧（${OUT_HTML}）を更新できませんでした：${String(e.message).split("\n")[0]}。作品そのものには影響しません。node tools/works_index.mjs で作り直してください`);
    return null;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), base = resolve(args.find((a) => !a.startsWith("--")) || ROOT);
  if (!isDir(base)) { console.error(`エラー：フォルダが見つかりません：${base}`); process.exit(1); }
  const { works, warnings } = await buildIndex(base, { thumbs: !args.includes("--no-thumbs") });
  const n = (k) => works.filter((w) => w.place === k).length;
  console.log(`作品インデックスを作りました：${join(base, OUT_HTML)}（${works.length}件。作業中 ${n("work")}・完成 ${n("complete")}・保管 ${n("archive")}・検証 ${n("bench")}）`);
  console.log(`AI 用の表：${join(base, OUT_MD)}`);
  if (warnings.length) { console.log(`\n注意（${warnings.length}件）：`); for (const w of warnings) console.log("△ " + w.replace(/`/g, "")); }
}
