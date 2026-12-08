// 作風の部品（gen.recipe.*）の共通部分。tools/gen.mjs が組み立てる
//
// 作風の部品は gen.figure で取り出した人物を受け取り、{ 地, 人物, 前, groups, silhouette } を返す（リゾグラフだけは版ごとの中身 inks）
//   地   …背景（作風に欠かせない地の模様まで。作品の範囲 area を埋める）。SVG の文字
//   人物 …人物の塗り・陰・輪郭。SVG の文字
//   前   …人物の上に重ねるもの（額縁・窓の枠・走査線など）。ない部品は空の文字
//   作品は「地 → 作品の飾り（爆発・雲など）→ 人物 → 前」の順に並べる
//
// 人物は手足ごとのまとまり（LIMB_GROUPS）で塗る。まとまりには種類（肌・髪・胴・脚・靴・道具）があり、色は種類ごとに指定する
//   手足ごとに分けるのは、腕と胴・脚どうしの重なりに輪郭を入れ、肘・膝の関節には入れないため
//   どのまとまりをどの種類にするかは kinds で変えられる（例：腕を服の色にするなら kinds: { 腕A: "胴", 腕B: "胴" }）
import { pageOf } from "../gen_field.mjs";
import { makeSlice } from "../gen_slice.mjs";
import { makeVolume } from "../gen_volume.mjs";
import { makeWarp } from "../gen_warp.mjs";
import { makeIso } from "../gen_iso.mjs";

export const LIMB_GROUPS = {
  髪: ["髪"], 頭: ["頭"], 胴: ["胴"],
  腕A: ["上腕A", "前腕A", "手A"], 腕B: ["上腕B", "前腕B", "手B"],
  脚A: ["太ももA", "すねA"], 脚B: ["太ももB", "すねB"],
  足A: ["足A"], 足B: ["足B"], 道具: ["道具"],
};
export const LIMB_KINDS = { 髪: "髪", 頭: "肌", 胴: "胴", 腕A: "肌", 腕B: "肌", 脚A: "脚", 脚B: "脚", 足A: "靴", 足B: "靴", 道具: "道具" };

export function makeKit(design, { geoOf, screen, el, fieldOf, noise, brush, color, rng, poly }) {
  const page = pageOf(design);
  const kit = {
    geoOf, screen, el, fieldOf, noise, brush, color, rng, poly,
    page: { x: 0, y: 0, w: page.w, h: page.h },
    // 作品の範囲（初期は紙面全体）
    areaOf: (area, name) => {
      const a = area ?? kit.page;
      if (!(a && a.w > 0 && a.h > 0)) throw new Error(`gen.recipe.${name}：area は { x, y, w, h }（紙面の単位）で書いてください`);
      return a;
    },
    needFigure: (fig, name) => { if (!fig || !fig.parts || typeof fig.groups !== "function") throw new Error(`gen.recipe.${name}：gen.figure（人物）か gen.motif（人物以外）で取り出した形を渡してください`); return fig; },
    // 手足ごとのまとまり：{ shapes: { まとまり: 形 }, parts: { まとまり: [部位] }, kind: { まとまり: 種類 }, list: [まとまり] }
    limbs: (fig, kinds = {}) => {
      // まとまりと種類は、下絵の側が決めていればそれ（gen.motif：部分ごと）、なければ人物の手足（LIMB_GROUPS・LIMB_KINDS）
      const groups = fig.limbGroups ?? LIMB_GROUPS, kindsOf = fig.limbKinds ?? LIMB_KINDS;
      const parts = Object.fromEntries(Object.entries(groups).map(([g, ks]) => [g, ks.filter((k) => fig.parts[k])]).filter(([, ks]) => ks.length));
      const shapes = fig.groups(parts), kind = Object.fromEntries(Object.keys(parts).map((g) => [g, kinds[g] ?? kindsOf[g]]));
      return { shapes, parts, kind, list: Object.keys(parts).filter((g) => shapes[g]) };
    },
    // 種類ごとの色：使う種類の色がなければエラー
    colorsFor: (L, colors, name) => {
      const missing = [...new Set(L.list.map((g) => L.kind[g]))].filter((k) => !colors?.[k]);
      if (missing.length) throw new Error(`gen.recipe.${name}：colors に「${missing.join("・")}」の色がありません（例：colors: { 肌: "#F6CFAE", 髪: "#5A3420", 胴: "#D9362B", 脚: "#2C5BA6", 靴: "#FFFFFF" }）`);
      return colors;
    },
    path: (shape, attrs) => (shape ? el("path", { d: geoOf().d(shape), ...attrs }) : ""),
    rect: (a, fill) => el("rect", { x: a.x, y: a.y, width: a.w, height: a.h, fill }),
    fills: (L, colors) => L.list.map((g) => kit.path(L.shapes[g], { fill: colors[L.kind[g]] })).join(""),
    outline: (L, color, width) => (width > 0 ? L.list.map((g) => kit.path(L.shapes[g], { fill: "none", stroke: color, "stroke-width": width, "stroke-linejoin": "round" })).join("") : ""),
    // 種類ごとの部位の並び（まとまりの順）
    partsOfKind: (L, kind) => L.list.filter((g) => L.kind[g] === kind).flatMap((g) => L.parts[g]),
    out: (地, 人物, L, fig, 前 = "") => ({ 地, 人物, 前, groups: L.shapes, get silhouette() { return fig.silhouette; } }),
    // 人物全体の縁（紙の色などで少し太らせた輪郭の下敷き。地の模様から人物を浮かせる）。太さ 0 以下・色なしは空
    halo: (sil, color, width) => (color && width > 0 ? kit.path(sil, { fill: color, stroke: color, "stroke-width": width, "stroke-linejoin": "round" }) : ""),
    // ネオンの人物：人物全体の外側の光（rim）＋まとまりの平塗り＋まとまりごとのネオンの輪郭
    neonFigure: (sil, L, colors, { rim, neon, core, width }) => kit.glow(sil, rim, core, width * 1.3) + kit.fills(L, colors) + L.list.map((g) => kit.glow(L.shapes[g], neon, core, width * 0.8)).join(""),
    // 色の版のずれ：人物全体を左右に off ずらして2色で重ねる（[左の色, 右の色]）。人物の後ろに置く
    splitPlates: (sil, colors, off, opacity) => kit.path(geoOf().move(sil, -off, 0), { fill: colors[0], opacity }) + kit.path(geoOf().move(sil, off, 0), { fill: colors[1], opacity }),
    // 網点：まとまりを決まった濃さで（flat：{ 種類: 濃さ }）・部位を縁の陰の濃さ × k で
    flatDots: (L, flat, { pitch, angle, color }) => L.list.filter((g) => flat[L.kind[g]] != null).map((g) => screen.dots(L.shapes[g], { pitch, angle, tone: flat[L.kind[g]], color })),
    toneDots: (fig, parts, { pitch, angle, color, k }) => parts.map((p) => { const t = fig.tone(p); return screen.dots(fig.parts[p], { pitch, angle, tone: (x, y) => t(x, y) * k, color }); }),
    // 600px 四方で決めた位置・長さを area に合わせる（X・Y は位置、K は長さの倍率）
    scaler: (a) => ({ X: (v) => a.x + (v * a.w) / 600, Y: (v) => a.y + (v * a.h) / 600, K: Math.min(a.w, a.h) / 600 }),
    // ネオンの線：太く薄い線から細く濃い線へ重ね、いちばん内側に芯（filter のぼかしは使わない。PDF でも同じに出る）
    glow: (shape, color, core, w) => [[w * 6, 0.1], [w * 3.6, 0.2], [w * 2, 0.45]].map(([sw, op]) => kit.path(shape, { fill: "none", stroke: color, "stroke-width": sw, "stroke-opacity": op, "stroke-linejoin": "round" })).join("") +
      kit.path(shape, { fill: "none", stroke: core, "stroke-width": w, "stroke-linejoin": "round" }),
    // 絵を切ってずらす（tools/gen_slice.mjs。gen.slice と同じ）
    slice: makeSlice(geoOf, el, () => kit.page),
    // 平らな形を立体として陰を付ける（tools/gen_volume.mjs。gen.volume と同じ）
    volume: makeVolume(geoOf, fieldOf, el, design.format?.unit === "px"),
    // 形・人物をゆがめる（tools/gen_warp.mjs。gen.warp と同じ）
    warp: makeWarp(geoOf, design.format?.unit === "px"),
    // 立体の投影（アイソメトリック。tools/gen_iso.mjs。gen.iso と同じ）
    iso: makeIso(geoOf, el, poly, color),
    // 主役に結びつく飾りの置き方（anchor）："主役"（初期。主役＝人物・モチーフの輪郭の外接の箱に合わせる）か "範囲"（area の決まった位置。2026-11-10 より前の置き方）
    anchorBox: (anchor, sil, name) => { kit.oneOf(anchor, ["主役", "範囲"], name, "anchor"); return anchor === "主役" ? geoOf().bounds(sil) : null; },
    // 選べる値かを確かめる
    oneOf: (v, list, name, key) => { if (!list.includes(v)) throw new Error(`gen.recipe.${name}：${key} は ${list.map((x) => JSON.stringify(x)).join("・")} のどれかで書いてください（いまは ${JSON.stringify(v)}）`); return v; },
  };
  return kit;
}

// 範囲の外にはみ出さない（graphics_review_2026-11-10.md の B10）：area が紙面全体でないとき、地・前（と、地を人物側に入れる部品の人物）を area で切り抜く
// 紙面全体に描くとき（area を書かない・紙面と同じ）は何もしない（今までの作品の出力は変わらない）
const GROUND_IN_FIGURE = new Set(["glitch", "cyberpunk"]);
export function clipToArea(recipe, kit) {
  const out = {};
  for (const [name, make] of Object.entries(recipe)) {
    if (name === "riso" || typeof make !== "function") { out[name] = make; continue; }
    out[name] = (fig, opts = {}) => {
      const r = make(fig, opts), a = opts.area, p = kit.page;
      if (!a || (a.x <= p.x && a.y <= p.y && a.x + a.w >= p.x + p.w && a.y + a.h >= p.y + p.h)) return r;
      const id = `area_${[a.x, a.y, a.w, a.h].map((v) => String(+(+v).toFixed(2)).replace(/[.-]/g, "_")).join("_")}`;
      const clip = (svg) => (svg ? kit.el("defs", {}, kit.el("clipPath", { id }, kit.el("rect", { x: a.x, y: a.y, width: a.w, height: a.h }))) + kit.el("g", { "clip-path": `url(#${id})` }, svg) : svg);
      const res = Object.create(Object.getPrototypeOf(r), Object.getOwnPropertyDescriptors(r));
      res.地 = clip(r.地); res.前 = clip(r.前);
      if (GROUND_IN_FIGURE.has(name)) res.人物 = clip(r.人物);
      return res;
    };
  }
  return out;
}

// 作風の条件の組（styles/recipe_presets.json）。gen.recipe.preset(人物, 名前, 上書き) → 元の部品をその条件で呼ぶ
// 上書きは重ねる（{ colors: { 胴: … } } なら胴の色だけが変わる）。並び・数・文字・false はそのまま置き換える
export const PRESETS_FILE = new URL("../../styles/recipe_presets.json", import.meta.url);
const plainObj = (v) => v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
export const mergeOptions = (base, over) => {
  if (!plainObj(base) || !plainObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = plainObj(v) && plainObj(base[k]) ? mergeOptions(base[k], v) : v;
  return out;
};
export function makePreset(recipes, { read, track = () => {} }) {
  let cache;
  const load = () => {
    if (cache) return cache;
    track(PRESETS_FILE);
    let j;
    try { j = JSON.parse(read(PRESETS_FILE)); } catch (e) { throw new Error(`gen.recipe.preset：styles/recipe_presets.json が読めません（${e.message.split("\n")[0]}）`); }
    if (!Array.isArray(j.presets)) throw new Error("gen.recipe.preset：styles/recipe_presets.json に presets（条件の組の並び）がありません");
    return (cache = j.presets);
  };
  const preset = (fig, id, over = {}) => {
    const list = load(), p = list.find((x) => x.id === id);
    if (!p) throw new Error(`gen.recipe.preset：条件の組「${id}」はありません（ある組：${list.map((x) => x.id).join("・")}）`);
    const make = recipes[p.recipe];
    if (typeof make !== "function" || p.recipe === "riso") throw new Error(`gen.recipe.preset：条件の組「${id}」の元の部品「${p.recipe}」が使えません`);
    return make(fig, mergeOptions(p.options || {}, over));
  };
  preset.list = () => load().map(({ id, name, recipe, deco }) => ({ id, name, recipe, deco }));
  return preset;
}
