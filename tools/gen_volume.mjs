// 生成スクリプトの部品：平らな形を立体として陰を付ける（gen.volume）。tools/gen.mjs が gen に入れる。作風の部品（tools/recipes/）では kit.volume
//
// 作り方：形の縁までの距離（gen.field.distance）→ 縁から内へ丸く盛り上がる高さ（半径 round の円の断面。これより深い所は平ら）
//   → 高さの格子をぼかす（距離の格子のでこぼこが、しわ・放射の筋になるのを防ぐ）→ 傾きから面の向き（法線）
//   → 光との内積などで 0〜1 の値 → 値の段ごとに形を取り出して（gen.field.levels）下から重ねて塗る
// 作り方の元：graphics_workspace/style_cmp_10_volume（クレイモーフィズム・Y2K のクローム・バロック）
//
// gen.volume(形, { step, round, soften, pad }) → 立体 V
//   step   …格子の間隔（紙面の単位。初期は画面用 2px・印刷用 0.3mm）。細かいほど遅い
//   round  …縁から丸みが続く深さ（紙面の単位）。null（初期）なら形のいちばん深い所まで（全体が丸い管・玉）。小さいと縁だけ丸く上が平ら（粘土）
//   soften …高さのぼかし（格子の数。初期 2）
//   pad    …形のまわりの余白（初期 step の3倍）
// V.normal(x, y) → [x, y, z]（面の向き。z が手前）
// V.light(向き, { ambient, gain, power }) → (x, y) → 0〜1：ambient + gain × max(0, 面の向き・光の向き)^power（向きは [x, y, z]。左上・手前からなら [-0.5, -0.6, 0.6]）
// V.gloss(向き, power) → (x, y) → 0〜1：つや（光と視線の中間の向きとの内積の power 乗）
// V.reflect() → (x, y) → 0〜1：映り込みの上下（0：空の側・0.5：正面・1：地面の側）。クロームの映り込みに使う
// V.bands(値, 段の並び) → 形の並び：値が各段より大きい所（形の外は切る。ない段は null）
// V.paint(値, 段の並び, 色(段) → 色, attrs) → SVG の文字：色(0) で形全体 → 段ごとに 色(段) を重ねる
// 段を細かく（12〜16）すると、なめらかな陰に見える。filter・グラデーションを使わず、平塗りの形だけで書く（PDF でも同じに出る）

const clamp = (v) => Math.max(0, Math.min(1, v));
export const unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
// 段の値：from〜to を n+1 等分した間の n 個
export const stepsOf = (n, from = 0, to = 1) => Array.from({ length: n }, (_, i) => from + ((i + 1) * (to - from)) / (n + 1));

export function makeVolume(geoOf, fieldOf, el, px) {
  return (shape, { step = px ? 2 : 0.3, round = null, soften = 2, pad } = {}) => {
    const G = geoOf(), F = fieldOf();
    if (!shape || typeof shape.contains !== "function") throw new Error("gen.volume：立体にする形（gen.geo の形）を渡してください");
    if (!(step > 0)) throw new Error("gen.volume：step（格子の間隔）は正の数で書いてください");
    if (round !== null && !(round > 0)) throw new Error("gen.volume：round（丸みの深さ）は正の数か null で書いてください");
    if (!(Number.isInteger(soften) && soften >= 0 && soften <= 10)) throw new Error("gen.volume：soften（高さのぼかし）は 0〜10 の整数で書いてください");
    const b = G.bounds(shape), pd = pad ?? step * 3, box = { x: b.x - pd, y: b.y - pd, w: b.w + pd * 2, h: b.h + pd * 2 };
    const d = F.distance((x, y) => G.contains(shape, [x, y]), { box, step });
    const nx = Math.ceil(box.w / step) + 1, ny = Math.ceil(box.h / step) + 1;
    if (nx * ny > 4e6) throw new Error(`gen.volume：格子が細かすぎます（${nx}×${ny}）。step を大きくしてください`);
    const D = new Float32Array(nx * ny);
    let deep = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = d(box.x + i * step, box.y + j * step); D[j * nx + i] = v; deep = Math.min(deep, v); }
    const Rr = round ?? -deep;
    let H = D.map((v) => { const t = clamp(-v / Rr); return Rr * Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)); });
    // 箱ぼかし（半径 soften 格子）を2回
    const boxBlur = (src) => {
      const tmp = new Float32Array(src.length), out = new Float32Array(src.length), r = soften;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let sum = 0, n = 0; for (let k = -r; k <= r; k++) { const ii = i + k; if (ii >= 0 && ii < nx) { sum += src[j * nx + ii]; n++; } } tmp[j * nx + i] = sum / n; }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let sum = 0, n = 0; for (let k = -r; k <= r; k++) { const jj = j + k; if (jj >= 0 && jj < ny) { sum += tmp[jj * nx + i]; n++; } } out[j * nx + i] = sum / n; }
      return out;
    };
    if (soften > 0) H = boxBlur(boxBlur(H));
    const at = (i, j) => H[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
    const N = new Float32Array(nx * ny * 3);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const hx = (at(i + 1, j) - at(i - 1, j)) / (2 * step), hy = (at(i, j + 1) - at(i, j - 1)) / (2 * step), l = Math.hypot(hx, hy, 1), q = (j * nx + i) * 3;
      N[q] = -hx / l; N[q + 1] = -hy / l; N[q + 2] = 1 / l;
    }
    const normal = (x, y) => {
      const fx = Math.max(0, Math.min(nx - 1.001, (x - box.x) / step)), fy = Math.max(0, Math.min(ny - 1.001, (y - box.y) / step)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
      const o = [0, 0, 0];
      for (const [di, dj, w] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) { const q = ((j + dj) * nx + i + di) * 3; o[0] += N[q] * w; o[1] += N[q + 1] * w; o[2] += N[q + 2] * w; }
      return unit(o);
    };
    const needDir = (v, name) => { if (!(Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === "number") && Math.hypot(...v) > 0)) throw new Error(`gen.volume の ${name}：光の向きは [x, y, z]（z が手前）で書いてください`); return unit(v); };
    const V = {
      shape, box, step, normal,
      light: (dir, { ambient = 0, gain = 1, power = 1 } = {}) => { const L = needDir(dir, "light"); return (x, y) => { const n = normal(x, y); return clamp(ambient + gain * Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) ** power); }; },
      gloss: (dir, power = 24) => { const L = needDir(dir, "gloss"), Hv = unit([L[0], L[1], L[2] + 1]); return (x, y) => { const n = normal(x, y); return Math.max(0, n[0] * Hv[0] + n[1] * Hv[1] + n[2] * Hv[2]) ** power; }; },
      reflect: () => (x, y) => { const n = normal(x, y); return clamp(0.5 + 0.5 * (2 * n[2] * n[1])); },
      bands: (value, levels) => {
        if (typeof value !== "function" || !Array.isArray(levels)) throw new Error("gen.volume の bands：値（(x, y) → 数）と段の並びを渡してください");
        return F.levels((x, y) => -value(x, y), levels.map((lv) => -lv), { box, step, smooth: step / 4, minArea: step * step * 1.5 }).map((s) => (s ? G.intersect(s, shape) : null));
      },
      paint: (value, levels, colorAt, attrs = {}) => {
        let s = el("path", { d: G.d(shape), fill: colorAt(0), ...attrs });
        V.bands(value, levels).forEach((bd, i) => { if (bd && !G.isEmpty(bd)) s += el("path", { d: G.d(bd), fill: colorAt(levels[i]), ...attrs }); });
        return s;
      },
    };
    return V;
  };
}
