// スタイル（見た目）と型（レイアウト）を選んで、作品の design.json を組み立てる（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/compose.mjs <作品フォルダ名> <スタイルid> <型id>
//   作品の design.json から product・store・images・title・format・client を引き継ぎ、colors・fonts・layers を作り直す
//   作り直す前の design.json は review/design_before_compose.json に残す
//   型で決まった配置を手で直した後に使うと、その直しは消える（新規作成とスタイル・型の変更のときだけ使う）
// 型は形式（A4縦・A4横・SNS正方形・SNS縦）ごとにある。作品の format に合う型だけを使える
// スタイルの飾りの数値は A4縦（210×297mm）で書いてあり、ここで形式に合わせて換算する
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, fail } from "./lib.mjs";

const read = (f) => JSON.parse(readFileSync(join(ROOT, "styles", f), "utf8"));
export const catalog = () => { const l = read("layouts.json"); return { ...read("styles.json"), layouts: l.layouts, formats: l.formats }; };

// 作品の format がどの形式か（A4縦・A4横・SNS正方形・SNS縦）
export function formatOf(f, formats = catalog().formats) {
  return formats.find((x) => (x.format.unit === "px"
    ? f.unit === "px" && x.format.widthPx === f.widthPx && x.format.heightPx === f.heightPx
    : f.unit !== "px" && x.format.size === f.size && (x.format.orientation || "portrait") === (f.orientation || "portrait")));
}

// 形式の大きさ。k は線の太さ・間隔の倍率、sx・sy は位置の倍率（A4縦の mm から）
function scales(fm) {
  const f = fm.format, px = f.unit === "px";
  const [W, H] = px ? [f.widthPx, f.heightPx] : f.orientation === "landscape" ? [297, 210] : [210, 297];
  return { W, H, k: px ? Math.min(W, H) / 210 : 1, sx: W / 210, sy: H / 297, top: fm.footerTop };
}
const dash = (d, k) => d && String(d).split(/\s+/).map((v) => Math.round(v * k * 100) / 100).join(" ");

function scaleDeco(deco, k) {
  const d = structuredClone(deco);
  if (d.outline) d.outline.width *= k;
  if (d.shadow) { d.shadow.dx *= k; d.shadow.dy *= k; }
  if (d.panel) { if (d.panel.radius) d.panel.radius *= k; if (d.panel.strokeWidth) d.panel.strokeWidth *= k; d.panel.dash = dash(d.panel.dash, k); }
  for (const key of ["badge", "ribbon"]) if (d[key]) { if (d[key].strokeWidth) d[key].strokeWidth *= k; if (d[key].notch) d[key].notch *= k; }
  return d;
}

// 背景の飾り。deco.background は1つでも、重ねる順（下から）の一覧でもよい。模様は下の帯（top）より上にだけ描く
function background(deco, s) {
  const { k, sx, sy, W, top } = s, list = [deco.background || {}].flat(), els = [];
  for (const [i, b] of list.entries()) {
    const n = list.length > 1 ? `_${i + 1}` : "";
    const c = b.color || "pattern";
    if (b.type === "rays") els.push({ id: "放射線" + n, type: "rays", cx: b.cx * sx, cy: b.cy * sy, count: b.count, fill: c });
    if (b.type === "dots") els.push({ id: "水玉" + n, type: "dots", spacing: b.spacing * k, r: b.r * k, fade: b.fade && { ...b.fade, cx: b.fade.cx * sx, cy: b.fade.cy * sy }, fill: c });
    if (b.type === "frame") {
      const ins = b.inset * k;
      els.push({ id: "枠線" + n, type: "rect", box: { x: ins, y: ins, w: W - 2 * ins, h: top - ins - 4 * k }, fill: "none", stroke: c, strokeWidth: b.strokeWidth * k });
      if (b.double) els.push({ id: "枠線_内" + n, type: "rect", box: { x: ins + 1.6 * k, y: ins + 1.6 * k, w: W - 2 * ins - 3.2 * k, h: top - ins - 7.2 * k }, fill: "none", stroke: c, strokeWidth: (b.strokeWidth * k) / 2 });
    }
    if (b.type === "stripes") els.push({ id: "しま" + n, type: "stripes", width: b.width * k, gap: b.gap * k, y: (b.y || 0) * k, height: b.height ? b.height * k : top, base: b.base, fill: c });
    if (b.type === "waves") els.push({ id: "青海波" + n, type: "waves", r: b.r * k, strokeWidth: b.strokeWidth * k, height: top, fill: c });
    if (b.type === "circles") b.circles.forEach(([cx, cy, r], j) => els.push({ id: `円${n}_${j + 1}`, type: "circle", cx: cx * sx, cy: cy * sy, r: r * k, fill: c }));
    if (b.type === "gradient") els.push({ id: "グラデーション" + n, type: "gradient", from: b.from || "background", to: b.to || "pattern" });
    if (b.type === "scatter") els.push({
      id: { petal: "花びら", leaf: "葉", confetti: "紙吹雪", snow: "雪" }[b.shape] + n, type: "scatter", shape: b.shape, colors: b.colors || [c],
      count: Math.round((b.count || 40) * ((s.W * s.H) / (k * k) / (210 * 297))), size: (b.size || [2, 4]).map((v) => v * k),
      seed: b.seed, edges: b.edges ? 24 * k : false, height: top,
    });
  }
  els.reverse();   // 一覧は下から重ねる順。層の中は上が手前なので逆にする
  els.push({ id: "地色", type: "rect", box: "full", fill: "background" });
  return { id: "背景", elements: els };
}

// 型の要素に、スタイルの飾り（縁取り・影・角丸・枠線・バッジの形）を当てはめる
function applyStyle(e, deco) {
  const x = structuredClone(e);
  if (x.emph) { if (deco.outline) x.outline = deco.outline; if (deco.shadow) x.shadow = deco.shadow; }
  if (x.panel) Object.assign(x, deco.panel);
  if (x.pill) x.radius = deco.panel?.radius === 0 ? 0 : x.box.h / 2;
  if (x.type === "badge") Object.assign(x, { ...deco.badge, ...e });
  if (x.type === "ribbon") Object.assign(x, { ...deco.ribbon, ...e });
  for (const k of ["emph", "panel", "pill"]) delete x[k];
  for (const [k, v] of Object.entries(x)) if (v === null) delete x[k];
  return x;
}

export function compose(src, styleId, layoutId) {
  const { styles, layouts, formats } = catalog();
  const st = styles.find((s) => s.id === styleId) || fail(`スタイル「${styleId}」はありません（${styles.map((s) => s.id).join("・")}）`);
  const fm = formatOf(src.format || {}, formats) || fail(`作品の format（紙・画面の大きさ）に合う形式がありません（${formats.map((f) => f.name).join("・")}）`);
  const fit = layouts.filter((l) => l.format === fm.id);
  const ly = fit.find((l) => l.id === layoutId) || fail(`型「${layoutId}」は${fm.name}にはありません（${fm.name}の型：${fit.map((l) => l.id).join("・")}）`);
  // 型が使う商品情報・画像がそろっているか（例：ビフォーアフターは product.compare と画像 compare が要る）
  const get = (path) => path.split(".").reduce((o, k) => o?.[k], src);
  const els = ly.layers.flatMap((l) => l.elements);
  const empty = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && (!v.length || v.some(empty)));
  const need = [...new Set(els.map((e) => e.bind).filter(Boolean))].filter((p) => empty(get(p)));
  if (need.length) fail(`型「${ly.name}」に必要な商品情報がありません：${need.join("・")}`);
  // 画像がまだなければ仮画像で組む（書き出しは画像がそろうまで止まる）
  const imgs = [...new Set(els.filter((e) => e.src).map((e) => e.src))].filter((k) => !src.images?.[k]);
  if (imgs.length) console.log(`注意：型「${ly.name}」の画像がまだないので、仮画像で組みます（images の ${imgs.join("・")}）`);
  const s = scales(fm), deco = scaleDeco(st.deco, s.k);
  return {
    title: src.title, format: { ...fm.format, ...src.format }, client: src.client ?? null,
    design: { style: st.id, layout: ly.id, format: fm.id },
    product: src.product, store: src.store, images: { ...Object.fromEntries(imgs.map((k) => [k, ""])), ...src.images },
    // 台紙の上の文字・下の帯の文字は、スタイルに指定がなければ地の上と同じ色
    colors: { panelText: st.colors.text, footerMain: st.colors.main, footerText: st.colors.text, ...st.colors },
    fonts: st.fonts, illustrationTone: st.illustration ?? { mode: "original" },
    layers: [...ly.layers.map((l) => ({ id: l.id, elements: l.elements.map((e) => applyStyle(e, deco)) })), structuredClone(fm.footer), background(st.deco, s)],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [name, styleId, layoutId] = process.argv.slice(2);
  if (!layoutId) fail("使い方：node tools/compose.mjs <作品フォルダ名> <スタイルid> <型id>");
  const dir = resolve(ROOT, name), file = join(dir, "design.json");
  if (!existsSync(file)) fail(`${name}/design.json がありません（product・store・images・format を書いたものを先に置く）`);
  const src = JSON.parse(readFileSync(file, "utf8"));
  const out = compose(src, styleId, layoutId);
  mkdirSync(join(dir, "review"), { recursive: true });
  copyFileSync(file, join(dir, "review", "design_before_compose.json"));
  writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(`組み立て用の設定を作りました：${name}（スタイル ${styleId} × 型 ${layoutId}）。続けて node tools/build.mjs ${name}`);
}
