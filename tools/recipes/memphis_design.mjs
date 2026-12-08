// 作風の部品：メンフィスデザイン（gen.recipe.memphisDesign）。淡い地に、黒い縁の原色の図形（水玉・ジグザグ・波線・三角・半円・縞の四角・十字）。人物は原色の平塗り＋太い黒の輪郭（ligne）
// コーポレート・メンフィス（gen.recipe.memphis）とは別の作風。名前が似ているので注意
// 作り方の元：graphics_workspace/style_cmp_7_grounds の 3（小さな飾りは人物から少し離して置く）
// 条件：background（地）・ink（図形の縁・輪郭の色）・palette（図形の色の並び。5色）・scatter（散らす小さな飾りの数）・seedId・colors・width（初期 5）・area・kinds
import { makeLigne } from "./ligne.mjs";
export const MEMPHIS_PALETTE = ["#FF4F9A", "#FFD23F", "#2EC4F1", "#7BD389", "#7F5AF0"];
export function makeMemphisDesign(kit) {
  const ligne = makeLigne(kit);
  return (fig, { background = "#FFF1E6", ink = "#111111", palette = MEMPHIS_PALETTE, scatter = 14, seedId = "メンフィスの柄", colors = {}, width, area, kinds } = {}) => {
    kit.needFigure(fig, "memphisDesign");
    if (!Array.isArray(palette) || palette.length < 5) throw new Error("gen.recipe.memphisDesign：palette（図形の色）は5色の並びで書いてください");
    const G = kit.geoOf(), el = kit.el, a = kit.areaOf(area, "memphisDesign"), { X, Y, K } = kit.scaler(a), sil = fig.silhouette, C = palette, rand = kit.rng(seedId), out = [kit.rect(a, background)];
    const pts = (list) => list.map(([x, y]) => `${+X(x).toFixed(2)},${+Y(y).toFixed(2)}`).join(" ");
    const sw = (v) => v * K;
    for (let y = 40; y < 200; y += 18) for (let x = 40; x < 220; x += 18) out.push(el("circle", { cx: X(x), cy: Y(y), r: sw(3), fill: ink }));
    // 縞の四角（斜めの縞は左下へ少しはみ出す）
    out.push(el("rect", { x: X(400), y: Y(420), width: sw(160), height: sw(120), fill: C[1] }));
    let st = ""; for (let x = 410; x < 560; x += 16) st += el("line", { x1: X(x), y1: Y(420), x2: X(x - 40), y2: Y(540) });
    out.push(el("g", { stroke: ink, "stroke-width": sw(3) }, st));
    out.push(el("rect", { x: X(400), y: Y(420), width: sw(160), height: sw(120), fill: "none", stroke: ink, "stroke-width": sw(4) }));
    out.push(el("path", { d: `M${X(380)},${Y(120)} A${sw(70)},${sw(70)} 0 0 1 ${X(520)},${Y(120)} Z`, fill: C[2], stroke: ink, "stroke-width": sw(4) }));
    out.push(el("polygon", { points: pts([[60, 470], [150, 560], [30, 570]]), fill: C[0], stroke: ink, "stroke-width": sw(4) }));
    out.push(el("circle", { cx: X(520), cy: Y(300), r: sw(32), fill: C[4], stroke: ink, "stroke-width": sw(4) }));
    const zig = (x0, y0, n, w, h, c) => el("polyline", { points: pts(Array.from({ length: n + 1 }, (_, i) => [x0 + i * w, y0 + (i % 2 ? -h : 0)])), fill: "none", stroke: c, "stroke-width": sw(7), "stroke-linejoin": "miter" });
    out.push(zig(240, 70, 8, 18, 22, ink), zig(60, 330, 6, 16, 18, C[3]));
    const wave = (x0, y0, len, c) => { let d = `M${X(x0)},${Y(y0)}`; for (let x = x0; x < x0 + len; x += 30) d += ` Q${X(x + 15)},${Y(y0 - 18)} ${X(x + 30)},${Y(y0)}`; return el("path", { d, fill: "none", stroke: c, "stroke-width": sw(6), "stroke-linecap": "round" }); };
    out.push(wave(180, 560, 180, C[4]), wave(450, 40, 120, C[0]));
    // 小さな飾り（十字・小さな三角）を散らす。人物から少し離す
    const near = (x, y) => [[0, 0], [24, 0], [-24, 0], [0, 24], [0, -24]].some(([dx, dy]) => G.contains(sil, [x + sw(dx), y + sw(dy)]));
    for (let i = 0; i < scatter; i++) {
      const x = X(30 + rand() * 540), y = Y(30 + rand() * 540);
      if (near(x, y)) continue;
      const s = sw(8);
      if (rand() < 0.5) out.push(el("path", { d: `M${x - s},${y} H${x + s} M${x},${y - s} V${y + s}`, stroke: ink, "stroke-width": sw(3.5) }));
      else out.push(el("polygon", { points: [[x, y - s], [x + s, y + s * 0.75], [x - s, y + s * 0.75]].map((p) => p.map((v) => +v.toFixed(2)).join(",")).join(" "), fill: C[Math.floor(rand() * C.length)], stroke: ink, "stroke-width": sw(2) }));
    }
    const r = ligne(fig, { area: a, background: null, line: ink, width: width ?? 5 * K, colors: { 肌: "#FFD9C2", 髪: ink, 胴: C[0], 脚: C[2], 靴: "#FFFFFF", 道具: ink, ...colors }, kinds });
    return { ...r, 地: out.join(""), 前: "", get silhouette() { return fig.silhouette; } };
  };
}
