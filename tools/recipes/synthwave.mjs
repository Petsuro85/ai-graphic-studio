// 作風の部品：シンセウェイヴ（gen.recipe.synthwave）。段の空＋横の切れ目の入った沈む夕日＋遠近のグリッドの床。人物は暗い平塗り＋ネオンの輪郭
// 作り方の元：graphics_workspace/style_cmp_5_neon の 1・2（ヴェイパーウェイヴは条件の組 vaporwave：パステルの空・市松の床・網点の人物）
// 条件：horizon（地平線の高さ。600px 四方での値）・sky（空の段の色。上から）
//       sun（夕日 { colors: 上から, r, cuts: 横の切れ目の数 }／false）・floor（床 { color, line: 線の色／false, width, checker: [色, 色]／false }）
//       figure：人物の描き方
//         { kind: "neon", colors: 種類ごとの暗い色, neon: まとまりの輪郭の色, rim: 人物全体の外側の色, core: 芯の色, width }
//         { kind: "dots", fill: 下地の色, paper: paperKinds の色, paperKinds, dark: 網点の色, flat: { 種類: 一様な濃さ }, k: 陰の強さ, line: 輪郭の色, width }
//       area・kinds
export const SYNTH_SKY = ["#0D0221", "#1A0536", "#2A0845", "#3D0B57", "#561068", "#741A78", "#962584"];
export const SYNTH_NEON_COLORS = { 肌: "#2B1150", 髪: "#0B0320", 胴: "#3A0F5E", 脚: "#1E0B44", 靴: "#3A0F5E", 道具: "#0B0320" };
export function makeSynthwave(kit) {
  return (fig, { horizon = 400, sky = SYNTH_SKY, sun = {}, floor = {}, figure = {}, area, kinds } = {}) => {
    kit.needFigure(fig, "synthwave");
    if (!Array.isArray(sky) || !sky.length) throw new Error("gen.recipe.synthwave：sky（空の段の色）は1色以上の並びで書いてください");
    const kind = kit.oneOf(figure.kind ?? "neon", ["neon", "dots"], "synthwave", "figure.kind");
    const G = kit.geoOf(), S = kit.screen, el = kit.el, a = kit.areaOf(area, "synthwave"), { Y, K } = kit.scaler(a), L = kit.limbs(fig, kinds);
    const H = Y(horizon), bottom = a.y + a.h, vx = a.x + a.w / 2, out = [];
    sky.forEach((c, i) => out.push(el("rect", { x: a.x, y: a.y + ((H - a.y) * i) / sky.length, width: a.w, height: (H - a.y) / sky.length + 0.5, fill: c })));
    if (sun) {
      const cols = sun.colors ?? ["#FFE45E", "#FFC14D", "#FF9A4D", "#FF6A5E", "#FF3D7F", "#E8288F"], r = (sun.r ?? 170) * K, cy = H - r * 0.25, cuts = sun.cuts ?? 7;
      // 下ほど太い横の切れ目。色は上から段で変える
      let disc = G.intersect(G.circle(vx, cy, r), G.rect(a.x, a.y, a.w, H - a.y));
      const cut = Array.from({ length: cuts }, (_, i) => G.rect(vx - r, cy - r * 0.15 + (H - (cy - r * 0.15)) * (i / cuts), r * 2, (2 + i * 2.2) * K));
      if (cut.length) disc = G.subtract(disc, ...cut);
      cols.forEach((c, i) => { const s = G.intersect(disc, G.rect(vx - r, cy - r + (r * 2 * i) / cols.length, r * 2, (r * 2) / cols.length + 0.5)); if (s && !G.isEmpty(s)) out.push(kit.path(s, { fill: c })); });
    }
    // 床：横の線は奥ほど間が狭い、縦の線は消失点から広がる
    const fl = { color: "#120321", line: "#FF2BD6", width: 2, checker: false, ...floor };
    out.push(el("rect", { x: a.x, y: H, width: a.w, height: bottom - H, fill: fl.color }));
    const N = 12, rows = Array.from({ length: N + 1 }, (_, i) => H + (bottom - H) * Math.pow(i / N, 2.2)), spread = 112 * K, M = Math.ceil(12 * Math.max(1, a.w / a.h));   // 奥の地平線の近くでは、遠い列の線も画面に入る
    const xAt = (k, y) => vx + k * spread * ((y - H) / (bottom - H));
    if (fl.checker) {
      for (let i = 0; i < N; i++) for (let k = -M; k < M; k++) {
        const y0 = rows[i], y1 = rows[i + 1];
        out.push(el("polygon", { points: [[xAt(k, y0), y0], [xAt(k + 1, y0), y0], [xAt(k + 1, y1), y1], [xAt(k, y1), y1]].map((p) => p.map((v) => +v.toFixed(2)).join(",")).join(" "), fill: fl.checker[((i + k) % 2 + 2) % 2] }));
      }
    }
    if (fl.line) {
      const lines = rows.map((y) => el("line", { x1: a.x, y1: y, x2: a.x + a.w, y2: y })).join("") + Array.from({ length: M * 2 + 1 }, (_, j) => el("line", { x1: vx, y1: H, x2: xAt(j - M, bottom), y2: bottom })).join("");
      const lw = fl.width * K;
      out.push(el("g", { stroke: fl.line, "stroke-width": lw * 3, "stroke-opacity": 0.18 }, lines) + el("g", { stroke: fl.line, "stroke-width": lw }, lines));
    }
    let person;
    if (kind === "neon") {
      const C = kit.colorsFor(L, { ...SYNTH_NEON_COLORS, ...(figure.colors || {}) }, "synthwave"), w = (figure.width ?? 2) * K, core = figure.core ?? "#FFFFFF";
      person = kit.neonFigure(fig.silhouette, L, C, { rim: figure.rim ?? "#29F4FF", neon: figure.neon ?? "#FF3CAC", core, width: w });
    } else {
      // 網点：下地の色の上に、暗い色の網点を乗算で（一様な濃さの種類と、縁の陰の種類）
      const paperKinds = figure.paperKinds ?? ["靴"], flat = figure.flat ?? { 胴: 0.35, 髪: 0.8 }, k = figure.k ?? 1.3, dark = figure.dark ?? "#01CDFE", pitch = 6 * K;
      const base = L.list.map((g) => kit.path(L.shapes[g], { fill: paperKinds.includes(L.kind[g]) ? figure.paper ?? "#FFFFFF" : figure.fill ?? "#FF9ADF" })).join("");
      const dots = [
        ...kit.flatDots(L, flat, { pitch, angle: 45, color: dark }),
        ...kit.toneDots(fig, L.list.filter((g) => flat[L.kind[g]] == null).flatMap((g) => L.parts[g]), { pitch, angle: 45, color: dark, k }),
      ].join("");
      person = base + S.plate(dots) + kit.outline(L, figure.line ?? "#7B2FD0", (figure.width ?? 2) * K);
    }
    return kit.out(out.join(""), person, L, fig);
  };
}
