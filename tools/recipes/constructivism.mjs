// 作風の部品：ロシア構成主義（gen.recipe.constructivism）。紙の地に、斜めに交差する赤と黒の帯・赤い円・細い線・傾いた四角。人物は黒の平塗りに赤い胴、紙の色の縁で帯から浮かせる（ligne）
// 作り方の元：graphics_workspace/style_cmp_7_grounds の 4
// 条件：paper（紙の色）・red・black・angle（黒い帯の傾き。初期 -32 度。赤い帯は 24 度）・circle（赤い円／false）・halo（人物のまわりの紙の色の縁の太さ。0 でなし）
//       anchor（赤い円の位置。"主役"＝主役の上の方の後ろ・"範囲"＝範囲の決まった位置）・colors（初期は 肌・髪・脚が黒、胴が赤、靴が紙）・line・width（初期 0）・area・kinds
import { makeLigne } from "./ligne.mjs";
export function makeConstructivism(kit) {
  const ligne = makeLigne(kit);
  return (fig, { paper = "#EFE6D2", red = "#D7261E", black = "#1A1A1A", angle = -32, circle = true, halo, anchor = "主役", colors = {}, line, width = 0, area, kinds } = {}) => {
    kit.needFigure(fig, "constructivism");
    const G = kit.geoOf(), el = kit.el, a = kit.areaOf(area, "constructivism"), { X, Y, K } = kit.scaler(a), sil = fig.silhouette, out = [kit.rect(a, paper)];
    const band = (cx, cy, len, w, deg, fill) => kit.path(G.rotate(G.rect(X(cx) - (len * K) / 2, Y(cy) - (w * K) / 2, len * K, w * K), deg, [X(cx), Y(cy)]), { fill });
    // 赤い円：主役の上の方の後ろ（anchor "範囲" なら範囲の右上寄りの決まった位置）
    const sb = kit.anchorBox(anchor, sil, "constructivism");
    if (circle) out.push(el("circle", sb ? { cx: sb.x + sb.w * 0.62, cy: sb.y + sb.h * 0.3, r: 150 * K, fill: red } : { cx: X(420), cy: Y(200), r: 150 * K, fill: red }));
    out.push(band(300, 330, 1000, 110, angle, black), band(260, 420, 1000, 46, 24, red), band(300, 120, 1000, 3, angle, black), band(300, 520, 1000, 3, angle, black));
    out.push(kit.path(G.rotate(G.rect(X(70), Y(60), 90 * K, 90 * K), angle, [X(115), Y(105)]), { fill: "none", stroke: black, "stroke-width": 5 * K }));
    const hw = halo ?? 10 * K;
    const r = ligne(fig, { area: a, background: null, line: line ?? black, width, colors: { 肌: black, 髪: black, 胴: red, 脚: black, 靴: paper, 道具: black, ...colors }, kinds });
    // 靴（紙の色）は細い黒の縁で形を見せる
    const shoes = Object.entries(r.groups).filter(([g]) => /^足[AB]$/.test(g)).map(([, s]) => kit.path(s, { fill: "none", stroke: black, "stroke-width": 2.5 * K })).join("");
    const person = kit.halo(sil, paper, hw) + r.人物 + shoes;
    return { ...r, 地: out.join(""), 人物: person, 前: "", get silhouette() { return fig.silhouette; } };
  };
}
