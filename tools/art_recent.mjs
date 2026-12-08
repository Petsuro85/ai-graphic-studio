// アート作品の描き方（技法）・作風・構想が、過去の作品と続いていないかを確かめる（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：
//   node tools/art_recent.mjs recent                  … 直近6つのアート作品の作風・技法・構想（一枚の仕組み）と、まだ使っていない技法
//   node tools/art_recent.mjs check <技法id,…>        … 予定の技法が続いているか（直前の作品と同じ、直近6作品で2回以上、または過去のどれかの作品と同じ組み合わせ）
// 作品の design.json の design.artStyle（作風id の一覧）と design.methods（技法id の一覧。styles/art_methods.json）・design.roles（技法ごとの持ち場。recent に添える）、
// 作品 README の注文書の「■ 一枚の仕組み」を読む
// 作成日の新しい順。作成日・状態は作品 README の項目の表（| 作成日 |・| 状態 |）から読み、なければ直下 README の旧方式の作品一覧の表から補う。
// 注文書確認中の作品と、design.intent が art でない作品は比べない。探す場所は直下と complete/（palette と同じ）
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "./lib.mjs";

export const RECENT = 6;
export const readMethods = () => JSON.parse(readFileSync(join(ROOT, "styles", "art_methods.json"), "utf8")).methods;
const methodName = (id) => readMethods().find((m) => m.id === id)?.name ?? id;

// 作品 README の注文書から「■ 一枚の仕組み」の採用案だけを取り出す（ほかの2案は除く）
export function conceptOf(dir) {
  const readme = join(dir, "README.md");
  if (!existsSync(readme)) return "";
  const line = readFileSync(readme, "utf8").match(/^■ 一枚の仕組み：(.*)$/m)?.[1] || "";
  return line.replace(/（ほかの2案[\s\S]*$/, "").trim();
}

// count を省くと、すべてのアート作品を新しい順に返す
const field = (text, key) => ((text.replace(/<!--[\s\S]*?-->/g, "").match(new RegExp(`^\\|\\s*${key}\\s*\\|\\s*([^|]*?)\\s*\\|`, "m")) || [])[1] || "").trim();
export function recentArt(dir = ROOT, count = Infinity) {
  const readme = join(dir, "README.md"), table = new Map();
  if (existsSync(readme)) for (const line of readFileSync(readme, "utf8").split("\n")) {
    const m = line.match(/^\|\s*`((?:complete\/)?[a-z0-9_]+)\/`\s*\|.*\|\s*([^|]*?)\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*$/);
    if (m && !table.has(m[1].split("/").pop())) table.set(m[1].split("/").pop(), { status: m[2], date: m[3] });
  }
  const dirs = (sub) => existsSync(join(dir, sub)) ? readdirSync(join(dir, sub), { withFileTypes: true }).filter((d) => d.isDirectory() && !/^[._]/.test(d.name)).map((d) => (sub ? `${sub}/${d.name}` : d.name)) : [];
  const rows = [...dirs(""), ...dirs("complete")].filter((name) => name !== "complete" && existsSync(join(dir, name, "design.json"))).map((name) => {
    const own = existsSync(join(dir, name, "README.md")) ? readFileSync(join(dir, name, "README.md"), "utf8") : "", old = table.get(name.split("/").pop()) || {};
    return { name, status: field(own, "状態") || old.status || "", date: (field(own, "作成日").match(/\d{4}-\d{2}-\d{2}/) || [old.date])[0] };
  }).filter((w) => w.date && w.status !== "注文書確認中");
  const time = (w) => statSync(join(dir, w.name, "design.json")).mtimeMs;
  return rows.sort((a, b) => b.date.localeCompare(a.date) || time(b) - time(a))
    .map((w) => { try { return { ...w, design: JSON.parse(readFileSync(join(dir, w.name, "design.json"), "utf8")).design || {} }; } catch { return { ...w, design: {} }; } })
    .filter((w) => w.design.intent === "art")
    .slice(0, count)
    .map(({ design, ...w }) => ({ ...w, artStyle: design.artStyle || [], methods: design.methods || [], roles: design.roles || {}, concept: conceptOf(join(dir, w.name)) }));
}

// 続いている技法：直前の作品と同じ、または直近の作品で2回以上。
// さらに、過去のどれかの作品の技法（2つ以上）をすべて含む組み合わせも知らせる（理由の一覧。空なら続いていない）
export function methodOverlaps(ids, all) {
  const out = [], recent = all.slice(0, RECENT);
  for (const id of ids) {
    const used = recent.filter((w) => w.methods.includes(id)).map((w) => w.name);
    if (recent[0]?.methods.includes(id)) out.push(`「${methodName(id)}」は直前の作品（${recent[0].name}）と同じ`);
    else if (used.length >= 2) out.push(`「${methodName(id)}」が直近${used.length}作品で使われている（${used.join("・")}）`);
  }
  for (const w of all) {
    if (w.methods.length >= 2 && w.methods.every((m) => ids.includes(m))) {
      out.push(`${w.name}（${w.date}）と同じ組み合わせ（${w.methods.map(methodName).join("＋")}）${w.concept ? `。その構想：${w.concept}` : ""}`);
    }
  }
  return out;
}

const cut = (s, n = 90) => (s.length > n ? s.slice(0, n) + "…" : s);
const line = (w) => `- ${w.name}（${w.date}）：作風 ${w.artStyle.join("・") || "なし"}／技法 ${w.methods.map((m) => (w.roles[m] ? `${methodName(m)}（${w.roles[m]}）` : methodName(m))).join("・") || "記録なし"}${w.concept ? `\n    構想：${cut(w.concept)}` : ""}`;
export function run(args, dir = ROOT) {
  const [command, list] = args, all = recentArt(dir), recent = all.slice(0, RECENT), methods = readMethods();
  const unused = methods.filter((m) => !recent.some((w) => w.methods.includes(m.id)));
  if (command === "recent") {
    if (!recent.length) return "比べるアート作品がありません";
    return [`直近${recent.length}つのアート作品（構想も、同じ発想を繰り返さないために見る）：`, ...recent.map(line), "", "直近で使っていない技法（styles/art_methods.json）：", ...unused.map((m) => `- ${m.id}「${m.name}」：${m.summary}`)].join("\n");
  }
  if (command === "check") {
    const ids = (list || "").split(",").filter(Boolean);
    const bad = ids.filter((id) => !methods.some((m) => m.id === id));
    if (!ids.length || bad.length) throw new Error(`技法id を , 区切りで指定してください（${bad.length ? `ない id：${bad.join("・")}。` : ""}一覧は node tools/catalog.mjs artmethods）`);
    const hit = methodOverlaps(ids, all);
    if (!hit.length) return `予定の技法：${ids.map(methodName).join("・")}\n過去のアート作品と続いていません`;
    return [`予定の技法：${ids.map(methodName).join("・")}`, "続いています：", ...hit.map((h) => `- ${h}`), "", "直近で使っていない技法：", ...unused.slice(0, 8).map((m) => `- ${m.id}「${m.name}」：${m.summary}`)].join("\n");
  }
  throw new Error("recent・check のどちらかを指定してください");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(run(process.argv.slice(2))); }
  catch (e) { console.error("エラー：" + e.message); process.exitCode = 1; }
}
