// 生成スクリプトの部品：全体にかける仕上げ（質感の層。gen.finish）。tools/gen.mjs が gen に入れる
//
// 絵の上に重ねるだけで効く質感（作品のいちばん上の層に置く。文字にもかかる）。ベタ塗りを「刷った物・撮った物」に見せる
// 版ずれ・色のにじみのように絵の中身を作り直すものは、作風の部品（gen.recipe.*）の側で扱う
// 手本：graphics_workspace/draft_verify_8_riso_kick の「紙の粒」。作り方の元：graphics_workspace/style_cmp_15_finish
//
// gen.finish(組の名前 か { 種類: 条件 }, { w, h, id, strength, dpi }) → { svg, 紙の粒, 繊維 }（dpi は紙の粒・繊維の画像の細かさ。初期 150）
//   svg   …custom 要素（仕上げの層）の中身。(0, 0)〜(w, h) に描く
//   紙の粒・繊維 …image 要素の中身（gen.texture。その種類を使わない組では null）。どちらも作品のいちばん上に、svg の層より上に置く
//   id    …画像の種の名前（紙の粒は「紙の粒_<id>」、繊維は「繊維_<id>」で gen.texture を呼ぶ）と、filter・gradient の id の頭
//   strength …組全体の強さ（1 が初期。0.5 で半分、2 で倍。「もう少しかすれさせて」はこの数か種類ごとの条件を変える）
// 種類（7つ）：
//   紙の粒 { ink, strength }          …紙の色の細かい粒・繊維・しみ（インクのかすれ。画像）
//   繊維   { ink, strength }          …暗い色の gen.texture を薄く（紙の繊維・しみ。画像）
//   焼け   { color, opacity }         …生成りの色を乗算で重ねる（紙の焼け）
//   網目   { pitch, r, color, opacity } …細かい網点を乗算で全体に（新聞の網点）
//   粒子   { freq, light, dark, cut }  …feTurbulence のノイズを、明るい粒と暗い粒にして重ねる（フィルムの粒子・画面のノイズ）
//   周辺   { strength, color }         …四隅を暗く（放射のグラデーション）
//   光漏れ { opacity }                 …ぼかした暖色の光を隅からスクリーンで重ねる（フィルムの光漏れ。暗い地のほうが効く）
// 組（6つ。style_cmp_15_finish で確かめた組み合わせ）：印刷・版画・紙・画面・写真・フィルム。作風ごとの組は styles/art_styles.json の finish

export const FINISH_SETS = {
  印刷: { 紙の粒: { ink: "#F7F3EA", strength: 1.2 }, 焼け: { color: "#F1E2BE", opacity: 0.45 }, 網目: {} },
  版画: { 紙の粒: { ink: "#EFE5CF", strength: 1.8 }, 繊維: { ink: "#5A4630", strength: 0.35 } },
  紙: { 焼け: { color: "#EADBB8", opacity: 0.3 }, 繊維: { ink: "#6B5A44", strength: 0.3 }, 紙の粒: { ink: "#F7F0E0", strength: 0.7 } },
  画面: { 粒子: { freq: 0.85, light: 0.3, dark: 0.45 }, 周辺: { strength: 0.6 } },
  写真: { 粒子: { freq: 1.4, light: 0.14, dark: 0.08, cut: 0.62 }, 周辺: { strength: 0.22, color: "#3A2E5C" } },
  フィルム: { 光漏れ: {}, 粒子: { freq: 1, light: 0.3, dark: 0.12 } },
};
export const FINISH_KINDS = ["紙の粒", "繊維", "焼け", "網目", "粒子", "周辺", "光漏れ"];

export function makeFinish(el, texture, hash) {
  const finish = (spec, { w, h, id, strength = 1, dpi } = {}) => {
    // 作風の一覧（catalog の「仕上げ：なし」）の作風には仕上げをかけない。要素ごと作らないよう、はっきり知らせる
    if (spec === "なし") throw new Error("gen.finish：仕上げ「なし」の作風には仕上げをかけません。仕上げの要素（custom・image）を作らず、gen.finish も呼ばないでください");
    const set = typeof spec === "string" ? FINISH_SETS[spec] : spec;
    if (!set || typeof set !== "object") throw new Error(`gen.finish：仕上げの組「${spec}」はありません（ある組：${Object.keys(FINISH_SETS).join("・")}。または { 種類: 条件 } で書く）`);
    const bad = Object.keys(set).filter((k) => !FINISH_KINDS.includes(k));
    if (bad.length) throw new Error(`gen.finish：仕上げの種類「${bad.join("・")}」はありません（ある種類：${FINISH_KINDS.join("・")}）`);
    if (!(w > 0 && h > 0)) throw new Error("gen.finish：w・h（仕上げをかける範囲の大きさ）を書いてください");
    if (!(typeof strength === "number" && strength >= 0 && strength <= 3)) throw new Error("gen.finish：strength（強さ）は 0〜3 の数で書いてください");
    const k = (v) => (strength === 1 ? v : Math.min(1, v * strength)), pre = `fn_${hash(JSON.stringify([spec, w, h, id ?? "", strength])).toString(36)}`;   // 強さが違えば別の定義（同じ id で中身が違うと、後の指定が効かない）
    const name = id ?? pre, rect = (attrs) => el("rect", { x: 0, y: 0, width: w, height: h, ...attrs });
    const out = { svg: "", 紙の粒: null, 繊維: null };
    for (const [kind, o = {}] of Object.entries(set)) {
      if (kind === "紙の粒" || kind === "繊維") {
        const def = kind === "紙の粒" ? { ink: "#F7F3EA", strength: 1.2 } : { ink: "#5A4630", strength: 0.35 };
        out[kind] = texture(`${kind}_${name}`, { w, h, ...(dpi ? { dpi } : {}), ink: o.ink ?? def.ink, strength: strength === 1 ? o.strength ?? def.strength : (o.strength ?? def.strength) * strength });
      } else if (kind === "焼け") {
        out.svg += rect({ fill: o.color ?? "#F1E2BE", opacity: k(o.opacity ?? 0.45), style: "mix-blend-mode:multiply" });
      } else if (kind === "網目") {
        const pitch = o.pitch ?? 5, r = o.r ?? 0.85;
        let s = "";
        for (let y = pitch / 2; y < h; y += pitch) for (let x = (Math.round(y / pitch) % 2) * (pitch / 2) + pitch / 2; x < w; x += pitch) s += el("circle", { cx: x, cy: y, r });
        out.svg += el("g", { fill: o.color ?? "#D9CCB0", opacity: k(o.opacity ?? 0.6), style: "mix-blend-mode:multiply" }, s);
      } else if (kind === "粒子") {
        const freq = o.freq ?? 0.9, light = k(o.light ?? 0.35), dark = k(o.dark ?? 0.35), cut = o.cut ?? 0.56;
        const f = (fid, white, seed) => el("filter", { id: fid, x: 0, y: 0, width: 1, height: 1 },
          el("feTurbulence", { type: "fractalNoise", baseFrequency: freq, numOctaves: 2, seed }) +
          el("feColorMatrix", { type: "matrix", values: `0 0 0 0 ${white} 0 0 0 0 ${white} 0 0 0 0 ${white} 9 0 0 0 ${-9 * cut}` }));
        out.svg += el("defs", {}, f(`${pre}_明`, 1, 3) + f(`${pre}_暗`, 0, 11)) +
          (light > 0 ? rect({ filter: `url(#${pre}_明)`, opacity: light }) : "") + (dark > 0 ? rect({ filter: `url(#${pre}_暗)`, opacity: dark }) : "");
      } else if (kind === "周辺") {
        const c = o.color ?? "#000000";
        out.svg += el("defs", {}, el("radialGradient", { id: `${pre}_周`, cx: 0.5, cy: 0.5, r: 0.75 }, el("stop", { offset: 0.55, "stop-color": c, "stop-opacity": 0 }) + el("stop", { offset: 1, "stop-color": c, "stop-opacity": k(o.strength ?? 0.45) }))) +
          rect({ fill: `url(#${pre}_周)` });
      } else if (kind === "光漏れ") {
        const sx = w / 600, sy = h / 600, m = Math.min(sx, sy), op = (v) => k(v * (o.opacity ?? 1));
        out.svg += el("defs", {}, el("filter", { id: `${pre}_漏`, x: "-50%", y: "-50%", width: "200%", height: "200%" }, el("feGaussianBlur", { stdDeviation: 40 * m }))) +
          el("g", { filter: `url(#${pre}_漏)`, style: "mix-blend-mode:screen" },
            el("ellipse", { cx: 20 * sx, cy: 500 * sy, rx: 190 * m, ry: 280 * m, fill: "#FF7A2E", opacity: op(0.85) }) + el("ellipse", { cx: 600 * sx, cy: 30 * sy, rx: 200 * m, ry: 150 * m, fill: "#FF3F7F", opacity: op(0.7) }) +
            el("ellipse", { cx: 120 * sx, cy: 600 * sy, rx: 260 * m, ry: 80 * m, fill: "#FFC85A", opacity: op(0.8) }));
      }
    }
    return out;
  };
  finish.sets = () => Object.keys(FINISH_SETS);
  return finish;
}
