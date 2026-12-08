// 生成スクリプトの部品：刷りの表現（gen.screen）。tools/gen.mjs が gen に入れる
//
// 網点（dots）・線の網（lines）：形（gen.geo の形）の中に、濃さ（0〜1）に応じた大きさの点・太さの線を並べ、形で切り抜く
//   濃さは数か (x, y) → 0〜1 の関数（gen.photo の tone・gen.field の light などをそのまま渡せる）
//   SVG の <pattern> は使わない（Mac のプレビューなどで模様の大きさがずれる）。点・線を直接並べる
// 粒（grain）：形の中の決まった候補の位置に小さな円を置く。濃さは「どの候補を採るか」だけを変える（調整しても粒が総入れ替えにならない）
// 版（plate）：色ごとの版を重ねる包み。少しずらす（版ずれ）・乗算で重ねる（重なった所が混ざって暗くなる。リゾグラフ・シルクスクリーンの刷り）
import { hash, rng } from "./gen.mjs";

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

export function makeScreen(design, geoOf, el, round, seedOf = (id) => hash(id)) {
  const px = design.format?.unit === "px";
  const D = { pitch: px ? 10 : 1.6, gap: px ? 9 : 1.4, grain: px ? 2.4 : 0.4, rMin: px ? 0.6 : 0.1, rMax: px ? 1.15 : 0.19 };
  const toneOf = (tone, name) => {
    if (typeof tone === "number") return () => tone;
    if (typeof tone === "function") return tone;
    throw new Error(`gen.screen.${name}：tone は 0〜1 の数か、(x, y) → 0〜1 の関数で書いてください`);
  };
  const need = (shape, name) => {
    const G = geoOf();
    if (shape === null || shape === undefined) return null;
    if (!(shape instanceof G.paper.PathItem)) throw new Error(`gen.screen.${name}：形（gen.geo・gen.field・gen.photo で作ったもの）を渡してください`);
    return G.isEmpty(shape) ? null : shape;
  };
  // 形で切り抜く。clipPath の id は形と条件から決める（作り直しても同じ・別の要素と重ならない）
  const clip = (shape, inner, attrs, salt) => {
    const G = geoOf(), d = G.d(shape), id = `scr_${hash(d + "|" + salt).toString(36)}`;
    return el("defs", {}, el("clipPath", { id }, el("path", { d }))) + el("g", { "clip-path": `url(#${id})`, ...attrs }, inner);
  };
  // 回した格子の点を、形の外枠の範囲だけ並べる
  const grid = (b, step, angle, fn) => {
    const a = (angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = Math.hypot(b.w, b.h) / 2 + step;
    const n0 = Math.ceil(R / step);
    for (let iv = -n0; iv <= n0; iv++) for (let iu = -n0; iu <= n0; iu++) {
      const u = iu * step, v = iv * step, x = cx + u * ca - v * sa, y = cy + u * sa + v * ca;
      if (x < b.x - step || x > b.x + b.w + step || y < b.y - step || y > b.y + b.h + step) continue;
      fn(x, y, iu, iv);
    }
  };

  const screen = {
    // 網点：pitch（点の間隔）・angle（格子の角度。版ごとに変えるとモアレが出にくい：15・45・75 など）・tone（濃さ）・color
    //       gain（点の大きさの倍率。1 で tone=1 の点がほぼ升目を埋める）・min（これより薄い所は点を置かない）
    //       shape："circle"（初期）か "square"
    dots: (shape, { pitch = D.pitch, angle = 45, tone = 0.5, color = "#000", gain = 1.08, min = 0.03, dot = "circle" } = {}) => {
      shape = need(shape, "dots"); if (!shape) return "";
      if (!(pitch > 0)) throw new Error("gen.screen.dots：pitch（点の間隔）は正の数で書いてください");
      const G = geoOf(), b = G.bounds(shape), t = toneOf(tone, "dots");
      const est = ((b.w + 2 * pitch) * (b.h + 2 * pitch)) / (pitch * pitch);
      if (est > 250000) throw new Error(`gen.screen.dots：点が多すぎます（およそ ${Math.round(est)} 個）。pitch を大きくしてください`);
      let out = "";
      grid(b, pitch, angle, (x, y) => {
        const k = clamp(t(x, y));
        if (k < min) return;
        const r = pitch * Math.sqrt(k / Math.PI) * gain;
        // 点の一部でも形にかかれば置く（はみ出しは切り抜きで消える）
        if (!G.contains(shape, [x, y]) && !G.contains(shape, [x + r, y]) && !G.contains(shape, [x - r, y]) && !G.contains(shape, [x, y + r]) && !G.contains(shape, [x, y - r])) return;
        out += dot === "square" ? `<rect x="${round(x - r * 0.886)}" y="${round(y - r * 0.886)}" width="${round(r * 1.772)}" height="${round(r * 1.772)}"/>` : `<circle cx="${round(x)}" cy="${round(y)}" r="${round(r)}"/>`;
      });
      return out ? clip(shape, out, { fill: color }, `dots|${pitch}|${angle}|${color}`) : "";
    },
    // 線の網：gap（線の間隔）・angle（線の向き）・tone（濃さ。線の太さ＝gap×濃さ。関数なら線に沿って太さが変わる）・color
    //         step（太さを読む間隔。初期は gap の半分）・min（これより細い所は線を切る）
    lines: (shape, { gap = D.gap, angle = -35, tone = 0.4, color = "#000", step, min = 0.04 } = {}) => {
      shape = need(shape, "lines"); if (!shape) return "";
      if (!(gap > 0)) throw new Error("gen.screen.lines：gap（線の間隔）は正の数で書いてください");
      const G = geoOf(), b = G.bounds(shape), t = toneOf(tone, "lines"), st = step ?? gap / 2;
      const a = (angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = Math.hypot(b.w, b.h) / 2 + gap;
      const ds = [];
      for (let v = -Math.ceil(R / gap) * gap; v <= R; v += gap) {
        // 線を st おきに読み、太さ（gap×濃さ）の帯の輪郭を作る。細すぎる所で帯を切る
        let run = [];
        const flush = () => {
          if (run.length >= 2) {
            const top = run.map(([x, y, w]) => [x - (sa * w) / 2, y + (ca * w) / 2]), bot = run.map(([x, y, w]) => [x + (sa * w) / 2, y - (ca * w) / 2]).reverse();
            ds.push("M" + [...top, ...bot].map(([x, y]) => `${round(x)},${round(y)}`).join(" L") + " Z");
          }
          run = [];
        };
        for (let u = -R; u <= R + 1e-9; u += st) {
          const x = cx + u * ca - v * sa, y = cy + u * sa + v * ca;
          if (x < b.x - st || x > b.x + b.w + st || y < b.y - st || y > b.y + b.h + st) { flush(); continue; }
          const k = clamp(t(x, y));
          if (k < min) { flush(); continue; }
          run.push([x, y, gap * k]);
        }
        flush();
      }
      return ds.length ? clip(shape, el("path", { d: ds.join(" ") }), { fill: color }, `lines|${gap}|${angle}|${color}`) : "";
    },
    // 粒：pitch（候補の間隔。ゆらした格子）・tone（濃さ。候補ごとの基準 u が濃さより小さいと置く）・color・rMin / rMax（粒の半径）
    //       seedId（候補の並びの種の名前。初期は形から決まる。部位ごとに名前を付けると、形を少し直しても並びが保たれやすい）
    //       maxDots（置く粒の上限。超えるとエラー。初期 60000）
    // 候補の位置・基準・半径は濃さと関係なく決まるので、濃くすると前の粒はすべて残り、粒が足されるだけ。粒は形からはみ出さない（切り抜きを使わない）
    grain: (shape, { pitch = D.grain, tone = 0.5, color = "#000", rMin = D.rMin, rMax = D.rMax, seedId, maxDots = 60000 } = {}) => {
      shape = need(shape, "grain"); if (!shape) return "";
      if (!(pitch > 0)) throw new Error("gen.screen.grain：pitch（粒の候補の間隔）は正の数で書いてください");
      if (!(rMin > 0 && rMax >= rMin)) throw new Error("gen.screen.grain：rMin・rMax（粒の半径）は 0 より大きく、rMin ≦ rMax で書いてください");
      const G = geoOf(), b = G.bounds(shape), t = toneOf(tone, "grain");
      const est = (b.w * b.h) / (pitch * pitch);
      if (est > 400000) throw new Error(`gen.screen.grain：粒の候補が多すぎます（およそ ${Math.round(est)} 個）。pitch を大きくしてください`);
      const r = rng(seedOf(seedId ?? `粒:${hash(G.d(shape)).toString(36)}`));
      const ds = [];
      for (let y = b.y; y < b.y + b.h; y += pitch) for (let x = b.x; x < b.x + b.w; x += pitch) {
        // 乱数は候補ごとに必ず4つ使う（採るかどうかで並びがずれないように）
        const cx = x + (r() - 0.5) * pitch, cy = y + (r() - 0.5) * pitch, u = r(), rad = rMin + r() * (rMax - rMin);
        if (!G.contains(shape, [cx, cy]) || !G.contains(shape, [cx + rad, cy]) || !G.contains(shape, [cx - rad, cy]) || !G.contains(shape, [cx, cy + rad]) || !G.contains(shape, [cx, cy - rad])) continue;
        if (u >= clamp(t(cx, cy))) continue;
        const rr = round(rad);
        ds.push(`M${round(cx - rad)},${round(cy)}a${rr},${rr} 0 1,0 ${round(rad * 2)},0a${rr},${rr} 0 1,0 ${round(-rad * 2)},0`);
      }
      if (ds.length > maxDots) throw new Error(`gen.screen.grain：粒が ${ds.length} 個あり、上限 ${maxDots} を超えています（tone を薄くするか pitch を大きくしてください）`);
      return ds.length ? el("path", { d: ds.join(""), fill: color }) : "";
    },
    // 版：中身を1つの版として包む。dx・dy（版ずれ。紙面の単位）・blend（"multiply" 乗算＝初期・"normal" ふつうに重ねる）・opacity
    // 色の版は、薄い色（黄）から濃い色（青・黒）の順に重ねると刷りらしい。どの版も乗算なら順番で色は変わらない
    plate: (inner, { dx = 0, dy = 0, blend = "multiply", opacity } = {}) => {
      if (typeof inner !== "string") throw new Error("gen.screen.plate：版の中身（SVG の文字）を渡してください");
      if (!["multiply", "normal"].includes(blend)) throw new Error(`gen.screen.plate：blend は multiply か normal です（いまは ${blend}）`);
      return el("g", { style: blend === "multiply" ? "mix-blend-mode:multiply" : undefined, transform: dx || dy ? `translate(${round(dx)},${round(dy)})` : undefined, opacity }, inner);
    },
  };
  return screen;
}
