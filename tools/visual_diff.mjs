// 見た目の回帰比較：代表作品を組み立てた画像を「基準」として残し、道具・部品を直した後に同じ作品を組み立てて比べる（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：
//   node tools/visual_diff.mjs save    [作品…]   … 今の道具で組み立てた画像を基準として残す（直す前に実行する）
//   node tools/visual_diff.mjs compare [作品…]   … 基準と比べる。変わった作品があれば終了コード 1 で、差分の画像を作る
//   作品を省くと、下の DEFAULT_WORKS（販促・アート・mm・px・写真・イラスト・手描き風・生成スクリプトを含む代表作品。
//   作業場所の _visual_diff/works.json があればそちら）
//   作品の名前は作業場所（graphics_workspace。このフォルダに complete/ があればここ）から見た場所。例：complete/dot_migration
// 置き場所：作業場所の _visual_diff/base/（基準）・_visual_diff/diff/（差分：変わった所が赤、変わらない所は薄い灰色）
// - 作品フォルダには何も書き込まない（組み立て用の一時ファイルは _visual_diff/_render/ に作る）。design.json も読むだけ
// - 比べる画像は横 WIDTH px。Chrome は GPU を使わずに描く（GPU の描画は縁の画素が読み込み後しばらく揺れるため）
// - 色の差が THRESHOLD 以下の画素と、変わった画素が全体の MAX_RATIO 以下のときは「変化なし」とする（文字の縁のわずかな揺れを拾わない）
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, fail, loadDesign, loadAssets, openBrowser, renderDesign } from "./lib.mjs";

export const WORKSPACE = existsSync(join(ROOT, "complete")) || !existsSync(resolve(ROOT, "..", "graphics_workspace")) ? ROOT : resolve(ROOT, "..", "graphics_workspace");
// 作業場所に _visual_diff/works.json（作品の名前の配列）があれば、こちらの代わりにそれを使う（手元の作品で比べたいとき）
const LOCAL_WORKS = join(WORKSPACE, "_visual_diff", "works.json");
export const DEFAULT_WORKS = existsSync(LOCAL_WORKS) ? JSON.parse(readFileSync(LOCAL_WORKS, "utf8")) : [
  "complete/archives/sample_pop",    // 型で組んだ販促（帯・価格・一覧・バッジ・イラスト・放射）
  "complete/template_intro",        // 生成スクリプト（gen）と写真
  "lib_bench/r4_parts_sketch",       // 部品の手描き風（sketch）
  "complete/bloom_from_frame",       // アート・生成スクリプト（Paper.js・Rough.js）・A4縦
  "complete/dot_migration",          // アート・SNS（px）
  "complete/colliding_pulses",       // アート・SNS縦（px）・グラデーション・gen
];
export const WIDTH = 1200, THRESHOLD = 40, MAX_RATIO = 0.0005;
const OUT = join(WORKSPACE, "_visual_diff");
const key = (name) => name.replace(/[\\/]/g, "__") + ".png";

export const diffBrowser = () => openBrowser({ extraArgs: ["--disable-gpu"] });

// design.json を組み立てて、横 width px の PNG（Buffer）にする。tmp：組み立て用の一時フォルダ（作品フォルダの外）
export async function shoot(browser, design, assets, { width = WIDTH, tmp = join(OUT, "_render") } = {}) {
  const r = await renderDesign(browser, tmp, design, assets);
  try {
    await r.page.evaluate(() => document.fonts.ready);
    await r.page.setViewport({ width, height: Math.round((width * r.H) / r.W) });
    await r.page.evaluate((w) => { const s = document.querySelector("svg"); s.style.width = w + "px"; s.style.height = "auto"; s.style.display = "block"; }, width);
    await r.page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    return { png: Buffer.from(await r.page.screenshot()), errors: r.errors };
  } finally { await r.page.close(); rmSync(join(tmp, "review", "_render.html"), { force: true }); }
}

// 2枚の PNG を比べる。{ changed, pixels, ratio, box（変わった範囲。画像の左上からの %）, size（大きさが違うとき）, png（差分の画像） }
export async function diff(browser, a, b) {
  const page = await browser.newPage();
  try {
    const r = await page.evaluate(async (a, b, T) => {
      const load = async (s) => { const im = new Image(); im.src = s; await im.decode(); return im; };
      const [A, B] = [await load(a), await load(b)];
      if (A.naturalWidth !== B.naturalWidth || A.naturalHeight !== B.naturalHeight) return { size: [A.naturalWidth, A.naturalHeight, B.naturalWidth, B.naturalHeight] };
      const w = A.naturalWidth, h = A.naturalHeight, c = document.createElement("canvas");
      c.width = w; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(A, 0, 0); const pa = x.getImageData(0, 0, w, h).data;
      x.clearRect(0, 0, w, h); x.drawImage(B, 0, 0); const pb = x.getImageData(0, 0, w, h).data;
      const out = x.createImageData(w, h), o = out.data;
      let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let i = 0; i < pa.length; i += 4) {
        const d = Math.max(Math.abs(pa[i] - pb[i]), Math.abs(pa[i + 1] - pb[i + 1]), Math.abs(pa[i + 2] - pb[i + 2]), Math.abs(pa[i + 3] - pb[i + 3]));
        if (d > T) {
          n++; o[i] = 230; o[i + 1] = 30; o[i + 2] = 30; o[i + 3] = 255;
          const p = i / 4, px = p % w, py = (p - px) / w;
          if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
        } else { const g = 215 + ((pa[i] + pa[i + 1] + pa[i + 2]) / 3) * 0.15; o[i] = o[i + 1] = o[i + 2] = g; o[i + 3] = 255; }
      }
      x.putImageData(out, 0, 0);
      return { pixels: n, total: w * h, box: n ? [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h].map((v) => Math.round(v * 1000) / 10) : null, png: n ? c.toDataURL("image/png") : null };
    }, `data:image/png;base64,${a.toString("base64")}`, `data:image/png;base64,${b.toString("base64")}`, THRESHOLD);
    if (r.size) return { changed: true, size: r.size };
    const ratio = r.pixels / r.total;
    return { changed: ratio > MAX_RATIO, pixels: r.pixels, ratio, box: r.box, png: r.png ? Buffer.from(r.png.split(",")[1], "base64") : null };
  } finally { await page.close(); }
}

const load = (name) => {
  const dir = resolve(WORKSPACE, name);
  if (!existsSync(join(dir, "design.json"))) return { error: `${name}/design.json がありません` };
  const { design } = loadDesign(relative(ROOT, dir));
  return { design, assets: loadAssets(dir, design).assets };
};

export async function run(command, names = DEFAULT_WORKS) {
  if (!["save", "compare"].includes(command)) fail("save（基準を残す）か compare（基準と比べる）を指定してください");
  mkdirSync(join(OUT, "base"), { recursive: true });
  const browser = await diffBrowser(), lines = [];
  let bad = 0;
  try {
    for (const name of names) {
      const w = load(name);
      if (w.error) { lines.push(`✕ ${w.error}`); bad++; continue; }
      const { png } = await shoot(browser, w.design, w.assets), base = join(OUT, "base", key(name)), out = join(OUT, "diff", key(name));
      if (command === "save") { writeFileSync(base, png); lines.push(`○ ${name}：基準を残しました`); continue; }
      if (!existsSync(base)) { lines.push(`✕ ${name}：基準がありません（直す前に node tools/visual_diff.mjs save ${name}）`); bad++; continue; }
      const d = await diff(browser, readFileSync(base), png);
      rmSync(out, { force: true });
      if (d.size) { lines.push(`✕ ${name}：画像の大きさが変わりました（${d.size[0]}×${d.size[1]} → ${d.size[2]}×${d.size[3]}）`); bad++; continue; }
      if (d.png) { mkdirSync(join(OUT, "diff"), { recursive: true }); writeFileSync(out, d.png); }
      const where = d.box ? `。範囲：左 ${d.box[0]}%・上 ${d.box[1]}% 〜 左 ${d.box[2]}%・上 ${d.box[3]}%` : "";
      if (d.changed) { lines.push(`✕ ${name}：見た目が変わりました（${d.pixels} 画素・${(d.ratio * 100).toFixed(2)}%${where}）差分：${relative(ROOT, out)}`); bad++; }
      else lines.push(`○ ${name}：変化なし${d.pixels ? `（縁のわずかな差 ${d.pixels} 画素）` : ""}`);
    }
  } finally { await browser.close(); rmSync(join(OUT, "_render"), { recursive: true, force: true }); }
  return { lines, bad };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...names] = process.argv.slice(2);
  const { lines, bad } = await run(command, names.length ? names : DEFAULT_WORKS);
  console.log(`見た目の回帰比較（${command === "save" ? "基準を残す" : "基準と比べる"}・作業場所 ${relative(ROOT, WORKSPACE) || "."}）`);
  for (const l of lines) console.log("  " + l);
  if (command === "compare") console.log(bad ? `変わった・比べられなかった作品：${bad} 件` : "すべて変化なし");
  process.exitCode = bad ? 1 : 0;
}
