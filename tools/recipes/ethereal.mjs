// 作風の部品：エセリアルアステティクス（gen.recipe.ethereal）。淡い色・ぼかし・透けで、夢のような軽さを出す
//   kind "にじみ"：淡い放射の地・ぼかした斜めの光の筋・ぼけた光の玉。人物は淡い立体の陰（gen.volume）＋後ろの白いにじみ＋上に薄くぼかした写し（ソフトフォーカス）
//   kind "透け"  ：まとまりごとに半透明（重なりで色が混ざる）＋細い白の縁・ずれた2色の残像（二重露光）・人物の前後を流れる薄い帯（ベール）
//   kind "霧"    ：真珠のような虹色の立体（面の向きで色が回る）＋つや・下ほど霧に消える（mask）・ぼかした霧の層と細かい白い粒
// 作り方の元：graphics_workspace/style_cmp_13_ethereal の 1〜3
// ぼかしは feGaussianBlur（確認画面・PDF・PNG で同じに出る）。mask は初期の単位（Mac のプレビューでも効く）
// 条件：kind・colors（にじみ・透けの種類ごとの色）・background（地の色の段）・seedId（光の玉・粒の種の名前）・area・kinds
//       にじみ：rays（光の筋 [[角度, 幅], …]／false）・bokeh（光の玉の数／0）・soft（ソフトフォーカスの濃さ 0〜1）
//       透け：opacity（まとまりの不透明度）・ghosts（残像の2色 [左上, 右下]／false）・veils（ベール／false）
//       霧：pearl（虹色の並び）・fade（下で消える濃さ 0〜1）・fog（霧の層／false）・grain（粒の数／0）
import { hash } from "../gen.mjs";
export const ETHEREAL_COLORS = {
  にじみ: { 肌: "#FBE3DA", 髪: "#C9B6E8", 胴: "#BFE3F2", 脚: "#E9D6F5", 靴: "#FFFFFF", 道具: "#C9B6E8" },
  透け: { 肌: "#F7B9C8", 髪: "#9C8CE0", 胴: "#8FD3E8", 脚: "#B59CEB", 靴: "#FFE7A8", 道具: "#9C8CE0" },
};
export const ETHEREAL_PEARL = ["#F6D6E8", "#FDE9D9", "#DDF3EA", "#D9EAFB", "#E6DCFA", "#F6D6E8"];
export function makeEthereal(kit) {
  return (fig, { kind = "にじみ", colors = {}, background, seedId, area, kinds,
    rays = [[18, 26], [28, 14], [40, 34], [55, 10], [64, 22]], bokeh = 26, soft = 0.4,
    opacity = 0.62, ghosts = ["#8FD3E8", "#F7B9C8"], veils = true,
    pearl = ETHEREAL_PEARL, fade = 0.95, fog = true, grain = 900 } = {}) => {
    kit.needFigure(fig, "ethereal");
    kit.oneOf(kind, ["にじみ", "透け", "霧"], "ethereal", "kind");
    const G = kit.geoOf(), el = kit.el, Cl = kit.color, a = kit.areaOf(area, "ethereal"), { X, Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds), sil = fig.silhouette;
    const D = (s) => G.d(s), id = `et_${hash(JSON.stringify([kind, a, background, fade, pearl, ghosts, opacity])).toString(36)}`;   // 定義（地・霧・消え方）の中身にかかわる条件をすべて入れる
    const blur = (fid, sd) => el("filter", { id: fid, x: "-40%", y: "-40%", width: "180%", height: "180%" }, el("feGaussianBlur", { stdDeviation: sd }));
    const stopsOf = (st) => st.map(([o, c, op = 1]) => el("stop", { offset: o, "stop-color": c, "stop-opacity": op })).join("");
    const grad = (gid, st, at = {}) => el("linearGradient", { id: gid, ...at }, stopsOf(st)), radial = (gid, st, at = {}) => el("radialGradient", { id: gid, ...at }, stopsOf(st));
    const bgOf = (def) => { const b = background ?? def; if (!(Array.isArray(b) && b.length === 3)) throw new Error("gen.recipe.ethereal：background は地の色の段 [3色] で書いてください"); return b; };
    const rect = (fill) => el("rect", { x: a.x, y: a.y, width: a.w, height: a.h, fill });

    if (kind === "にじみ") {
      if (!(soft >= 0 && soft <= 1)) throw new Error("gen.recipe.ethereal：soft（ソフトフォーカスの濃さ）は 0〜1 で書いてください");
      const C = kit.colorsFor(L, { ...ETHEREAL_COLORS.にじみ, ...colors }, "ethereal"), bg = bgOf(["#FFF9FB", "#F1E4F8", "#C9C2EE"]), rand = kit.rng(seedId ?? "光の玉");
      const defs = radial(`${id}_地`, [[0, bg[0]], [0.55, bg[1]], [1, bg[2]]], { cx: 0.42, cy: 0.38, r: 0.8 }) + blur(`${id}_大`, 16 * K) + blur(`${id}_中`, 7 * K) + blur(`${id}_小`, 2.5 * K) +
        grad(`${id}_筋`, [[0, "#FFFFFF", 0.65], [1, "#FFFFFF", 0]], { x1: 0, y1: 0, x2: 1, y2: 1 });
      let ground = el("defs", {}, defs) + rect(`url(#${id}_地)`);
      if (rays) {
        let s = "";
        for (const [ang, w] of rays) { const t = (ang * Math.PI) / 180, u = (w * Math.PI) / 180 / 6; s += el("path", { d: kit.poly([[X(-30), Y(-30)], [X(-30 + Math.cos(t - u) * 900), Y(-30 + Math.sin(t - u) * 900)], [X(-30 + Math.cos(t + u) * 900), Y(-30 + Math.sin(t + u) * 900)]], true), fill: `url(#${id}_筋)` }); }
        ground += el("g", { filter: `url(#${id}_中)`, opacity: 0.7 }, s);
      }
      const pal = ["#FFFFFF", "#FFD9EC", "#D7ECFF", "#FFF2C9", "#E6D9FF"];
      for (let i = 0; i < bokeh; i++) { const r = 6 + rand() ** 2 * 34, near = rand() < 0.4; ground += el("circle", { cx: X(rand() * 600), cy: Y(rand() * 600), r: r * K, fill: pal[i % pal.length], opacity: 0.25 + rand() * 0.35, filter: near ? `url(#${id}_中)` : `url(#${id}_小)` }); }
      let body = "";
      for (const g of L.list) {
        const V = kit.volume(L.shapes[g], { step: 2 * K, round: 30 * K }), base = C[L.kind[g]];
        body += V.paint(V.light([-0.45, -0.6, 0.66], { ambient: 0.45, gain: 0.55 }), [0.55, 0.65, 0.72, 0.8, 0.86, 0.92, 0.97], (t) => Cl.mix(Cl.shade(base, -0.07), Cl.shade(base, 0.05), t));
      }
      let person = el("path", { d: D(sil), fill: "#FFFFFF", opacity: 0.9, filter: `url(#${id}_大)` }) + body + (soft > 0 ? el("g", { filter: `url(#${id}_中)`, opacity: soft }, body) : "");
      let front = "";
      for (let i = 0; i < 14; i++) front += el("circle", { cx: X(80 + rand() * 440), cy: Y(60 + rand() * 480), r: (1.5 + rand() * 2.5) * K, fill: "#FFFFFF", opacity: 0.9, filter: `url(#${id}_小)` });
      return kit.out(ground, person, L, fig, front);
    }

    if (kind === "透け") {
      if (!(opacity > 0 && opacity <= 1)) throw new Error("gen.recipe.ethereal：opacity（まとまりの不透明度）は 0〜1 で書いてください");
      const C = kit.colorsFor(L, { ...ETHEREAL_COLORS.透け, ...colors }, "ethereal"), bg = bgOf(["#EAF6FF", "#F8EEFF", "#FFEFF3"]);
      const defs = grad(`${id}_地`, [[0, bg[0]], [0.5, bg[1]], [1, bg[2]]], { x1: 0, y1: 0, x2: 0.3, y2: 1 }) + blur(`${id}_ぼ`, 3 * K) + blur(`${id}_大`, 10 * K) +
        grad(`${id}_帯A`, [[0, "#B8E6FF", 0], [0.4, "#B8E6FF", 0.5], [1, "#FFC9E3", 0.1]], { x1: 0, y1: 0, x2: 1, y2: 0 }) + grad(`${id}_帯B`, [[0, "#FFD6EC", 0.05], [0.6, "#E2D2FF", 0.45], [1, "#E2D2FF", 0]], { x1: 0, y1: 0, x2: 1, y2: 0 });
      const veil = (y0, amp, len, ph, w, fill) => {
        const top = [], bot = [];
        for (let x = -40; x <= 640; x += 10) { const y = y0 + amp * Math.sin(x / len + ph) + (x - 300) * 0.18; top.push([X(x), Y(y)]); bot.push([X(x), Y(y + w * (0.6 + 0.4 * Math.sin(x / (len * 0.7) + ph * 2)))]); }
        return el("path", { d: kit.poly([...top, ...bot.reverse()], true), fill });
      };
      const ground = el("defs", {}, defs) + rect(`url(#${id}_地)`) + (veils ? veil(330, 40, 90, 0.5, 70, `url(#${id}_帯A)`) : "");
      let person = ghosts ? el("path", { d: D(G.move(sil, -22 * K, -12 * K)), fill: ghosts[0], opacity: 0.28, filter: `url(#${id}_ぼ)` }) + el("path", { d: D(G.move(sil, 20 * K, 14 * K)), fill: ghosts[1], opacity: 0.28, filter: `url(#${id}_ぼ)` }) : "";
      for (const g of L.list) person += el("path", { d: D(L.shapes[g]), fill: C[L.kind[g]], "fill-opacity": opacity, stroke: "#FFFFFF", "stroke-width": 1.2 * K, "stroke-opacity": 0.8 });
      const front = veils ? veil(180, 50, 110, 2.2, 60, `url(#${id}_帯B)`) + el("g", { filter: `url(#${id}_大)`, opacity: 0.6 }, veil(470, 30, 70, 1.1, 40, `url(#${id}_帯A)`)) : "";
      return kit.out(ground, person, L, fig, front);
    }

    // 霧
    if (!(Array.isArray(pearl) && pearl.length >= 2)) throw new Error("gen.recipe.ethereal：pearl（虹色の並び）は2色以上で書いてください");
    if (!(fade >= 0 && fade <= 1)) throw new Error("gen.recipe.ethereal：fade（下で消える濃さ）は 0〜1 で書いてください");
    const bg = bgOf(["#E4DDF6", "#F7E6EC", "#FFF1E6"]), rand = kit.rng(seedId ?? "霧の粒");
    const ramp = (t) => { const x = Math.max(0, Math.min(0.9999, t)) * (pearl.length - 1), i = Math.floor(x); return Cl.mix(pearl[i], pearl[i + 1], x - i); };
    const defs = grad(`${id}_地`, [[0, bg[0]], [0.6, bg[1]], [1, bg[2]]], { x1: 0, y1: 0, x2: 0, y2: 1 }) + blur(`${id}_霧`, 26 * K) + blur(`${id}_霧小`, 9 * K) +
      grad(`${id}_消`, [[0, "#FFFFFF", 1], [0.55, "#FFFFFF", 0.95], [1, "#FFFFFF", +(1 - fade).toFixed(4)]], { x1: 0, y1: 0, x2: 0, y2: 1 }) +
      el("mask", { id: `${id}_mask` }, rect(`url(#${id}_消)`));
    let ground = el("defs", {}, defs) + rect(`url(#${id}_地)`);
    if (fog) for (const [x, y, rx, ry] of [[120, 470, 260, 80], [480, 520, 240, 70], [300, 600, 380, 90], [90, 160, 160, 50]]) ground += el("ellipse", { cx: X(x), cy: Y(y), rx: rx * K, ry: ry * K, fill: "#FFFFFF", opacity: 0.55, filter: `url(#${id}_霧)` });
    let body = "";
    for (const g of L.list) {
      const V = kit.volume(L.shapes[g], { step: 2 * K });
      const hue = (x, y) => { const n = V.normal(x, y); return 0.5 + 0.5 * (n[0] * 0.6 + n[1] * 0.8) * 0.9; };
      body += V.paint(hue, Array.from({ length: 14 }, (_, i) => (i + 1) / 15), (t) => ramp(t));
      const hi = V.bands(V.gloss([-0.4, -0.7, 0.6], 30), [0.5])[0];
      if (hi && !G.isEmpty(hi)) body += el("path", { d: D(hi), fill: "#FFFFFF", opacity: 0.7 });
    }
    const person = el("path", { d: D(sil), fill: "#FFFFFF", opacity: 0.6, filter: `url(#${id}_霧小)` }) + el("g", { mask: `url(#${id}_mask)` }, body);
    let front = fog ? el("ellipse", { cx: X(260), cy: Y(560), rx: 330 * K, ry: 70 * K, fill: "#FFFFFF", opacity: 0.7, filter: `url(#${id}_霧)` }) : "";
    if (grain > 0) { let dots = ""; for (let i = 0; i < grain; i++) dots += el("circle", { cx: X(rand() * 600), cy: Y(rand() * 600), r: (0.5 + rand() * 0.9) * K }); front += el("g", { fill: "#FFFFFF", opacity: 0.45 }, dots); }
    return kit.out(ground, person, L, fig, front);
  };
}
