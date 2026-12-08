// 作品の生成スクリプト（作品/source/generate.mjs）を実行し、custom 要素の中身を作り直す（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/generate.mjs <作品名> [--build]   書き出し済みは complete/<作品名>
//   --build を付けると、続けて build.mjs で組み立てる（作品一覧も作り直す。承認・書き出しはしない）
//
// 生成スクリプトの形：
//   export default ({ design, gen }) => ({ "<custom 要素の id>": { svg: "<path …/>…", params: { 条件 } }, "<image 要素の id>": gen.texture(…), … })
//   design は design.json の複製（書き換えても design.json には残らない）。gen は tools/gen.mjs の部品
//   svg だけの文字を返してもよい。条件は gen.params("<要素の id>", { 初期値 }) で読む（design.json の gen.params に書いた値が初期値に重なり、記録される）
//   params を返してもよい（古い書き方。gen.params を使ったときはそちらを記録する）
//   image 要素には { png: { w, h, data（RGBA） } }（gen.texture の戻り値など）を返せる。作品の assets/gen/ に PNG を書き、その要素の src にする
//
// 確かめること（1つでも問題があれば、何も書き込まずに止まる）：
//   返した id の要素があり、custom であること・中身が空でないこと・使えるタグだけで文字（<text>）を含まないこと
// 書き込むもの：custom の中身は作品の assets/gen/<名前>.svg に書き、要素には svgFile（その場所）を入れる（design.json を軽く保つ）
//   image 要素は assets/gen/<名前>.png と src・images の名前。作り方の記録 gen = { script, seed, params, lib, sig（作り方の印） }
//   ほかの要素・product・store には触らない
//
// 古い形（design.json を自分で書き換えるスクリプト）は、これまでどおり node <作品名>/source/generate.mjs で実行する
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { fail, loadDesign, HEAVY_MB } from "./lib.mjs";
import { makeGen, checkSvg, LIB, loadArt, GEN_DIR, genName, wrapSvg, genSignature, inputsOf, watchReads, readPointer } from "./gen.mjs";
import { execFileSync } from "node:child_process";
import { encodePng } from "./png.mjs";
import { pageSize } from "./page.mjs";

const SCRIPT = "source/generate.mjs";

export async function generate(name) {
  // 形の確認だけに使う（取引先の基準などが足されているので、書き込みには使わない）。生成した中身は読まない（消えていても作り直せる）
  const { dir } = loadDesign(name, { contents: false });
  const file = join(dir, "design.json"), script = join(dir, SCRIPT);
  if (!existsSync(script)) fail(`${name}/${SCRIPT} がありません`);
  if (!/export\s+default\b/.test(readFileSync(script, "utf8")))
    fail(`${name}/${SCRIPT} は古い形のスクリプトです（design.json を自分で書き換える形）。これまでどおり node ${name}/${SCRIPT} で実行してください`);

  const design = JSON.parse(readFileSync(file, "utf8"));
  const elements = new Map(design.layers.flatMap((l) => l.elements || []).map((e) => [e.id, e]));
  const seeds = new Map(), used = new Map(), usedDefaults = new Map(), reads = new Set(), notes = [];
  const mod = await import(pathToFileURL(script).href);
  if (typeof mod.default !== "function") fail(`${name}/${SCRIPT} の export default が関数ではありません`);
  let out;
  await loadArt();   // 筆の線・色・ノイズ・点描・紙の質感の道具（使わないスクリプトでも読むだけ）
  // 生成に使った設定（配色・形式・素材の名前など）を記録し、あとで変えたのに作り直していなければ注意する（読んだ所だけ。gen・svg・svgFile は除く）
  const uses = new Set();
  const watched = (obj, keep) => watchReads(obj, (p) => { if (keep(p)) uses.add(p); });
  try { out = await mod.default({ design: watched(structuredClone(design), () => true), gen: makeGen(watched(design, (p) => /^\/(format|images)\//.test(p)), seeds, { dir, params: used, defaults: usedDefaults, reads, notes }) }); }
  catch (e) { fail(`生成スクリプトの実行中に止まりました：${e.message}`); }
  if (!out || typeof out !== "object" || Array.isArray(out) || !Object.keys(out).length) fail("生成スクリプトが何も返していません（{ \"要素の id\": { svg } } の形で返してください）");

  const problems = [], results = [], images = [];
  for (const [id, v] of Object.entries(out)) {
    const e = elements.get(id);
    if (!e) { problems.push(`${id}：この id の要素が design.json にありません`); continue; }
    if (v && typeof v === "object" && v.png) {
      const p = v.png;
      if (e.type !== "image") { problems.push(`${id}：画像（png）を返せるのは image 要素だけです（この要素は ${e.type}）`); continue; }
      if (!(p.w > 0 && p.h > 0) || !p.data || p.data.length !== p.w * p.h * 4) { problems.push(`${id}：png の w・h・data（w×h×4 の RGBA）が合っていません`); continue; }
      images.push({ e, p, params: v.params });
      continue;
    }
    if (e.type !== "custom") { problems.push(`${id}：custom ではない要素（${e.type}）は書き換えられません`); continue; }
    const svg = typeof v === "string" ? v : v?.svg;
    for (const p of checkSvg(svg)) problems.push(`${id}：${p}`);
    results.push({ e, svg, params: typeof v === "object" ? v.params : undefined });
  }
  // 生成物の名前は id の 32bit の印なので、まれに別の id と同じ名前になる（上書きして別の要素の中身が入れ替わる）
  const names = new Map();
  for (const other of elements.keys()) { const k = genName(other); names.set(k, [...(names.get(k) || []), other]); }
  for (const id of Object.keys(out)) {
    if (!elements.has(id)) continue;
    const key = genName(id), same = names.get(key).filter((o) => o !== id);
    if (same.length) problems.push(`${id}：生成物の名前（${key}）が要素「${same.join("」「")}」と同じになります。どちらかの id を変えてください`);
    const img = out[id]?.png && design.images?.[key];
    if (img && img !== `${GEN_DIR}/${key}.png`) problems.push(`${id}：生成物の名前（${key}）が images の別の素材（${img}）と同じです。images の名前を変えてください`);
  }
  if (problems.length) fail(`生成した中身に問題があるので、design.json は書き換えていません\n  ${problems.join("\n  ")}`);

  // 生成物は作品の assets/gen/ に、要素の id から決まる名前で書く（日本語の id でもファイル名は英数字）
  const scriptText = readFileSync(script, "utf8");
  const page = pageSize(design.format);
  mkdirSync(join(dir, ...GEN_DIR.split("/")), { recursive: true });
  // 読み込んだファイル（写真・マスク・ひな形）の中身の印。どの要素に使ったかは分からないので、この回で作った要素すべてに記録する
  const inputs = inputsOf(dir, reads);
  const record = (e, params) => {
    e.gen = { script: SCRIPT, seed: seeds.get(e.id), params: used.get(e.id) ?? params, lib: LIB, inputs };
    if (e.gen.seed === undefined) delete e.gen.seed;
    if (e.gen.params === undefined) delete e.gen.params;
    if (usedDefaults.has(e.id)) e.gen.defaults = usedDefaults.get(e.id); else delete e.gen.defaults;   // 次に初期値が変わったかを知るため
    if (!Object.keys(inputs).length) delete e.gen.inputs;
    e.gen.sig = genSignature(scriptText, e.gen);
  };
  for (const { e, p, params } of images) {
    const key = genName(e.id), rel = `${GEN_DIR}/${key}.png`;
    writeFileSync(join(dir, rel), encodePng(p.w, p.h, p.data));
    design.images = { ...(design.images || {}), [key]: rel };
    e.src = key;
    record(e, params);
    results.push({ e, image: rel });
  }
  for (const { e, svg, params } of results.filter((r) => !r.image)) {
    const rel = `${GEN_DIR}/${genName(e.id)}.svg`;
    writeFileSync(join(dir, rel), wrapSvg(svg, page[0], page[1]));
    delete e.svg;
    e.svgFile = rel;
    record(e, params);
  }
  // 読んだ設定の値は、書き込みを終えた design から取る（組み立てのときに比べるのと同じ形）
  const usesNow = uses.size ? Object.fromEntries([...uses].sort().map((p) => [p, readPointer(design, p)])) : null;
  for (const { e } of results) { if (usesNow) e.gen.uses = usesNow; else delete e.gen.uses; }
  const text = JSON.stringify(design, null, 2) + "\n";
  writeFileSync(file, text);
  return { ids: results.map((r) => r.e.id), images: results.filter((r) => r.image).map((r) => r.image), kb: Math.round(Buffer.byteLength(text) / 1024), notes: [...new Set(notes)] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const name = process.argv.slice(2).find((a) => !a.startsWith("--")), build = process.argv.includes("--build");
  const { ids, images, kb, notes } = await generate(name);
  console.log(`作り直しました：${ids.join("・")}（中身は ${GEN_DIR}/。design.json ${kb} KB）`);
  if (images.length) console.log(`  画像：${images.join("・")}`);
  for (const n of notes) console.log(`  △ ${n}`);   // 部品からの注意（下絵の崩れのおそれなど）
  if (kb > HEAVY_MB * 1024) console.log(`  △ design.json が ${HEAVY_MB}MB を超えています。座標の桁・点の数を減らしてください`);
  if (build) {
    try { process.stdout.write(execFileSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "build.mjs"), name], { stdio: ["ignore", "pipe", "inherit"] })); }
    catch (e) { process.stdout.write(e.stdout || ""); process.exitCode = e.status || 1; }
  } else console.log(`続けて node tools/build.mjs ${name} で組み立てて確かめてください（--build を付けると続けて組み立てる）`);
}
