// 作風の部品：表現主義（gen.recipe.expressionism）。人物を gen.warp でゆがめて描く
//   kind "うねり"：渦＋波でゆがめた人物を ligne（太い揺れる輪郭・現実離れした色）で。地は強い渦と波でゆがめた横の帯（ムンクのような）
//   kind "木版"  ：傾けて伸ばす＋弱い波＋弱い渦でゆがめた人物を、木版画の部品（woodcut）で
// 作り方の元：graphics_workspace/style_cmp_12_warp の 1・3（2 の角ばりは部位の境目に隙間が出るので採らなかった）
// 条件：kind・strength（ゆがみの強さ。1 が初期、0 でゆがめない）・colors・line・width（うねり）・bands（地の帯 { colors, swirl, wave }／false。うねり）
//       woodcut（木版の条件。gen.recipe.woodcut にそのまま渡す）・area・kinds
// 位置・長さは 600px 四方で決めた値（ゆがみの中心・半径・波の振幅と波長）を area に合わせる
import { makeLigne } from "./ligne.mjs";
import { makeWoodcut } from "./woodcut.mjs";
export const EXPRESSIONISM_COLORS = { 肌: "#E9D27A", 髪: "#2B2A5E", 胴: "#2F7A5E", 脚: "#5B2A6E", 靴: "#F3EAD8", 道具: "#1A1410" };
export const EXPRESSIONISM_BANDS = ["#F29A2E", "#E2552B", "#F6C453", "#C8372D", "#2F5AA8", "#1B2B5E", "#E2552B", "#3A6FB8"];
export function makeExpressionism(kit) {
  const ligne = makeLigne(kit), woodcut = makeWoodcut(kit), W = kit.warp;
  return (fig, { kind = "うねり", strength = 1, colors = {}, line = "#1A1410", width, bands = {}, woodcut: wood = {}, area, kinds } = {}) => {
    kit.needFigure(fig, "expressionism");
    kit.oneOf(kind, ["うねり", "木版"], "expressionism", "kind");
    if (!(typeof strength === "number" && strength >= 0 && strength <= 3)) throw new Error("gen.recipe.expressionism：strength（ゆがみの強さ）は 0〜3 の数で書いてください");
    const el = kit.el, a = kit.areaOf(area, "expressionism"), { X, Y, K } = kit.scaler(a);
    // 強さ：角度・振幅・ずれ・伸び縮みに掛ける（1 のときは値をそのまま使う）
    const k = (v) => (strength === 1 ? v : v * strength), s1 = (v) => (strength === 1 ? v : 1 + (v - 1) * strength);
    const swirl = (cx, cy, ang, r) => W.swirl(X(cx), Y(cy), k(ang), r * K), wave = (ax, lx, ay, ly) => W.wave(k(ax) * K, lx * K, k(ay) * K, ly * K);
    if (kind === "木版") {
      const f = W.chain(W.lean(X(300), Y(300), s1(0.9), s1(1.08), k(0.18)), wave(8, 44, 5, 60), swirl(300, 280, 0.12, 200));
      return woodcut(W.figure(fig, f), { area: a, kinds, ...wood });
    }
    const f = W.chain(swirl(300, 300, 0.32, 240), wave(14, 38, 9, 52));
    const wf = W.figure(fig, f);
    let ground = "";
    if (bands) {
      const cols = bands.colors ?? EXPRESSIONISM_BANDS, sw = bands.swirl ?? 0.9, wv = bands.wave ?? 1;
      if (!(Array.isArray(cols) && cols.length >= 2)) throw new Error("gen.recipe.expressionism：bands.colors は2色以上の並びで書いてください");
      const fb = W.chain(swirl(330, 260, sw, 300), wave(22 * wv, 60, 26 * wv, 90));
      for (let i = -2; i < 16; i++) {
        const top = [], bot = [];
        for (let x = -80; x <= 680; x += 10) { top.push(fb(X(x), Y(i * 42))); bot.push(fb(X(x), Y(i * 42 + 44))); }
        ground += el("path", { d: kit.poly([...top, ...bot.reverse()], true), fill: cols[(i + 16) % cols.length] });
        ground += el("path", { d: kit.poly(top, false), fill: "none", stroke: line, "stroke-width": 1.6 * K, "stroke-opacity": 0.35 });
      }
    }
    const r = ligne(wf, { area: a, background: null, line, width: width ?? 5 * K, colors: { ...EXPRESSIONISM_COLORS, ...colors }, kinds });
    r.地 = ground || kit.rect(a, "#F29A2E");
    return r;
  };
}
