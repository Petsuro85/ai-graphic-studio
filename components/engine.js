// design.json から、要素ごとにグループ分けした SVG を組み立て、検査する（ブラウザの中で動く）
// tools/build.mjs が呼ぶ。作品の index.html も、名札と方眼の表示に drawOverlay を使う
// 単位はすべて mm（紙の実寸）。文字の大きさだけ pt で受け取り、mm に直す
(() => {
  const NS = "http://www.w3.org/2000/svg", XLINK = "http://www.w3.org/1999/xlink", INK = "http://www.inkscape.org/namespaces/inkscape";
  const PT = 25.4 / 72;
  const SIZES = { A3: [297, 420], A4: [210, 297], A5: [148, 210] };
  // custom とイラストに使ってよい書き方。出力は SVG・PNG・PDF（Illustrator での再編集は求めない）ので、切り抜き・模様・ぼかしも使える
  // 外のファイルを読む feImage・script・foreignObject・style（CSS）は使えない
  const ALLOWED = new Set(["g", "path", "rect", "circle", "ellipse", "polygon", "polyline", "line", "text", "tspan", "image", "use", "defs", "title",
    "linearGradient", "radialGradient", "stop", "clipPath", "mask", "pattern",
    "filter", "feGaussianBlur", "feOffset", "feFlood", "feComposite", "feMerge", "feMergeNode", "feColorMatrix", "feTurbulence", "feDisplacementMap", "feBlend", "feDropShadow", "feMorphology"]);
  const NG_WORDS = ["No.1", "No1", "ナンバーワン", "日本一", "最安", "業界初", "絶対", "必ず", "100%", "完全"];

  const num = (n) => String(Math.round(n * 100) / 100);
  function mk(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) e.setAttribute(k, typeof v === "number" ? num(v) : v);
    if (parent) parent.appendChild(e);
    return e;
  }

  // 文字の実際の形（インク）の範囲。getBBox は書体の行の箱を返し、上下に余白が出るため、高さは canvas で測る
  const cv = document.createElement("canvas").getContext("2d");
  // 縦組み（writing-mode）の文字は、基準線から上下を測る横組みの方法では列の長さが出ないため、1字ずつの範囲（字の枠）を合わせる
  // 縦中横の重ね描き（data-tcy-draw）は、列の中に透明で残した数字の1字分の場所に収まるので、その場所で数える
  function ink(g) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const t of g.querySelectorAll("text")) {
      if (t.hasAttribute("data-tcy-draw")) continue;
      if (/vertical/.test(t.getAttribute("style") || "")) {
        for (let i = 0, n = t.getNumberOfChars(); i < n; i++) {
          const e = t.getExtentOfChar(i); if (!e.height) continue;
          x0 = Math.min(x0, e.x); x1 = Math.max(x1, e.x + e.width); y0 = Math.min(y0, e.y); y1 = Math.max(y1, e.y + e.height);
        }
        continue;
      }
      const b = t.getBBox(); if (!b.width) continue;
      const base = +t.getAttribute("y"); let asc = 0, desc = 0;
      for (const s of t.querySelectorAll("tspan")) {
        const size = +s.getAttribute("font-size");
        cv.font = `${s.getAttribute("font-weight")} 100px "${s.getAttribute("font-family")}"`;
        const mt = cv.measureText(s.textContent);
        asc = Math.max(asc, (mt.actualBoundingBoxAscent * size) / 100); desc = Math.max(desc, (mt.actualBoundingBoxDescent * size) / 100);
      }
      x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x + b.width); y0 = Math.min(y0, base - asc); y1 = Math.max(y1, base + desc);
    }
    return x0 === Infinity ? { x: 0, y: 0, width: 0, height: 0 } : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }

  // 画面用（unit: "px"）は widthPx・heightPx。文字の大きさも px で書く
  function pageSize(f) {
    if (f.widthPx) return [f.widthPx, f.heightPx];
    if (f.widthMm) return [f.widthMm, f.heightMm];
    const [w, h] = SIZES[f.size];
    return f.orientation === "landscape" ? [h, w] : [w, h];
  }

  // 縁取り：{ width, color } か、その並び（多重フチ。外側から太い順に重ねる）。width は文字の輪郭から外へ広がる幅
  const outlinesOf = (o) => (Array.isArray(o.outline) ? o.outline : o.outline ? [o.outline] : []).filter((x) => x && x.width > 0).slice().sort((a, b) => b.width - a.width);

  // 文字の行を積み、枠に入るまで全体を同じ割合で縮める。戻り値は縮めた割合
  // rows: [{ spans: [{ text, size(pt), font, color }] }]
  function stack(g, id, rows, box0, o, ctx) {
    // 文字の形で切り抜く所（fill.image・knockout）は、詰め（palt）を使わずに組む。書体から取り出した輪郭（詰めのない字形）と位置を一致させるため
    if ((o.fill?.image || o.knockout) && o.palt === undefined) o = { ...o, palt: false };
    // 縁取りは文字の外側に付くので、その太さの分だけ内側の枠に収める（隣の枠と縁取りが重ならないように）
    const ols = outlinesOf(o), pad = ols[0]?.width || 0;
    const box = pad ? { x: box0.x + pad, y: box0.y + pad, w: box0.w - 2 * pad, h: box0.h - 2 * pad } : box0;
    const minPt = Math.min(...rows.flatMap((r) => r.spans.map((s) => s.size)));
    const maxPt = Math.max(...rows.flatMap((r) => r.spans.map((s) => s.size)));
    // 要素の minSize でも、形式の最小サイズ（取引先の基準があればその大きいほう）より小さくはできない
    const minSize = Math.max(o.minSize ?? 0, ctx.minTextPt);
    const floor = minSize / minPt;   // これより縮めると最小の文字サイズを下回る
    let k = o.k ?? 1;
    for (let i = 0; i < 8; i++) {
      drawRows(g, id, rows, box, o, k, ctx);
      if (o.k !== undefined || o.fit === "none") break;
      const b = ink(g);
      const s = Math.min(box.w / b.width, box.h / b.height);
      if (s >= 0.999) break;
      if (k * s < floor) { k = floor; drawRows(g, id, rows, box, o, k, ctx); break; }
      k *= s * 0.995;
    }
    // 枠の中で、指定の寄せ方に合わせる（transform を使わず座標を直接動かす）
    const b = ink(g), al = o.align || "center", va = o.valign || "middle";
    const dx = al === "left" ? box.x - b.x : al === "right" ? box.x + box.w - (b.x + b.width) : box.x + box.w / 2 - (b.x + b.width / 2);
    const dy = va === "top" ? box.y - b.y : va === "bottom" ? box.y + box.h - (b.y + b.height) : box.y + box.h / 2 - (b.y + b.height / 2);
    for (const t of g.querySelectorAll("text")) {
      t.setAttribute("x", num(+t.getAttribute("x") + dx));
      t.setAttribute("y", num(+t.getAttribute("y") + dy));
    }
    if (o.fill?.image) imageFill(g, o, ctx);
    // 読みやすさの検査：多重フチは、文字にいちばん近い（内側の）縁の色と比べる
    ctx.texts.push({ id, g, box: box0, k, minPt, maxPt, minSize, outline: pad, on: o.on, color: rows[0].spans[0].color, colors: [...new Set(rows.flatMap((r) => r.spans.map((s) => s.color)))], outlineColor: ols.at(-1)?.color, allowOverlap: o.allowOverlap, owner: o.owner || id });
    return k;
  }

  function drawRows(g, id, rows, box, o, k, ctx) {
    g.replaceChildren();
    const V = !!o.vertical, al = o.align || "center", va = o.valign || "middle", lh = o.lineHeight ?? (V ? 1.5 : 1.15);
    // 縦組み（vertical）：行は右から左へ並ぶ列。列の中の寄せは valign（上・中央・下）
    const x = V ? 0 : al === "left" ? box.x : al === "right" ? box.x + box.w : box.x + box.w / 2;
    const anchor = V ? (va === "top" ? "start" : va === "bottom" ? "end" : "middle") : al === "left" ? "start" : al === "right" ? "end" : "middle";
    let y = V ? (va === "top" ? box.y : va === "bottom" ? box.y + box.h : box.y + box.h / 2) : box.y, prev = 0, cx = box.x + box.w;
    rows.forEach((row, i) => {
      const size = Math.max(...row.spans.map((s) => s.size)) * ctx.pt * k;
      if (V) cx -= i === 0 ? size / 2 : ((prev + size) / 2) * lh + (row.gap || 0) * k;
      else y += i === 0 ? size * 0.88 : Math.max(prev * (lh - 0.88) + size * 0.88, size * lh * 0.8) + (row.gap || 0) * k;
      prev = size;
      const x0 = V ? cx : x;
      const name = rows.length > 1 ? `${id}_${i + 1}` : id;
      const layers = [], ols = outlinesOf(o), outer = ols[0]?.width || 0;
      // 立体（extrude）：外側の縁の形を、奥へ steps 段ずらして重ねる（POP の立体文字）。影はその後ろ
      if (o.shadow) { const ex = o.extrude; layers.push(["影", { color: o.shadow.color, width: outer, dx: (o.shadow.dx + (ex ? ex.dx ?? 0 : 0)) * k, dy: (o.shadow.dy + (ex ? ex.dy ?? 0 : 0)) * k }]); }
      if (o.extrude) {
        const ex = o.extrude, n = Math.max(1, Math.min(40, ex.steps ?? Math.ceil(Math.hypot(ex.dx ?? 0, ex.dy ?? 0) / (0.25 * ctx.k))));
        for (let j = n; j >= 1; j--) layers.push([`立体_${j}`, { color: ex.color ?? "#000000", width: outer, dx: ((ex.dx ?? 0) * j / n) * k, dy: ((ex.dy ?? 0) * j / n) * k }]);
      }
      ols.forEach((ol, j) => layers.push([j ? `縁${j + 1}` : "縁", ol]));
      layers.push(["", null]);
      for (const [suffix, ol] of layers) {
        const t = mk("text", { id: suffix ? `${name}_${suffix}` : name, x: x0 + (ol?.dx || 0), y: y + (ol?.dy || 0), "text-anchor": anchor }, g);
        // 縦組みは writing-mode で組む（句読点・括弧・長音は書体の縦書き用の字形になる）。詰め（palt）は横組みだけ
        // 句読点・括弧の空きを詰める（palt）。Illustrator はこの指定を読まないため、SVG では少し広く見える
        if (V) t.setAttribute("style", "writing-mode: vertical-rl");
        else if (o.palt !== false) t.setAttribute("style", "font-feature-settings: 'palt' 1");
        if (o.letterSpacing) t.setAttribute("letter-spacing", num(o.letterSpacing * size));
        const tcys = [];
        let at = 0;
        for (const s of row.spans) {
          const f = ctx.font(s.font), fs = s.size * ctx.pt * k;
          const ts = mk("tspan", { "font-family": f.family, "font-weight": f.weight, "font-size": fs, fill: ol ? ctx.color(ol.color) : textFill(g, name, s.color, o, ctx) }, t);
          // runs の字間（その区間の文字の大きさに対する em）と、前との空き（dx。縦組みでは dy。同じく em）
          if (s.letterSpacing !== undefined) ts.setAttribute("letter-spacing", num(s.letterSpacing * fs));
          if (s.dx) ts.setAttribute(V ? "dy" : "dx", num(s.dx * fs));
          if (ol && ol.width) { ts.setAttribute("stroke", ctx.color(ol.color)); ts.setAttribute("stroke-width", num(ol.width * 2)); ts.setAttribute("stroke-linejoin", "round"); }
          if (V || o.palt === false || hasPalt(f, g.ownerSVGElement)) ts.textContent = s.text;
          else tsume(ts, s.text, f, g.ownerSVGElement);
          if (s.tcy) tcys.push({ ts, at, len: s.text.length, fs, f });
          at += s.text.length;
        }
        // 縦中横：列の中の数字は透明にして1字分の長さに縮め（文言は残す）、その場所に横組みの数字を重ねて描く
        // 先に全部の数字を縮めてから位置を測る（中央・下揃えでは、後ろの数字を縮めると前の数字の位置も動くため）
        for (const c of tcys) {
          c.L = c.ts.getComputedTextLength() || c.fs;
          c.ts.setAttribute("font-size", num((c.fs * c.fs) / c.L));
          c.ts.setAttribute("fill-opacity", "0"); c.ts.setAttribute("stroke-opacity", "0"); c.ts.setAttribute("data-tcy", "1");
        }
        let last = t;   // 重ねる数字は、文字の並びの順に置く（SVG の中で読む順と合わせる）
        for (const c of tcys) {
          const L = c.L;
          const r0 = t.getExtentOfChar(c.at), r1 = t.getExtentOfChar(c.at + c.len - 1);
          const midY = (Math.min(r0.y, r1.y) + Math.max(r0.y + r0.height, r1.y + r1.height)) / 2;
          const up = mk("text", { x: x0 + (ol?.dx || 0), y: num(midY), "text-anchor": "middle", "dominant-baseline": "central", "data-tcy-draw": "1" });
          last.after(up); last = up;
          const us = mk("tspan", { "font-family": c.f.family, "font-weight": c.f.weight, "font-size": num(c.fs * Math.min(1, (0.92 * c.fs) / L)), fill: c.ts.getAttribute("fill") }, up);
          for (const a of ["stroke", "stroke-width", "stroke-linejoin"]) if (c.ts.hasAttribute(a)) us.setAttribute(a, c.ts.getAttribute(a));
          us.textContent = c.ts.textContent;
        }
      }
      if (o.arc && !V) arcRow(g, name, o.arc);
    });
  }

  // 文字の塗り：fill が { gradient: [色, …], angle } ならグラデーション（文字の範囲に合わせる）。写真（{ image }）は imageFill が後で重ねる
  function textFill(g, name, color, o, ctx) {
    const f = o.fill;
    if (f?.image) return ctx.color(color);   // 形を決めるために塗っておき、imageFill で写真に置き換える
    if (!Array.isArray(f?.gradient) || f.gradient.length < 2) return ctx.color(color);
    const id = `${name}_塗り`.replace(/[^\w-]/g, "_") + `_${++ctx.gid}`, a = ((f.angle ?? 90) * Math.PI) / 180;
    const gr = mk("linearGradient", { id, x1: num(0.5 - Math.cos(a) / 2), y1: num(0.5 - Math.sin(a) / 2), x2: num(0.5 + Math.cos(a) / 2), y2: num(0.5 + Math.sin(a) / 2) }, g.querySelector(":scope > defs") || mk("defs", {}, g));
    f.gradient.forEach((c, i) => mk("stop", { offset: num(i / (f.gradient.length - 1)), "stop-color": ctx.color(c) }, gr));
    return `url(#${id})`;
  }
  // 文字の形（切り抜き用）：ブラウザが並べた1文字ずつの位置・回転に、書体から取り出した輪郭（ctx.glyphs）を置く
  // Chrome は文字そのものの切り抜きを PDF に書くと Mac のプレビューで一部が四角のまま出るため、輪郭のパスにする。輪郭がない文字があれば null
  function glyphShapes(t, ctx, fill) {
    const spans = [...t.querySelectorAll("tspan")], chars = [];
    for (const ts of spans) for (const ch of ts.textContent) chars.push({ ch, ts });
    if (!chars.length || chars.length !== t.getNumberOfChars()) return null;
    const out = [];
    for (let i = 0; i < chars.length; i++) {
      const { ch, ts } = chars[i];
      if (/\s/.test(ch)) continue;
      const d = ctx.glyphs?.[`${ts.getAttribute("font-family")}/${ts.getAttribute("font-weight")}/${ch}`];
      if (!d) return null;
      const p = t.getStartPositionOfChar(i), r = t.getRotationOfChar(i), k = +ts.getAttribute("font-size") / 1000;
      out.push(mk("path", { d, fill, transform: `translate(${num(p.x)} ${num(p.y)})${r ? ` rotate(${num(r)})` : ""} scale(${k})` }));
    }
    return out;
  }
  // 切り抜きの中身：輪郭が全部そろえばパス、そろわなければ文字の写し（画面と PNG は同じに出るが、PDF を Mac のプレビューで開くと崩れることがある）
  function shapeOf(t, ctx, fill, id) {
    const g = glyphShapes(t, ctx, fill);
    if (g) return g;
    ctx.glyphWarned ??= new Set();   // 1つの要素で何度呼ばれても注意は1回
    if (!ctx.glyphWarned.has(id)) { ctx.glyphWarned.add(id); ctx.warn(id, "文字の輪郭を書体から取り出せませんでした（npm install がまだか、書体にない文字か太さ）。PDF を Mac のプレビューで開くと、文字の形の切り抜きが崩れることがあります"); }
    const c = t.cloneNode(true); c.removeAttribute("id");
    for (const ts of [c, ...c.querySelectorAll("tspan")]) { ts.setAttribute("fill", fill); ts.removeAttribute("stroke"); ts.removeAttribute("fill-opacity"); }
    return [c];
  }

  // 文字の中に写真：本体の文字の形で写真を切り抜いて重ねる。本体の文字は透明にして残す（検索・検査・承認の照合のため）
  function imageFill(g, o, ctx) {
    const a = ctx.assets[o.fill.image];
    if (!a?.dataUri) { ctx.error(o.owner || o.id, `文字の中に入れる写真「${o.fill.image}」がありません（images の名前。PNG・JPG・WebP）`); return; }
    const mains = [...g.querySelectorAll(":scope > text")].filter((t) => !/_(影|縁\d*|立体_\d+)$/.test(t.id));
    const b = ink(g), id = `${o.id}_写真の塗り`.replace(/[^\w-]/g, "_") + `_${++ctx.gid}`;
    const cp = mk("clipPath", { id, clipPathUnits: "userSpaceOnUse" }, g.querySelector(":scope > defs") || mk("defs", {}, g));
    for (const t of mains) { for (const sh of shapeOf(t, ctx, "#000000", o.owner || o.id)) cp.appendChild(sh); t.setAttribute("fill-opacity", "0"); for (const ts of t.querySelectorAll("tspan")) ts.setAttribute("fill-opacity", "0"); }
    const s = Math.max(b.width / a.w, b.height / a.h), w = a.w * s, h = a.h * s, fo = o.fill.focus ?? [0.5, 0.5];
    const holder = mk("g", { "clip-path": `url(#${id})`, "data-part": "写真の塗り" }, g);
    const u = mk("use", { transform: `translate(${num(b.x + (b.width - w) * fo[0])} ${num(b.y + (b.height - h) * fo[1])}) scale(${w / a.w} ${h / a.h})` }, holder);
    u.setAttributeNS(XLINK, "xlink:href", `#${ctx.imageRef(o.fill.image, a)}`);
    if (!outlinesOf(o).length) ctx.warn(o.owner || o.id, "文字の中に写真を入れると、写真の明るい所・暗い所で読みにくくなります。outline（縁取り）を付けてください");
  }
  // 弧に沿わせる：行の文字を、弦の長さに対して bend の割合だけ反らせた円弧に並べる（＋で中央が上がる ⌒、－で ⌣）。1文字ずつ dy と rotate を付ける
  function arcRow(g, name, bend) {
    const texts = [...g.querySelectorAll(":scope > text")].filter((t) => t.id === name || t.id.startsWith(`${name}_`) && !/^\d/.test(t.id.slice(name.length + 1)));
    const main = texts.find((t) => t.id === name), n = main?.getNumberOfChars?.() || 0;
    if (n < 2 || !bend) return;
    const xs = Array.from({ length: n }, (_, i) => (main.getStartPositionOfChar(i).x + main.getEndPositionOfChar(i).x) / 2);
    const L = (main.getEndPositionOfChar(n - 1).x - main.getStartPositionOfChar(0).x) / 2, cx = (main.getEndPositionOfChar(n - 1).x + main.getStartPositionOfChar(0).x) / 2;
    const sag = Math.abs(bend) * L * 2, R = (L * L + sag * sag) / (2 * sag), sg = Math.sign(bend);
    const ys = xs.map((x) => { const d = Math.min(R, Math.abs(x - cx)); return sg * (R - Math.sqrt(R * R - d * d)); });
    const rot = xs.map((x) => sg * (Math.asin(Math.max(-1, Math.min(1, (x - cx) / R))) * 180) / Math.PI);
    // rotate は文字の原点（左下）で回るので、文字の中心で回したのと同じ位置になるよう、回したときの中心のずれを打ち消す
    const size = +(main.querySelector("tspan")?.getAttribute("font-size") || 0);
    const off = xs.map((x, i) => {
      const a = (rot[i] * Math.PI) / 180, w = main.getEndPositionOfChar(i).x - main.getStartPositionOfChar(i).x, c = [w / 2, -size * 0.36];
      return [c[0] - (c[0] * Math.cos(a) - c[1] * Math.sin(a)), ys[i] + c[1] - (c[0] * Math.sin(a) + c[1] * Math.cos(a))];
    });
    // dx・dy は前の文字からのずれ（たまっていく）ので、差にして渡す
    const dx = off.map((o, i) => num(i ? o[0] - off[i - 1][0] : o[0])), dy = off.map((o, i) => num(i ? o[1] - off[i - 1][1] : o[1]));
    for (const t of texts) { t.setAttribute("dx", dx.join(" ")); t.setAttribute("dy", dy.join(" ")); t.setAttribute("rotate", rot.map(num).join(" ")); }
  }

  // 約物（句読点・括弧）の空きを詰める。書体が palt を持っていればそれを使い、持っていなければ文字間隔で詰める
  const paltCache = {};
  function hasPalt(f, svg) {
    const key = `${f.family}/${f.weight}`;
    if (key in paltCache) return paltCache[key];
    const t = mk("text", { "font-family": f.family, "font-weight": f.weight, "font-size": 10 }, svg);
    t.textContent = "水、ピ！（あ）";
    const w1 = t.getComputedTextLength();
    t.setAttribute("style", "font-feature-settings: 'palt' 1");
    const w2 = t.getComputedTextLength();
    t.remove();
    return (paltCache[key] = w2 < w1 - 0.01);
  }
  const CLOSE = "、。，．」』）】〕！？", OPEN = "「『（【〔", MID = "・：；";
  // 文字の送り幅（em）。もともと幅の狭い約物を持つ書体（Dela Gothic One など）は詰めない
  const advCache = {};
  function adv(f, c, svg) {
    const key = `${f.family}/${f.weight}/${c}`;
    if (key in advCache) return advCache[key];
    const t = mk("text", { "font-family": f.family, "font-weight": f.weight, "font-size": 10 }, svg);
    t.textContent = c;
    const w = t.getComputedTextLength() / 10;
    t.remove();
    return (advCache[key] = w);
  }
  function tsume(ts, text, f, svg) {
    // 文字ごとに「後ろを何em詰めるか」を決め、同じ量が続く所を1つの tspan にまとめる
    const full = (c) => c && adv(f, c, svg) > 0.85;
    const amt = [...text].map((c, i, a) => {
      let v = !full(c) ? 0 : CLOSE.includes(c) ? ("！？".includes(c) ? 0.3 : 0.5) : MID.includes(c) ? 0.25 : 0;
      if (OPEN.includes(a[i + 1]) && full(a[i + 1])) v += 0.5;
      if (MID.includes(a[i + 1]) && full(a[i + 1])) v += 0.25;
      return v;
    });
    let buf = "", cur = 0;
    const flush = () => {
      if (!buf) return;
      // data-tsume：SVG ファイルに書き出すときはこの詰めを外す（tools/lib.mjs の portableSvg）
      if (cur) mk("tspan", { "letter-spacing": `${-cur}em`, "data-tsume": "1" }, ts).textContent = buf;
      else ts.appendChild(document.createTextNode(buf));
      buf = "";
    };
    [...text].forEach((c, i) => { if (amt[i] !== cur) { flush(); cur = amt[i]; } buf += c; });
    flush();
  }

  const lines = (s) => String(s).split("\n");
  // 2行に分ける位置を、言葉の切れ目から選ぶ（句読点・「・」の後を優先し、左右の長さをそろえる）
  function splitTwo(s) {
    const seg = new Intl.Segmenter("ja", { granularity: "word" }), cuts = [];
    let i = 0;
    for (const w of seg.segment(s)) { i = w.index + w.segment.length; if (i > 0 && i < s.length) cuts.push(i); }
    if (!cuts.length) return null;
    const score = (c) => Math.abs(s.length - 2 * c) + (/[、。・！？!? 　]/.test(s[c - 1]) ? 0 : 3);
    const c = cuts.reduce((a, b) => (score(b) < score(a) ? b : a));
    return s.slice(0, c).trim() + "\n" + s.slice(c).trim();
  }
  // 空の文字・空の一覧・空の項目を含む一覧は「商品情報が入っていない」とみなす
  const blank = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && (!v.length || v.some(blank)));

  // 受け取った SVG（イラスト・custom）から、動きを付ける命令（on〜）と外のファイルへのつながりを取り除く
  // 外から受け取ったロゴなどに命令が入っていても、確認画面や書き出しで動かないようにする（取り除いたらエラーにする）
  function sanitize(root, id, ctx) {
    for (const n of [...root.querySelectorAll("*")]) {
      if (!ALLOWED.has(n.tagName)) { ctx.error(id, `使えない書き方 <${n.tagName}> があります（取り除きました）`); n.remove(); continue; }
      for (const a of [...n.attributes]) {
        const name = a.name.toLowerCase(), v = a.value.trim();
        const bad = name.startsWith("on") ? `動きを付ける命令（${a.name}）`
          : /(^|:)href$/.test(name) && !/^(#|data:image\/(png|jpeg|webp);)/i.test(v) ? `外のファイルへのつながり（${a.name}）`
          : /javascript:|url\(\s*['"]?(?!#)/i.test(v) ? `外のファイルへのつながり（${a.name}）` : null;
        if (bad) { ctx.error(id, `${bad}があります（取り除きました）。素材の出どころを確かめてください`); n.removeAttribute(a.name); }
      }
    }
  }
  // 取り込んだ SVG（イラスト・custom）の中の名前（id）に、取り込むたびに違う頭文字を付け、中の参照（url(#…)・href="#…"）も付け直す
  // 同じ名前のグラデーションなどを持つ素材を2つ置いても、互いの色や形を取り合わない
  function scopeIds(root, pre) {
    const map = new Map();
    for (const n of root.querySelectorAll("[id]")) { map.set(n.id, pre + n.id); n.id = pre + n.id; }
    if (!map.size) return;
    for (const n of root.querySelectorAll("*")) for (const a of [...n.attributes]) {
      let v = a.value.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, (m, q, id) => (map.has(id) ? `url(#${map.get(id)})` : m));
      if (/(^|:)href$/i.test(a.name) && v.startsWith("#") && map.has(v.slice(1))) v = "#" + map.get(v.slice(1));
      if (v !== a.value) a.value = v;
    }
  }
  // 色として使ってよい値（#RRGGBB などの色・色の名前・none・同じ SVG の中のグラデーション）。url(file:…) などの外部参照は通さない
  // 判定はブラウザに任せる（#12345・notacolor などの誤りも止める）。: や / を含む値は外部参照になりうるので通さない
  const safeColor = (v) => { v = String(v).trim(); return v === "none" || /^url\(#[\w-]+\)$/.test(v) || (/^[#a-z0-9(),.%\s-]+$/i.test(v) && CSS.supports("color", v)); };
  // 番号から決まる乱数（毎回同じ並び・同じ形になる）
  const seeded = (seed = 1) => (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233 + seed * 37.719) * 43758.5453; return x - Math.floor(x); };
  // 点の列を通る、なめらかな閉じた線（Catmull-Rom をベジェ曲線に直す）
  function smooth(pts) {
    const n = pts.length, P = (i) => pts[(i + n) % n];
    let d = `M${num(pts[0][0])},${num(pts[0][1])}`;
    for (let i = 0; i < n; i++) {
      const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      d += ` C${num(p1[0] + (p2[0] - p0[0]) / 6)},${num(p1[1] + (p2[1] - p0[1]) / 6)} ${num(p2[0] - (p3[0] - p1[0]) / 6)},${num(p2[1] - (p3[1] - p1[1]) / 6)} ${num(p2[0])},${num(p2[1])}`;
    }
    return d + " Z";
  }
  // 傾けた枠の、外側の四角（はみ出し・重なりの検査用）
  function rotBox(b, rot) {
    if (!rot) return b;
    const a = (rot.a * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const ps = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => [rot.cx + (x - rot.cx) * c - (y - rot.cy) * s, rot.cy + (x - rot.cx) * s + (y - rot.cy) * c]);
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }
  const rotOf = (g) => { const r = g.dataset?.rot?.split(" ").map(Number); return r ? { a: r[0], cx: r[1], cy: r[2] } : null; };
  // 写真は、切り取り・枠・フチ・影で実際の形と SVG の範囲が違うので、部品が data-box に見えている範囲を残す
  const boxOf = (g) => { const b = g.dataset?.box?.split(" ").map(Number); return b ? { x: b[0], y: b[1], width: b[2], height: b[3] } : g.getBBox(); };
  const elBox = (g) => rotBox(boxOf(g), rotOf(g));
  const textRows = (text, e) => lines(Array.isArray(text) ? text.join(e.joiner ?? "　") : text).map((l) => ({ spans: tcySpans(runSpans(l, e), e) }));
  // 縦中横（tcy）：縦組みで、半角の数字の並び（初期は 1〜3 桁。tcy に数を書くとその桁まで。4 桁まで）を横に並べて1字分に収める
  function tcySpans(spans, e) {
    if (!e.vertical || !e.tcy) return spans;
    const max = typeof e.tcy === "number" ? Math.max(1, Math.min(4, e.tcy)) : 3, re = new RegExp(`(?<![0-9,.])([0-9]{1,${max}})(?![0-9,.])`);   // 桁区切り・小数点のある数（2,980・1.5）は寝かせたまま
    return spans.flatMap((s) => s.text.split(re).filter((p) => p !== "").map((p, i, a) => ({ ...s, text: p, tcy: re.test(p) && /^[0-9]+$/.test(p) || undefined })));
  }
  // runs：文言の一部（match に書いた文字の並び）だけ、大きさ・書体・色・字間を変える。文言そのものは bind のまま（承認の照合は変わらない）
  // 例：[{ "match": "Air", "size": 22, "font": "latin", "letterSpacing": 0.35 }]。同じ行の文字は下端（ベースライン）が揃う
  function runSpans(l, e) {
    let spans = [{ text: l, size: e.size, font: e.font, color: e.color }];
    for (const r of e.runs || []) {
      if (typeof r?.match !== "string" || !r.match) continue;
      spans = spans.flatMap((s) => {
        if (s.run) return [s];
        const parts = s.text.split(r.match);
        if (parts.length === 1) return [s];
        const run = { size: r.size ?? s.size, font: r.font ?? s.font, color: r.color ?? s.color, letterSpacing: r.letterSpacing, dx: r.dx, run: true };
        return parts.flatMap((p, i) => [...(p ? [{ ...s, text: p }] : []), ...(i < parts.length - 1 ? [{ ...run, text: r.match }] : [])]);
      });
    }
    // 区間のすぐ隣の空白は、区間の大きさ・書体で組む（「雅 Air」の空白を大きな「雅」の大きさで組むと、空きが広がりすぎる）
    if (!spans.some((s) => s.run)) return spans;   // runs が当たらない行（空の行も）はそのまま
    const out = [];
    spans.forEach((s, i) => {
      if (s.run) return out.push(s);
      const prevRun = spans[i - 1]?.run ? spans[i - 1] : null, nextRun = spans[i + 1]?.run ? spans[i + 1] : null;
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s.text), lead = prevRun ? m[1] : "", trail = nextRun ? m[3] : "", body = s.text.slice(lead.length, s.text.length - trail.length);
      const gap = (r, t) => ({ text: t, size: r.size, font: r.font, color: r.color, gap: true });
      if (lead) out.push(gap(prevRun, lead));
      if (body) out.push({ ...s, text: body });
      if (trail) out.push(gap(nextRun, trail));
    });
    return out;
  }

  // ─── 写真の見せ方（image の fit・focus・frame・outline・shadow） ───
  // frame の形は、枠を 0〜1 とした path（枠の大きさに合わせて伸び縮みする）。blob は種から決まる有機的な形
  const FRAMES = {
    rect: "M0,0 H1 V1 H0 Z",
    circle: "M0.5,0 A0.5,0.5 0 1 1 0.5,1 A0.5,0.5 0 1 1 0.5,0 Z",
    rounded: null,   // 角の丸みは枠の短い辺から決める（下の framePath）
    arch: "M0,1 V0.5 A0.5,0.5 0 0 1 1,0.5 V1 Z",
  };
  const hashStr = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  function blobPath(seed) {
    let x = seed >>> 0; const r = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
    const n = 8, pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI + (r() - 0.5) * 0.35, k = 0.78 + r() * 0.22; pts.push([0.5 + 0.5 * k * Math.cos(a), 0.5 + 0.5 * k * Math.sin(a)]); }
    return smooth(pts);
  }
  // 戻り値 { d（0〜1 の path）, unit（true：0〜1 を枠に伸ばす） }。名前が違えば null
  function framePath(f, e, b) {
    const name = typeof f === "string" ? f : f?.shape ?? (f?.d ? "path" : null);
    if (name === "path") return typeof f.d === "string" ? { d: f.d } : null;
    if (name === "blob") return { d: blobPath(Number.isInteger(f?.seed) ? f.seed : hashStr(e.id)) };
    if (name === "rounded") {   // 角の丸みは枠の短い辺の 12%（radius で指定できる。長さは紙面の単位）
      const rr = Math.min(f?.radius ?? Math.min(b.w, b.h) * 0.12, Math.min(b.w, b.h) / 2), rx = rr / b.w, ry = rr / b.h;
      return { d: `M${num(rx)},0 H${num(1 - rx)} A${num(rx)},${num(ry)} 0 0 1 1,${num(ry)} V${num(1 - ry)} A${num(rx)},${num(ry)} 0 0 1 ${num(1 - rx)},1 H${num(rx)} A${num(rx)},${num(ry)} 0 0 1 0,${num(1 - ry)} V${num(ry)} A${num(rx)},${num(ry)} 0 0 1 ${num(rx)},0 Z` };
    }
    return FRAMES[name] ? { d: FRAMES[name] } : null;
  }
  const unitTf = (b) => `translate(${num(b.x)} ${num(b.y)}) scale(${b.w} ${b.h})`;
  // 写真の背景が透明か（縁の画素を調べる）と、見えている中身の範囲（不透明な画素の範囲。0〜1）。結果は素材ごとに覚える
  function alphaInfo(a) {
    if (a._alpha) return a._alpha;
    const W = a.img.naturalWidth, H = a.img.naturalHeight, s = Math.min(1, 400 / Math.max(W, H)), w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(a.img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    let clear = 0, edge = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    const mask = new Uint8Array(w * h);   // 透明度（重なりの検査で、文字が見えている中身に乗っているかを調べる）
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const al = d[(j * w + i) * 4 + 3];
      mask[j * w + i] = al;
      if (i === 0 || j === 0 || i === w - 1 || j === h - 1) { edge++; if (al < 250) clear++; }
      if (al > 16) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    }
    a._alpha = { transparent: clear / edge > 0.2, content: x1 < 0 ? [0, 0, 1, 1] : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h], mask, mw: w, mh: h };
    return a._alpha;
  }
  // 画像（canvas）で作るフチ・影：見えている形（シルエット）を描き、ふくらませて塗る（フチ）・ぼかして塗る（影）。
  // できた PNG を写真の後ろに置く。PDF・Mac のプレビューでも、ただの画像として同じに見える
  function rasterLayers(a, place, clipD, box, o, ctx) {
    const margin = Math.max(o.outlineW || 0, 0) + (o.shadow ? o.shadow.blur * 3 + Math.max(Math.abs(o.shadow.dx), Math.abs(o.shadow.dy)) : 0) + ctx.k;
    const ext = { x: Math.min(place.x, box.x) - margin, y: Math.min(place.y, box.y) - margin };
    ext.w = Math.max(place.x + place.w, box.x + box.w) + margin - ext.x; ext.h = Math.max(place.y + place.h, box.y + box.h) + margin - ext.y;
    let ppu = ctx.px ? 2 : 300 / 25.4;   // 1単位あたりの画素（印刷は 300dpi、画面は 2倍）
    ppu = Math.min(ppu, 4096 / Math.max(ext.w, ext.h));
    const cw = Math.ceil(ext.w * ppu), ch = Math.ceil(ext.h * ppu);
    const canvas = () => { const c = document.createElement("canvas"); c.width = cw; c.height = ch; return [c, c.getContext("2d", { willReadFrequently: true })]; };
    const [sil, sx] = canvas();
    if (clipD) { sx.setTransform(ppu * box.w, 0, 0, ppu * box.h, (box.x - ext.x) * ppu, (box.y - ext.y) * ppu); sx.clip(new Path2D(clipD)); sx.setTransform(1, 0, 0, 1, 0, 0); }
    sx.drawImage(a.img, (place.x - ext.x) * ppu, (place.y - ext.y) * ppu, place.w * ppu, place.h * ppu);
    const out = {}, paint = (c, x, color) => { x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, cw, ch); x.globalCompositeOperation = "source-over"; return c; };
    let shape = sil;
    if (o.outlineW > 0) {
      const [oc, ox] = canvas(), r = o.outlineW * ppu;
      ox.drawImage(sil, 0, 0);
      for (const f of [0.34, 0.67, 1]) for (let i = 0; i < 32; i++) { const t = (i / 32) * 2 * Math.PI; ox.drawImage(sil, Math.cos(t) * r * f, Math.sin(t) * r * f); }
      out.outline = paint(oc, ox, o.outlineColor).toDataURL("image/png");
      shape = oc;
    }
    if (o.shadow) {
      const [dc, dx] = canvas();
      dx.filter = `blur(${o.shadow.blur * ppu}px)`;
      dx.drawImage(shape, o.shadow.dx * ppu, o.shadow.dy * ppu);
      dx.filter = "none";
      out.shadow = paint(dc, dx, o.shadow.rgba).toDataURL("image/png");
    }
    out.ext = ext;
    return out;
  }
  const rgba = (hex, op) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || "") || [0, "000000"]; return `rgba(${[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(",")},${op})`; };

  const C = {
    rect(g, e, ctx) {
      const b = e.box === "full" ? { x: 0, y: 0, w: ctx.W, h: ctx.H } : e.box;
      mk("rect", { x: b.x, y: b.y, width: b.w, height: b.h, rx: e.radius || undefined, fill: ctx.color(e.fill), stroke: e.stroke && ctx.color(e.stroke), "stroke-width": e.stroke && e.strokeWidth, "stroke-dasharray": e.stroke && e.dash }, g);
    },
    rays(g, e, ctx) {
      const n = e.count || 24, R = e.length || Math.hypot(ctx.W, ctx.H);
      for (let i = 0; i < n; i += 2) {
        const a1 = (i / n) * Math.PI * 2 + (e.offset || 0), a2 = ((i + 1) / n) * Math.PI * 2 + (e.offset || 0);   // offset：筋の向きをずらす（ラジアン）
        mk("polygon", { points: [[e.cx, e.cy], [e.cx + R * Math.cos(a1), e.cy + R * Math.sin(a1)], [e.cx + R * Math.cos(a2), e.cy + R * Math.sin(a2)]].map((p) => p.map(num).join(",")).join(" "), fill: ctx.color(e.fill) }, g);
      }
    },
    circle(g, e, ctx) {
      mk("circle", { cx: e.cx, cy: e.cy, r: e.r, fill: ctx.color(e.fill), stroke: e.stroke && ctx.color(e.stroke), "stroke-width": e.stroke && e.strokeWidth }, g);
    },
    stripes(g, e, ctx) {
      // 45度の斜めのしま。y から height の範囲に描く。紙の外にはみ出す分は表示されない
      const w = e.width || 8, gap = e.gap ?? w, y0 = e.y || 0, H = e.height ?? ctx.H - y0;
      if (e.base) mk("rect", { x: 0, y: y0, width: ctx.W, height: H, fill: ctx.color(e.base) }, g);
      for (let c = -H; c < ctx.W + H; c += w + gap)
        mk("polygon", { points: [[c, y0], [c + w, y0], [c + w - H, y0 + H], [c - H, y0 + H]].map((p) => p.map(num).join(",")).join(" "), fill: ctx.color(e.fill) }, g);
    },
    gradient(g, e, ctx) {
      // 上から下への色の変化（線形グラデーション）
      const b = e.box === "full" || !e.box ? { x: 0, y: 0, w: ctx.W, h: ctx.H } : e.box, id = `grad_${e.id}`;
      const lg = mk("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 }, mk("defs", {}, g));
      mk("stop", { offset: 0, "stop-color": ctx.color(e.from) }, lg);
      mk("stop", { offset: 1, "stop-color": ctx.color(e.to) }, lg);
      mk("rect", { x: b.x, y: b.y, width: b.w, height: b.h, fill: `url(#${id})` }, g);
    },
    scatter(g, e, ctx) {
      // 花びら・葉・紙吹雪・雪を散らす。位置は番号から決まるので、毎回同じ並びになる
      // edges：文字の多い中央を避け、紙のふちだけに散らす
      const rnd = seeded(e.seed || 1);
      const SH = {
        petal: "M0,1 C-0.9,0.2 -0.75,-0.9 -0.18,-0.9 L0,-0.62 L0.18,-0.9 C0.75,-0.9 0.9,0.2 0,1 Z",
        leaf: "M0,-1 C0.75,-0.45 0.7,0.5 0,1 C-0.7,0.5 -0.75,-0.45 0,-1 Z",
      };
      const colors = (e.colors || [e.fill]).map(ctx.color), [s0, s1] = e.size || [2, 4], H = e.height ?? ctx.H;
      let n = 0;
      for (let i = 0; n < (e.count || 40) && i < (e.count || 40) * 30; i++) {
        const x = rnd(i, 1) * ctx.W, y = rnd(i, 2) * H;
        const em = typeof e.edges === "number" ? e.edges : 24;
        if (e.edges && x > em && x < ctx.W - em && y > em * 1.25 && y < H - em * 0.6) continue;
        const sz = s0 + (s1 - s0) * rnd(i, 3), rot = Math.round(rnd(i, 4) * 360), fill = colors[Math.floor(rnd(i, 5) * colors.length)];
        const tf = `translate(${num(x)} ${num(y)}) rotate(${rot}) scale(${num(sz)})`;
        if (e.shape === "snow") mk("circle", { cx: x, cy: y, r: sz, fill }, g);
        else if (e.shape === "confetti") (rnd(i, 6) < 0.5 ? mk("rect", { x: -0.5, y: -0.22, width: 1, height: 0.44, transform: tf, fill }, g) : mk("circle", { cx: x, cy: y, r: sz * 0.32, fill }, g));
        else mk("path", { d: SH[e.shape] || SH.petal, transform: tf, fill }, g);
        n++;
      }
    },
    blobs(g, e, ctx) {
      // 液体のような色の塊（リキッド背景）。形と位置は seed から決まるので、毎回同じになる
      // place: "edges" は紙のふちに寄せる（中央の文字を避ける）。size は塊の半径の [最小, 最大]、stretch は横長さ、wobble はゆがみ
      const rnd = seeded(e.seed || 1), b = !e.box || e.box === "full" ? { x: 0, y: 0, w: ctx.W, h: ctx.H } : e.box;
      const colors = (e.colors || [e.fill]).map(ctx.color), [r0, r1] = e.size || [30 * ctx.k, 80 * ctx.k];
      const n = e.points || 7, wob = e.wobble ?? 0.35, st = e.stretch ?? 1.6;
      for (let i = 0; i < (e.count || 8); i++) {
        let cx = b.x + rnd(i, 1) * b.w, cy = b.y + rnd(i, 2) * b.h;
        const r = r0 + (r1 - r0) * rnd(i, 3), th = rnd(i, 4) * Math.PI * 2;
        if (e.place === "edges") { const side = Math.floor(rnd(i, 5) * 4); if (side === 0) cy = b.y; else if (side === 1) cy = b.y + b.h; else if (side === 2) cx = b.x; else cx = b.x + b.w; }
        const pts = [...Array(n)].map((_, j) => {
          const a = (j / n) * Math.PI * 2 + (rnd(i * 31 + j, 6) - 0.5) * 0.5, rr = r * (1 - wob + 2 * wob * rnd(i * 31 + j, 7));
          const x = Math.cos(a) * rr * st, y = Math.sin(a) * rr;
          return [cx + x * Math.cos(th) - y * Math.sin(th), cy + x * Math.sin(th) + y * Math.cos(th)];
        });
        mk("path", { d: smooth(pts), fill: colors[i % colors.length], opacity: e.opacity }, g);
      }
    },
    placeholder(g, e, ctx, key) {
      // 画像がまだないときの仮画像。書き出しは素材がそろうまで止まる
      const b = e.box, k = ctx.k;
      mk("rect", { x: b.x, y: b.y, width: b.w, height: b.h, fill: "#EEEEF0", stroke: "#9A9AA2", "stroke-width": 0.6 * k, "stroke-dasharray": `${2 * k} ${1.5 * k}` }, g);
      mk("path", { d: `M${num(b.x)},${num(b.y)} L${num(b.x + b.w)},${num(b.y + b.h)} M${num(b.x + b.w)},${num(b.y)} L${num(b.x)},${num(b.y + b.h)}`, stroke: "#C8C8CE", "stroke-width": 0.4 * k }, g);
      const label = `仮画像（${key}）`, w = [...label].reduce((a, c) => a + (c.charCodeAt(0) < 128 ? 0.6 : 1), 0);   // 半角は全角の約0.6文字分
      const t = mk("text", { x: b.x + b.w / 2, y: b.y + b.h / 2, "text-anchor": "middle", "dominant-baseline": "middle", "font-family": "Noto Sans JP", "font-weight": 700, "font-size": Math.min((b.w * 0.86) / w, b.h / 4, 8 * k), fill: "#6E6E78" }, g);
      t.textContent = label;
      ctx.warn(e.id, `仮画像を表示しています（images の ${key}）。書き出す前に画像を入れてください（背景を消した写真が要るときは、消したものを利用者に用意してもらう）`);
    },
    waves(g, e, ctx) {
      // 青海波：半分ずつ重なる同心円を、上の段から順に描く（下の段が上の段の下半分を隠して波の形になる）
      const r = e.r || 10, H = e.height ?? ctx.H, rings = e.rings || 4;
      for (let j = 0, y = 0; y <= H + r; j++, y += r / 2) for (let x = (j % 2) * r; x <= ctx.W + r; x += 2 * r)
        for (let k = 0; k < rings; k++) mk("circle", { cx: x, cy: y, r: r * (1 - k / rings), fill: ctx.color(e.base ?? "background"), stroke: ctx.color(e.fill), "stroke-width": e.strokeWidth || 0.5 }, g);
    },
    arrow(g, e, ctx) {
      const b = e.box, d = e.direction || "right";
      const pts = d === "down"
        ? [[b.x + b.w * 0.3, b.y], [b.x + b.w * 0.7, b.y], [b.x + b.w * 0.7, b.y + b.h * 0.45], [b.x + b.w, b.y + b.h * 0.45], [b.x + b.w / 2, b.y + b.h], [b.x, b.y + b.h * 0.45], [b.x + b.w * 0.3, b.y + b.h * 0.45]]
        : [[b.x, b.y + b.h * 0.3], [b.x + b.w * 0.55, b.y + b.h * 0.3], [b.x + b.w * 0.55, b.y], [b.x + b.w, b.y + b.h / 2], [b.x + b.w * 0.55, b.y + b.h], [b.x + b.w * 0.55, b.y + b.h * 0.7], [b.x, b.y + b.h * 0.7]];
      mk("polygon", { points: pts.map((p) => p.map(num).join(",")).join(" "), fill: ctx.color(e.fill), stroke: e.stroke && ctx.color(e.stroke), "stroke-width": e.stroke && e.strokeWidth, "stroke-linejoin": "round" }, g);
    },
    number(g, e, ctx) {
      // 大きな数字：{ pre, value, unit, post } を「前の言葉／数字＋単位／後の言葉」の3段に積む
      const v = ctx.need(e) || {}, sub = e.subSize ?? 0.22, sc = e.subColor ?? e.color, sf = e.subFont ?? e.font;
      if (blank(v.value)) return ctx.error(e.id, `大きな数字（${e.bind}.value）が空です`);
      const rows = [];
      if (v.pre) rows.push({ spans: [{ text: v.pre, size: e.size * sub, font: sf, color: sc }] });
      rows.push({ spans: [{ text: String(v.value), size: e.size, font: e.font, color: e.color }, ...(v.unit ? [{ text: v.unit, size: e.size * 0.38, font: e.font, color: e.color }] : [])] });
      if (v.post) rows.push({ spans: [{ text: v.post, size: e.size * sub, font: sf, color: sc }] });
      if (!(ctx.design.product?.notes || []).some((n) => n.includes(String(v.value)))) ctx.warn(e.id, `数字「${v.value}${v.unit || ""}」の根拠（何の試験・調べか）を注意書きに書くのがおすすめです`);
      stack(g, e.id, rows, e.box, { ...e, lineHeight: e.lineHeight ?? 1.0, on: e.on ?? ctx.behind(e) }, ctx);
    },
    dots(g, e, ctx) {
      // fade があると、中心から離れるほど点が小さくなる（網点）。ないと同じ大きさの水玉
      const sp = e.spacing || 6, f = e.fade, dmax = f ? Math.hypot(Math.max(f.cx, ctx.W - f.cx), Math.max(f.cy, ctx.H - f.cy)) : 1;
      for (let j = 0, y = sp / 2; y < ctx.H + sp; j++, y += sp * 0.866) for (let x = (j % 2) * sp / 2; x < ctx.W + sp; x += sp) {
        const r = f ? e.r * Math.max(0, 1 - Math.hypot(x - f.cx, y - f.cy) / dmax) ** (f.power ?? 1) : e.r;
        if (r > 0.15) mk("circle", { cx: x, cy: y, r, fill: ctx.color(e.fill) }, g);
      }
    },
    text(g, e, ctx) {
      const v = ctx.value(e, "text"), o = { ...e, on: e.on ?? ctx.behind(e) };
      const str = Array.isArray(v) ? v.join(e.joiner ?? "　") : String(v ?? "");
      if (e.vertical) {
        if (e.knockout || e.fill?.image || e.arc) ctx.error(e.id, "縦組み（vertical）では、くり抜き（knockout）・文字の中に写真（fill.image）・弧（arc）は使えません");
        if (!ctx.warnedVertical) { ctx.warnedVertical = true; ctx.warn(e.id, "縦組みの文字は、SVG ファイルを Illustrator など一部のソフトで開くと横組みになることがあります（確認画面・PDF・PNG は正しく縦組み）"); }
      } else if (e.tcy) ctx.warn(e.id, "tcy（縦中横）は縦組み（vertical: true）の文字にだけ効きます");
      if (e.runs !== undefined && !Array.isArray(e.runs)) ctx.error(e.id, "runs は [{ \"match\": \"Air\", \"size\": 22 }] のような一覧で書いてください");
      for (const r of Array.isArray(e.runs) ? e.runs : []) {
        if (typeof r?.match !== "string" || !r.match) ctx.error(e.id, "runs の各項目には match（大きさなどを変える文字の並び）を書いてください");
        else if (!str.includes(r.match)) ctx.warn(e.id, `runs の「${r.match}」が文言の中にありません（文言は変えずに、文言の中にある文字の並びを書いてください）`);
      }
      const k1 = stack(g, e.id, textRows(str, e), e.box, o, ctx);
      // wrap：1行で縮みすぎるときは、言葉の切れ目で2行に分けて、大きく入るほうを選ぶ
      const two = e.wrap && !str.includes("\n") && k1 < 0.95 && splitTwo(str);
      if (!two) return;
      ctx.texts.pop();
      const k2 = stack(g, e.id, textRows(two, e), e.box, o, ctx);
      if (k2 <= k1) { ctx.texts.pop(); stack(g, e.id, textRows(str, e), e.box, o, ctx); }
    },
    price(g, e, ctx) {
      const p = ctx.need(e) || {}, sub = e.subSize ?? 0.3, sc = e.subColor ?? e.color;
      // 価格は1円以上の整数。文字や負の数のまま組むと「NaN円」などが印刷されるので止める
      if (typeof p.amount !== "number" || !Number.isInteger(p.amount) || p.amount < 1) return ctx.error(e.id, `価格 ${JSON.stringify(p.amount)} は1以上の整数（円）で書いてください（例：1980）`);
      if (typeof p.taxIncluded !== "boolean") return ctx.error(e.id, "税込か税抜か（taxIncluded に true か false）を書いてください");
      const tax = { text: p.taxIncluded ? "（税込）" : "（税抜）", size: e.size * sub, font: e.subFont ?? e.font, color: sc };
      const rows = [];
      if (e.inline) rows.push({ spans: [...(p.unit ? [{ text: p.unit + "　", size: e.size * sub * 1.4, font: e.subFont ?? e.font, color: sc }] : []), { text: Number(p.amount).toLocaleString("ja-JP"), size: e.size, font: e.font, color: e.color }, { text: "円", size: e.size * 0.42, font: e.font, color: e.color }, tax] });
      else if (p.unit) rows.push({ spans: [{ text: p.unit, size: e.size * sub, font: e.subFont ?? e.font, color: sc }] });
      if (!e.inline) {
        rows.push({ spans: [{ text: Number(p.amount).toLocaleString("ja-JP"), size: e.size, font: e.font, color: e.color }, { text: "円", size: e.size * 0.42, font: e.font, color: e.color }] });
        rows.push({ spans: [tax] });
      }
      if (!p.taxIncluded) ctx.warn(e.id, "税抜の価格です。店頭の価格表示は税込の総額が基本です（取引先の基準を確認してください）");
      if (p.compareAt && !p.compareNote) ctx.warn(e.id, "通常価格との比較表示があります。比較の根拠（いつ・どこでの価格か）を書く欄 compareNote が空です");
      stack(g, e.id, rows, e.box, { ...e, lineHeight: e.lineHeight ?? 1.0, on: e.on ?? ctx.behind(e) }, ctx);
    },
    badge(g, e, ctx) {
      const b = e.box, cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = Math.min(b.w, b.h) / 2;
      const shape = mk("g", { id: `${e.id}_形` }, g);
      let inner = R * 0.7;
      if (e.shape === "burst") {
        const n = e.points || 18, ri = R * 0.86, pts = [];
        for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? ri : R; pts.push(`${num(cx + rr * Math.cos(a))},${num(cy + rr * Math.sin(a))}`); }
        mk("polygon", { points: pts.join(" "), fill: ctx.color(e.fill), stroke: e.stroke && ctx.color(e.stroke), "stroke-width": e.stroke && e.strokeWidth, "stroke-linejoin": "round" }, shape);
        inner = ri * 0.72;
      } else {
        mk("circle", { cx, cy, r: R, fill: ctx.color(e.fill), stroke: e.stroke && ctx.color(e.stroke), "stroke-width": e.stroke && e.strokeWidth }, shape);
      }
      if (e.ring) mk("circle", { cx, cy, r: inner / 0.72 * 0.9, fill: "none", stroke: ctx.color(e.ring), "stroke-width": 0.5 * ctx.k, "stroke-dasharray": `${num(1.6 * ctx.k)} ${num(1.2 * ctx.k)}` }, shape);
      const tg = mk("g", { id: `${e.id}_文字` }, g);
      stack(tg, `${e.id}_文字`, textRows(ctx.value(e, "text") ?? "", e), { x: cx - inner, y: cy - inner * 0.8, w: inner * 2, h: inner * 1.6 }, { ...e, on: e.fill, owner: e.id }, ctx);
    },
    ribbon(g, e, ctx) {
      const b = e.box, n = e.notch ?? b.h * 0.4;
      mk("polygon", { id: `${e.id}_帯`, points: [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w - n, b.y + b.h / 2], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h], [b.x + n, b.y + b.h / 2]].map((p) => p.map(num).join(",")).join(" "), fill: ctx.color(e.fill), stroke: e.stroke && ctx.color(e.stroke), "stroke-width": e.stroke && e.strokeWidth, "stroke-linejoin": "round" }, g);
      const tg = mk("g", { id: `${e.id}_文字` }, g);
      stack(tg, `${e.id}_文字`, textRows(ctx.value(e, "text") ?? "", e), { x: b.x + n + 1.5, y: b.y + b.h * 0.14, w: b.w - 2 * n - 3, h: b.h * 0.72 }, { ...e, on: e.fill, owner: e.id }, ctx);
    },
    list(g, e, ctx) {
      const items = ctx.value(e, "items");
      if (blank(items)) return;
      const b = e.box, rowH = b.h / items.length;
      const bw = e.size * ctx.pt * 1.3;
      const groups = items.map((it, i) => ({ g: mk("g", { id: `${e.id}_${i + 1}` }, g), rows: textRows(it, e), box: { x: b.x + bw, y: b.y + i * rowH, w: b.w - bw, h: rowH * 0.92 } }));
      // 全項目を同じ大きさにそろえる（いちばん縮んだ項目に合わせる）
      const k = Math.min(...groups.map((x) => stack(x.g, x.g.id, x.rows, x.box, { ...e, align: "left", on: e.on ?? ctx.behind(e), owner: e.id }, ctx)));
      ctx.texts.splice(ctx.texts.length - groups.length, groups.length);
      for (const x of groups) {
        stack(x.g, x.g.id, x.rows, x.box, { ...e, k, align: "left", on: e.on ?? ctx.behind(e), owner: e.id }, ctx);
        const tb = ink(x.g), r = e.size * ctx.pt * k * 0.5, cx = b.x + r, cy = tb.y + tb.height / 2;
        const mark = mk("g", { id: `${x.g.id}_印` }, g);
        mk("circle", { cx, cy, r, fill: ctx.color(e.bullet) }, mark);
        mk("path", { d: `M${num(cx - r * 0.45)},${num(cy)} L${num(cx - r * 0.1)},${num(cy + r * 0.38)} L${num(cx + r * 0.5)},${num(cy - r * 0.35)}`, fill: "none", stroke: ctx.color(e.bulletMark ?? "#FFFFFF"), "stroke-width": num(r * 0.28), "stroke-linecap": "round", "stroke-linejoin": "round" }, mark);
      }
    },
    // 写真。指定がなければ、縦横比を保って枠（box）に収める（今までどおり）
    // fit："contain"（収める・初期）／"cover"（枠いっぱいに入れて、はみ出しを切る）。focus：[横, 縦]（0〜1）。写真のどこを枠に合わせるか（初期は中央）
    // frame：枠に合わせた形で切り抜く（"rect"・"rounded"・"circle"・"arch"・"blob"・{ "shape", "radius", "seed" }・{ "d"：枠を 0〜1 とした path }）
    // outline：フチ（{ color, width }。true なら白）。shadow："drop"（落ち影）・"ground"（足元の影）・{ type, color, opacity, blur, offset: [x, y], spread }
    // フチと落ち影は、組み立てるときに画像（PNG）として作って写真の後ろに置く（SVG のフィルターは PDF で写真ごと粗くなるため使わない）。長さは紙面の単位（mm・px）
    // 写真の元の画像は、紙面の最初の <defs> に1回だけ入れ、使う所は <use> で参照する（同じ写真を何度使っても重くならない）
    image(g, e, ctx) {
      const a = ctx.assets[e.src];
      if (a?.placeholder) return C.placeholder(g, e, ctx, e.src);
      if (a?.svg) {
        if (e.fit || e.frame || e.outline || e.shadow) ctx.warn(e.id, "fit・frame・outline・shadow は写真（PNG・JPG・WebP）だけに効きます。SVG の絵では使われません");
        return C.illustration(g, e, ctx);   // SVG の素材は絵として組む
      }
      if (!a) return ctx.error(e.id, `素材「${e.src}」が見つかりません（images に登録されていないか、ファイルがありません）`);
      const b = e.box, fit = e.fit ?? "contain";
      if (!["contain", "cover"].includes(fit)) return ctx.error(e.id, `fit は "contain"（収める）か "cover"（枠いっぱい）です（${JSON.stringify(e.fit)}）`);
      const focus = e.focus ?? [0.5, 0.5];
      if (!Array.isArray(focus) || focus.length !== 2 || focus.some((v) => !(v >= 0 && v <= 1))) return ctx.error(e.id, "focus は [横, 縦] の 0〜1 の数です（例：[0.5, 0.3]）");
      const s = (fit === "cover" ? Math.max : Math.min)(b.w / a.w, b.h / a.h), w = a.w * s, h = a.h * s;
      const place = { x: b.x + (b.w - w) * focus[0], y: b.y + (b.h - h) * focus[1], w, h };
      let fr = null;
      if (e.frame) { fr = framePath(e.frame, e, b); if (!fr) return ctx.error(e.id, `frame の形「${JSON.stringify(e.frame)}」はありません（rect・rounded・circle・arch・blob・{ "d": … }）`); }
      else if (fit === "cover") fr = { d: FRAMES.rect };
      const clipD = fr?.d;
      // 見えている範囲（検査・名札に使う）：切り抜くなら枠、収めるだけなら写真の四角
      const vis = clipD ? { x: b.x, y: b.y, w: b.w, h: b.h } : place;
      // 背景が透明な写真は、文字との重なりを見えている中身（不透明な画素）で調べる（透明な余白に文字が乗っても注意しない）
      if (!clipD && a.img) { const inf = alphaInfo(a); if (inf.transparent) (ctx.hits ??= new Map()).set(e.id, { place, inf }); }
      const ol = e.outline ? (e.outline === true ? {} : e.outline) : null;
      const sh = typeof e.shadow === "string" ? { type: e.shadow } : e.shadow || null;
      if (sh && !["drop", "ground"].includes(sh.type)) return ctx.error(e.id, `shadow の type は "drop"（落ち影）か "ground"（足元の影）です（${JSON.stringify(sh.type)}）`);
      const info = (ol || sh) && a.img ? alphaInfo(a) : null;
      if (ol && !clipD && info && !info.transparent) ctx.warn(e.id, "写真の背景が透明ではないので、フチは写真の四角の外側に付きます。商品の形に沿わせるなら、背景を消した PNG を利用者に用意してもらってください");
      const k = ctx.k, olW = ol ? ol.width ?? 1.8 * k : 0, olC = ol ? ctx.color(ol.color ?? "#FFFFFF") : null;
      const drop = sh?.type === "drop" ? { blur: sh.blur ?? 1.4 * k, dx: sh.offset?.[0] ?? 0.8 * k, dy: sh.offset?.[1] ?? 1.6 * k, color: ctx.color(sh.color ?? "#000000"), opacity: sh.opacity ?? 0.35 } : null;
      drop && (drop.rgba = rgba(drop.color, drop.opacity));

      // 足元の影（楕円のぼかし。図形とグラデーションなので、どの出力でも同じ）。見えている中身の下端に置く
      if (sh?.type === "ground") {
        const c = info && !clipD ? info.content : [0, 0, 1, 1], src = clipD ? vis : place;
        const cx = src.x + src.w * (c[0] + c[2]) / 2, cw = src.w * (c[2] - c[0]), by = src.y + src.h * c[3];
        const rx = cw * (sh.spread ?? 0.55), ry = Math.max(cw * 0.09, 0.8 * k), id = `${e.id}_接地影`.replace(/[^\w-]/g, "_") + `_${++ctx.gid}`;
        const gr = mk("radialGradient", { id }, mk("defs", {}, g));
        mk("stop", { offset: 0, "stop-color": ctx.color(sh.color ?? "#000000"), "stop-opacity": sh.opacity ?? 0.5 }, gr);
        mk("stop", { offset: 1, "stop-color": ctx.color(sh.color ?? "#000000"), "stop-opacity": 0 }, gr);
        mk("ellipse", { cx, cy: by - ry * 0.25, rx, ry, fill: `url(#${id})`, "data-ground": "1" }, g);   // rotate しても影は水平のまま（下の rotate で戻す）
      }
      let holder = g;
      if (a.img && (ol || drop)) {
        const r = rasterLayers(a, place, clipD, b, { outlineW: olW, outlineColor: olC, shadow: drop }, ctx);
        for (const key of ["shadow", "outline"]) if (r[key]) {
          const im = mk("image", { x: r.ext.x, y: r.ext.y, width: r.ext.w, height: r.ext.h, preserveAspectRatio: "none", "data-part": key === "shadow" ? "影" : "フチ" }, g);
          im.setAttributeNS(XLINK, "xlink:href", r[key]);
        }
      }
      if (clipD) {
        const id = `${e.id}_枠`.replace(/[^\w-]/g, "_") + `_${++ctx.gid}`, cp = mk("clipPath", { id, clipPathUnits: "userSpaceOnUse" }, mk("defs", {}, g));
        mk("path", { d: clipD, transform: unitTf(b) }, cp);
        holder = mk("g", { "clip-path": `url(#${id})` }, holder);
      }
      // 元の画像は1回だけ（ctx.imageRef）。ここでは大きさと位置を変えて参照する
      const u = mk("use", { transform: `translate(${num(place.x)} ${num(place.y)}) scale(${w / a.w} ${h / a.h})` }, holder);
      u.setAttributeNS(XLINK, "xlink:href", `#${ctx.imageRef(e.src, a)}`);
      g.dataset.box = [vis.x, vis.y, vis.w, vis.h].map(num).join(" ");
      if (ctx.px) { if (a.w < w * 0.9) ctx.warn(e.id, `画像が粗めです（表示する大きさ ${Math.round(w)}px に対して、画像は ${a.w}px）`); }
      else { const dpi = a.w / (w / 25.4); if (dpi < 149.5) ctx.warn(e.id, `画像が粗めです（印刷で約${Math.round(dpi)}dpi。150dpi 以上がおすすめ）`); }
    },
    illustration(g, e, ctx) {
      const a = ctx.assets[e.src];
      if (a?.placeholder) return C.placeholder(g, e, ctx, e.src);
      if (a?.dataUri) return C.image(g, e, ctx);   // 写真（PNG・JPG・WebP）を渡されたら、縦横比を保って写真として置く
      if (!a?.svg) return ctx.error(e.id, `イラスト「${e.src}」が見つかりません`);
      const doc = new DOMParser().parseFromString(a.svg, "image/svg+xml").documentElement;
      sanitize(doc, e.id, ctx);
      // 絵の中の文字は承認の照合（approved.json）に入らないので、custom と同じくエラーにする
      if (doc.querySelector("text")) ctx.error(e.id, `絵「${e.src}」の SVG の中に文字（<text>）があります。絵の中の文字は承認の照合に入りません。文字は text 部品（商品情報なら bind）で出し、ロゴなら文字を輪郭（path）にした SVG を使ってください`);
      const vb =(doc.getAttribute("viewBox") || "0 0 100 100").split(/[\s,]+/).map(Number);
      const b = e.box, s = Math.min(b.w / vb[2], b.h / vb[3]);
      const wrap = mk("g", { transform: `translate(${num(b.x + (b.w - vb[2] * s) / 2 - vb[0] * s)} ${num(b.y + (b.h - vb[3] * s) / 2 - vb[1] * s)}) scale(${num(s * 10000) / 10000})` }, g);
      // 色の決め方（強い順）：この要素の colors → 作品の colors に同じ名前の色 → イラストの色合わせ（illustrationTone）→ イラストの初期値
      // イラストは data-roles に色ごとの { default, slot, shade, fixed } を持つ。fixed（実物の商品の色など）は色合わせで変えない
      const meta = JSON.parse(doc.getAttribute("data-roles") || "{}");
      for (const [k, v] of Object.entries(JSON.parse(doc.getAttribute("data-defaults") || "{}"))) meta[k] ??= { default: v };
      const tone = e.tone === "original" ? { mode: "original" } : e.tone ?? ctx.design.illustrationTone ?? { mode: "original" };
      const bg = ctx.color(e.on ?? "background");
      const pick = (role) => {
        if (e.colors?.[role]) return ctx.color(e.colors[role]);
        if (ctx.design.colors?.[role]) return ctx.color(ctx.design.colors[role]);
        const m = meta[role];
        if (!m) return null;
        if (m.fixed || tone.mode === "original") return m.default;
        let c = m.default;
        if (m.slot && tone[m.slot]) c = shade(ctx.color(tone[m.slot]), m.shade || 0);
        else if (tone.mode === "soften") c = soften(m.default, tone, bg);
        // 色合わせで色を変えたときだけ、絵が置かれた場所の色（on。なければ背景）と比べる
        // 模様など主役の色を暗くした色（shade）は主役の上に乗るので比べない
        if (c !== m.default && !m.shade && !["light", "shadow"].includes(m.slot) && (contrast(c, ctx.color(e.on ?? "background")) ?? 9) < 1.25) ctx.warn(e.id, `イラストの色「${role}」が背景とほぼ同じ色になり、見えにくくなっています`);
        return c;
      };
      const roles = {};
      for (const role of new Set([...Object.keys(meta), ...[...doc.querySelectorAll("[data-fill],[data-stroke]")].flatMap((n) => [n.getAttribute("data-fill"), n.getAttribute("data-stroke")]).filter(Boolean)])) {
        const c = pick(role);
        if (c) roles[role] = c;
      }
      for (const n of [...doc.children]) {
        if (n.tagName === "title" || n.tagName === "desc" || n.tagName === "metadata") continue;
        wrap.appendChild(document.importNode(n, true));
      }
      for (const n of wrap.querySelectorAll("*")) {
        for (const at of ["fill", "stroke"]) {
          const role = n.getAttribute(`data-${at}`);
          if (!role) continue;
          if (!(role in roles)) ctx.error(e.id, `イラストの色「${role}」が決まっていません（colors に足してください）`);
          let c = roles[role] ?? "#000000";
          if (!safeColor(c)) { ctx.error(e.id, `イラストの色「${role}」に色でない値 ${JSON.stringify(c)} があります（黒に置き換えました）。#RRGGBB の形で書いてください`); c = "#000000"; }
          n.setAttribute(at, c);
          n.removeAttribute(`data-${at}`);
        }
        if (n.id && (e.hide || []).includes(n.id)) n.remove();
        // show: "before" / "after"：ビフォーアフター用の絵で、data-only が違う部品を消す
        else if (e.show && n.getAttribute("data-only") && n.getAttribute("data-only") !== e.show) n.remove();
      }
      ctx.scope(wrap);
      sanitize(wrap, e.id, ctx);   // 色を当てた後にも、外部参照が入っていないかを確かめる
    },
    custom(g, e, ctx) {
      const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}">${e.svg}</svg>`, "image/svg+xml").documentElement;
      sanitize(doc, e.id, ctx);
      // 文字は text 部品で出す（大きさ・紙の端・重なり・読みやすさ・承認の照合を通すため）。custom の中の文字はエラー
      if (doc.querySelector("text")) ctx.error(e.id, "custom の中に文字（<text>）を直接書いています。文字は text 部品（商品情報なら bind）で出してください");
      // 中の id は要素ごとに付け直すので、ほかの要素の中の定義（グラデーション・切り抜きなど）は参照できない。黙って描かれないので知らせる
      const own = new Set([...doc.querySelectorAll("[id]")].map((n) => n.id)), lost = new Set();
      for (const n of doc.querySelectorAll("*")) for (const a of n.attributes) {
        for (const m of a.value.matchAll(/url\(\s*['"]?#([^)'"\s]+)/g)) if (!own.has(m[1])) lost.add(m[1]);
        if (/(^|:)href$/i.test(a.name) && a.value.startsWith("#") && !own.has(a.value.slice(1))) lost.add(a.value.slice(1));
      }
      if (lost.size) ctx.warn(e.id, `この要素の中にない名前（${[...lost].slice(0, 3).join("・")}${lost.size > 3 ? " ほか" : ""}）を参照しています。ほかの要素の中の定義は参照できず、その部分は描かれません。定義（defs）をこの要素の中に入れてください`);
      ctx.scope(doc);
      for (const n of [...doc.children]) g.appendChild(document.importNode(n, true));
    },
  };

  // 手描き風（sketch）：rect・circle・arrow・ribbon・badge の形と台紙（panel）の縁を、Rough.js の手描きの線で描き直す
  // 形の正確な塗りはそのまま残す（下の色が変わらないので、読みやすさの検査は今までどおり効く）。sk は tools/gen.mjs の partSketches が作った設定
  //   outline：縁の線の色（初期は、元の線の色。線がなければ塗りの色）・hatch：形の中に引く斜線の色（形の縁で切る）・widthSet：strokeWidth を直接書いたか
  const roundD = (d) => d.replace(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi, (m) => num(Number(m)));
  function sketchify(g, e, ctx, sk) {
    if (!sk) return ctx.error(e.id, "手描き風（sketch）の設定を読めませんでした。node tools/build.mjs で組み立ててください");
    if (sk.error) return ctx.error(e.id, sk.error);
    if (!window.rough) return ctx.error(e.id, "手描き風（sketch）の道具（Rough.js）が入っていません。graphics_template フォルダで npm install を実行してください");
    const gen = window.rough.generator(), A = (n, k) => n.getAttribute(k), F = (n, k) => Number(A(n, k) || 0);
    // 文字のまとまり（〜_文字）の外にある図形だけ。点線の輪（badge の ring）は描き直さない
    const nodes = [...g.querySelectorAll("rect,circle,ellipse,polygon,path")].filter((n) => !n.closest('[id$="_文字"]') && !A(n, "stroke-dasharray") && !n.closest("defs,clipPath"));
    nodes.forEach((n, i) => {
      const o = { ...sk.opts, seed: sk.opts.seed + i * 7919 };
      const t = n.tagName, x = F(n, "x"), y = F(n, "y"), w = F(n, "width"), h = F(n, "height"), rx = Math.min(F(n, "rx"), w / 2, h / 2);
      const d = t === "rect" && rx > 0 ? `M${x + rx},${y} H${x + w - rx} A${rx},${rx} 0 0 1 ${x + w},${y + rx} V${y + h - rx} A${rx},${rx} 0 0 1 ${x + w - rx},${y + h} H${x + rx} A${rx},${rx} 0 0 1 ${x},${y + h - rx} V${y + rx} A${rx},${rx} 0 0 1 ${x + rx},${y} Z` : null;
      const draw = (oo) => d ? gen.path(d, oo) : t === "rect" ? gen.rectangle(x, y, w, h, oo) : t === "circle" ? gen.circle(F(n, "cx"), F(n, "cy"), F(n, "r") * 2, oo)
        : t === "ellipse" ? gen.ellipse(F(n, "cx"), F(n, "cy"), F(n, "rx") * 2, F(n, "ry") * 2, oo)
        : t === "polygon" ? gen.polygon(A(n, "points").trim().split(/\s+/).map((p) => p.split(",").map(Number)), oo) : gen.path(A(n, "d"), oo);
      const fill = A(n, "fill"), stroke = A(n, "stroke"), hasFill = fill && fill !== "none", hasStroke = stroke && stroke !== "none";
      const line = sk.outline ? ctx.color(sk.outline) : hasStroke ? stroke : hasFill ? fill : null;
      const out = mk("g", { "data-sketch": "1" });
      if (sk.hatch && hasFill) {
        const id = `sk_${++ctx.sketchClips}`, cp = mk("clipPath", { id }, mk("defs", {}, out));
        const shape = n.cloneNode(); for (const k of ["fill", "stroke", "stroke-width", "id", "filter", "opacity"]) shape.removeAttribute(k); cp.appendChild(shape);
        const hg = mk("g", { "clip-path": `url(#${id})` }, out);
        for (const p of gen.toPaths(draw({ ...o, fill: ctx.color(sk.hatch), stroke: "none" }))) if (p.fill !== "none" || p.stroke !== "none") mk("path", { d: roundD(p.d), fill: p.fill || "none", stroke: p.stroke, "stroke-width": num(p.strokeWidth), "stroke-linecap": "round" }, hg);
      }
      // 線の太さ（強い順）：sketch に直接書いた strokeWidth → 元の形の線の太さ（outline を書いていないとき）→ ひな形
      const width = sk.widthSet ? o.strokeWidth : hasStroke && !sk.outline ? F(n, "stroke-width") || o.strokeWidth : o.strokeWidth;
      if (line) for (const p of gen.toPaths(draw({ ...o, stroke: line, strokeWidth: width })))
        if (p.stroke !== "none") mk("path", { d: roundD(p.d), fill: "none", stroke: p.stroke, "stroke-width": num(p.strokeWidth), "stroke-linecap": "round", "stroke-linejoin": "round" }, out);
      // 正確な形の塗りは残し、元の縁の線は手描きの線に置き換える。塗りのない形は取り除く
      n.after(out);
      if (hasFill) { n.removeAttribute("stroke"); n.removeAttribute("stroke-width"); } else n.remove();
    });
  }

  // 色の計算（イラストの色合わせ用）
  const toHsl = (hex) => {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.replace("#", "").slice(i, i + 2), 16) / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s, l];
  };
  const toHex = ([h, s, l]) => {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return "#" + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
  };
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const shade = (hex, d) => { const [h, s, l] = toHsl(hex); return toHex([h, s, clamp(l + d)]); };
  const mix = (a, b, t) => toHex(toHsl("#" + [0, 2, 4].map((i) => Math.round(parseInt(a.slice(1 + i, 3 + i), 16) * (1 - t) + parseInt(b.slice(1 + i, 3 + i), 16) * t).toString(16).padStart(2, "0")).join("")));
  // 色味は残して彩度を落とし、背景の色に少し寄せる
  const soften = (hex, tone, bg) => { const [h, s, l] = toHsl(hex); return mix(toHex([h, s * (tone.saturation ?? 0.4), l]), bg, tone.mix ?? 0.2); };

  // WCAG の明るさの比（文字と背景の見やすさ）
  function contrast(a, b) {
    const L = (hex) => {
      const m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return null;
      const [r, g, bl] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const x = L(a), y = L(b); if (x === null || y === null) return null;
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // 文字を除いた紙面を実際に描き、点ごとの色を返す（文字の下の色で読みやすさを確かめる）。描けなければ null
  async function backdrop(svg, W, H) {
    const c = svg.cloneNode(true), sc = 1000 / Math.max(W, H), cw = Math.round(W * sc), ch = Math.round(H * sc);
    for (const t of c.querySelectorAll("text")) t.remove();
    c.setAttribute("width", cw); c.setAttribute("height", ch);
    try {
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(c)], { type: "image/svg+xml" }));
      const img = new Image(); img.src = url; await img.decode();
      const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
      const g = cv.getContext("2d"); g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, cw, ch); g.drawImage(img, 0, 0); URL.revokeObjectURL(url);
      return { px: g.getImageData(0, 0, cw, ch).data, cw, ch, sc };
    } catch { return null; }
  }
  const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const hexLum = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); return m ? lum(...[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16))) : null; };
  const inter = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  let unit = "pt";   // 検査の文字の大きさの単位（画面用は px）
  const fmt = (v) => `${Math.round(v * 10) / 10}${unit}`;
  const fmtOp = (v) => String(Math.round(v * 100) / 100);

  window.renderDesign = async function (design, assets, sketches = {}, glyphs = {}) {
    const [W, H] = pageSize(design.format);
    const errors = [], warnings = [];
    const px = design.format.unit === "px";
    unit = px ? "px" : "pt";
    let scopes = 0;
    const ctx = {
      design, assets, W, H, texts: [], px,
      pt: px ? 1 : PT,                         // 文字の大きさ1あたりの長さ（印刷は pt→mm、画面は px のまま）
      k: px ? Math.min(W, H) / 210 : 1,        // 線の太さなどを A4 の mm から換算する倍率
      minTextPt: Math.max(design.format.minTextPt ?? 7, design.rules?.minTextPt ?? 0),
      color: (c) => design.colors?.[c] ?? c,
      font: (role) => { const f = design.fonts?.[role]; if (!f) errors.push({ id: "fonts", msg: `書体の役割「${role}」が fonts にありません` }); return f || { family: "sans-serif", weight: 400 }; },
      bind: (path) => path.split(".").reduce((o, k) => o?.[k], design),
      // 型が使う商品情報を取り出す。空なら「入っていない」エラー（空の特徴・注意書きのまま印刷しない）
      // 要素に直接書いた text・items があればそれを、なければ bind の商品情報を使う。どちらでも空ならエラー
      value: (e, key) => {
        if (e[key] === undefined) return ctx.need(e);
        if (blank(e[key])) ctx.error(e.id, `要素に直接書いた ${key} が空です（消したいなら、利用者に確かめて要素ごと外してください）`);
        return e[key];
      },
      need: (e) => {
        if (!e.bind) { ctx.error(e.id, "text（固定の文字）か bind（商品情報の場所）を書いてください"); return undefined; }
        // 承認の控え（approved.json）は product・store の値だけを控える。ほかの場所を指すと、承認後に文言を変えても照合に掛からない
        if (!/^(product|store)\./.test(e.bind)) { ctx.error(e.id, `bind「${e.bind}」は product.〜 か store.〜 を指してください（ほかの場所の文字は承認の照合に入りません。表にない言葉は product に英小文字の名前で足す）`); return undefined; }
        const v = ctx.bind(e.bind); if (blank(v)) ctx.error(e.id, `商品情報「${e.bind}」が空です（承認した注文書の内容を入れてください）`); return v; },
      behind: (e) => e.on ?? "background",
      scope: (root) => scopeIds(root, `u${++scopes}_`),
      sketchClips: 0,
      gid: 0,   // 写真の枠・影の id の通し番号
      glyphs,   // 文字の輪郭（tools/glyphs.mjs。"書体/太さ/文字" → 1000 の大きさの d）
      // 写真の元の画像を、紙面の最初の <defs> に1回だけ入れて id を返す（大きさは画像の画素数のまま。使う所の <use> で縮める）
      imageRef: (key, a) => {
        if (!imageIds.has(key)) {
          const id = `__photo_${imageIds.size + 1}`, im = mk("image", { id, x: 0, y: 0, width: a.w, height: a.h, preserveAspectRatio: "none" }, imageDefs);
          im.setAttributeNS(XLINK, "xlink:href", a.dataUri);
          imageIds.set(key, id);
        }
        return imageIds.get(key);
      },
      error: (id, msg) => errors.push({ id, msg }),
      warn: (id, msg) => warnings.push({ id, msg }),
    };
    for (const [k, v] of Object.entries(design.colors || {})) if (!safeColor(v)) errors.push({ id: "colors", msg: `色「${k}」の値 ${JSON.stringify(v)} は色として使えません。#RRGGBB の形で書いてください` });
    // 使う文字の分だけ書体を読み込む（書体は文字の範囲ごとに分かれているため）
    const allText = JSON.stringify(design) + "0123456789,円（）税込抜";
    await Promise.all(Object.values(design.fonts || {}).map((f) => document.fonts.load(`${f.weight} 16px "${f.family}"`, allText)));
    await document.fonts.ready;

    // 写真は画素を読む（フチ・影・足元の影と、重なりの検査で見えている中身を調べる）ので先に読み込んでおく（data URI なので画素を読める）
    const needImg = new Set(design.layers.flatMap((l) => l.elements || []).filter((e) => e.type === "image" || e.type === "illustration").map((e) => e.src));
    await Promise.all([...needImg].map(async (k) => { const a = assets[k]; if (a?.dataUri && !a.img) { a.img = new Image(); a.img.src = a.dataUri; await a.img.decode(); } }));

    let clips = 0;
    const svg = mk("svg", { xmlns: NS, "xmlns:xlink": XLINK, width: px ? `${W}` : `${W}mm`, height: px ? `${H}` : `${H}mm`, viewBox: `0 0 ${W} ${H}`, "data-scale": num(ctx.k) });
    document.body.replaceChildren(svg);
    const imageDefs = mk("defs", { id: "__photos" }, svg), imageIds = new Map();
    const ids = new Set();
    for (const layer of [...design.layers].reverse()) {
      const lg = mk("g", { id: layer.id, "data-layer": "1" }, svg);
      // Inkscape などで層（レイヤー）として開けるように名前を付ける
      lg.setAttributeNS(INK, "inkscape:groupmode", "layer"); lg.setAttributeNS(INK, "inkscape:label", layer.label || layer.id);
      for (const e of layer.elements || []) {
        if (ids.has(e.id)) errors.push({ id: e.id, msg: "同じ名前の要素が2つあります" });
        ids.add(e.id);
        const g = mk("g", { id: e.id, "data-el": e.type }, lg);
        if (!C[e.type]) { errors.push({ id: e.id, msg: `部品の種類「${e.type}」はありません` }); continue; }
        const n0 = ctx.texts.length;
        // panel（台紙）：文字の後ろに敷く角丸の四角。同じ要素の中に描くので、rotate で一緒に回る
        // { fill, radius, pad, stroke, strokeWidth, shadow }。読みやすさの検査は台紙の色で行う
        C[e.type](g, e.panel && e.on === undefined ? { ...e, on: e.panel.fill ?? "#FFFFFF" } : e, ctx);
        if (e.panel && e.box && e.box !== "full") {
          const p = e.panel, pad = p.pad ?? 2 * ctx.k, b = e.box;
          if (p.shadow && !svg.querySelector("#__panel_shadow")) mk("feDropShadow", { dx: 0.8 * ctx.k, dy: 1.2 * ctx.k, stdDeviation: 0.8 * ctx.k, "flood-color": "#000000", "flood-opacity": 0.35 }, mk("filter", { id: "__panel_shadow", x: "-20%", y: "-20%", width: "140%", height: "140%" }, mk("defs", {}, svg)));
          const pr = g.insertBefore(mk("rect", { x: b.x - pad, y: b.y - pad, width: b.w + 2 * pad, height: b.h + 2 * pad, rx: p.radius ?? 3 * ctx.k, fill: ctx.color(p.fill ?? "#FFFFFF"), stroke: p.stroke && ctx.color(p.stroke), "stroke-width": p.stroke && (p.strokeWidth ?? 0.6 * ctx.k), filter: p.shadow ? "url(#__panel_shadow)" : undefined }), g.firstChild);
          // knockout（くり抜き）：台紙から文字の形を抜き、下にあるもの（写真・地の色）を文字として見せる。mask は初期の単位（Mac のプレビューでも効く）
          if (e.knockout) {
            const mid = `${e.id}_くり抜き`.replace(/[^\w-]/g, "_") + `_${++ctx.gid}`, m = mk("mask", { id: mid }, mk("defs", {}, g));
            mk("rect", { x: b.x - pad, y: b.y - pad, width: b.w + 2 * pad, height: b.h + 2 * pad, rx: p.radius ?? 3 * ctx.k, fill: "#FFFFFF" }, m);
            for (const t of [...g.querySelectorAll(":scope > text")].filter((t) => !/_(影|縁\d*|立体_\d+)$/.test(t.id)))
              for (const sh of shapeOf(t, ctx, "#000000", e.id)) m.appendChild(sh);
            pr.setAttribute("mask", `url(#${mid})`);
            for (const t of g.querySelectorAll(":scope > text, :scope > [data-part]")) { t.setAttribute("opacity", "0"); t.setAttribute("data-knock", "1"); }   // 文字は透明にして残す（検索・検査・承認の照合のため）。見えなくする検査は data-knock の透明を数えない
            const behind = ctx.color(typeof e.knockout === "object" && e.knockout.behind ? e.knockout.behind : "background");
            for (const t of ctx.texts.slice(n0)) Object.assign(t, { knock: true, colors: [behind], outline: 0, outlineColor: ctx.color(p.fill ?? "#FFFFFF") });
          }
        } else if (e.knockout) ctx.error(e.id, "knockout（くり抜き）は panel（台紙）と一緒に使います。台紙から文字の形を抜きます");
        if (e.sketch) sketchify(g, e, ctx, sketches[e.id]);
        // どの部品にも使える指定：opacity（透明度）・clip（切り抜き。{x,y,w,h,radius}・{cx,cy,r}・{d}（SVG の path。斜め・曲線の境目に））・rotate（傾き。度）
        // clip の座標は紙面の座標。rotate を付けると、切り抜きの形も要素と一緒に回る
        if (e.opacity !== undefined && e.type !== "blobs") g.setAttribute("opacity", num(e.opacity));
        if (e.clip) {
          const id = `clip_${++clips}`, cp = mk("clipPath", { id }, mk("defs", {}, g)), c = e.clip;
          if (c.d) mk("path", { d: c.d }, cp);
          else if (c.r !== undefined) mk("circle", { cx: c.cx, cy: c.cy, r: c.r }, cp);
          else mk("rect", { x: c.x, y: c.y, width: c.w, height: c.h, rx: c.radius }, cp);
          const inner = mk("g", { "clip-path": `url(#${id})` });
          for (const ch of [...g.childNodes]) if (ch.tagName !== "defs" || !ch.querySelector(`#${id}`)) inner.appendChild(ch);
          g.appendChild(inner);
        }
        if (e.rotate) {
          const bx = e.box && e.box !== "full" ? e.box : null, gb = bx ? null : g.getBBox();
          const cx = bx ? bx.x + bx.w / 2 : gb.x + gb.width / 2, cy = bx ? bx.y + bx.h / 2 : gb.y + gb.height / 2;
          g.setAttribute("transform", `rotate(${num(e.rotate)} ${num(cx)} ${num(cy)})`);
          g.dataset.rot = `${e.rotate} ${cx} ${cy}`;
          for (const t of ctx.texts.slice(n0)) t.rot = { a: e.rotate, cx, cy };
          // 足元の影：位置は要素と一緒に動き、向きは水平のまま（影は床に落ちるため）
          for (const el of g.querySelectorAll("[data-ground]")) el.setAttribute("transform", `rotate(${num(-e.rotate)} ${el.getAttribute("cx")} ${el.getAttribute("cy")})`);
        }
      }
      // 要素の並びは上が手前。SVG は後に書いたものが手前なので、層の中も逆順に並べ直す
      for (const g of [...lg.children].reverse()) lg.appendChild(g);
    }

    // ─── 検査 ───
    const bd = await backdrop(svg, W, H);
    const f = design.format, m = f.safeMargin ?? f.safeMarginMm ?? (px ? 40 : 5), tol = 0.6 * ctx.k, k2 = ctx.k * ctx.k;
    const all = [];
    for (const t of ctx.texts) {
      const b = ink(t.g), pad = t.outline;
      const lb = { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad }, bb = rotBox(lb, t.rot);
      t.bb = bb;
      if (b.width === 0) continue;
      if (b.width > t.box.w + tol || b.height > t.box.h + tol)
        errors.push({ id: t.id, msg: t.k * t.minPt <= t.minSize + 0.01
          ? `文字が枠に入りません。最小の ${fmt(t.minSize)} まで縮めてもはみ出します（枠を広げるか、文言を短くしてください）`
          : "文字が枠からはみ出しています" });
      else if (t.k < 0.9) warnings.push({ id: t.id, msg: `枠に合わせて文字を ${fmt(t.k * t.maxPt)}（元の ${Math.round(t.k * 100)}%）まで縮めました` });
      // 最初から小さく指定した文字も、最小の文字サイズ（取引先の基準を含む）で止める
      if (t.k * t.minPt < t.minSize - 0.01) errors.push({ id: t.id, msg: `文字が小さすぎます（${fmt(t.k * t.minPt)}。最小は ${fmt(t.minSize)}）。size を大きくしてください` });
      if (bb.x < m || bb.y < m || bb.x + bb.width > W - m || bb.y + bb.height > H - m)
        errors.push({ id: t.id, msg: px ? `画面の端から ${m}px 以内に文字があります（SNSの表示で切れるおそれ）` : `紙の端から ${m}mm 以内に文字があります（プリンターで欠けるおそれ）` });
      // 縁取りのある文字は「文字と縁」で比べる。ない文字は、下に実際に描かれた色と比べる（描けないときは on の色と比べる）
      if (t.outline || !bd || t.knock) {
        const ratio = Math.min(...t.colors.map((c) => contrast(ctx.color(c), ctx.color(t.outlineColor ?? t.on)) ?? 99));
        if (ratio < 3) warnings.push({ id: t.id, msg: `文字と${t.outline ? "縁取り" : "背景"}の明るさの差が小さく、読みにくいかもしれません（比 ${ratio.toFixed(1)}。3 以上がめやす）` });
      } else {
        const ls = t.colors.map((c) => hexLum(ctx.color(c))).filter((v) => v !== null), rs = [];
        // 文字の範囲（傾ける前の四角）に点を並べ、傾きに合わせて紙面の位置に直してから色を読む
        const r = t.rot, a = r ? (r.a * Math.PI) / 180 : 0, co = Math.cos(a), si = Math.sin(a);
        const N = 14, sx = lb.width / N, sy = lb.height / Math.max(3, Math.round((N * lb.height) / Math.max(lb.width, 1e-6)));
        for (let ly = lb.y; ly <= lb.y + lb.height + 1e-6; ly += sy) for (let lx = lb.x; lx <= lb.x + lb.width + 1e-6; lx += sx) {
          const X = r ? r.cx + (lx - r.cx) * co - (ly - r.cy) * si : lx, Y = r ? r.cy + (lx - r.cx) * si + (ly - r.cy) * co : ly;
          const x = Math.min(bd.cw - 1, Math.max(0, Math.round(X * bd.sc))), y = Math.min(bd.ch - 1, Math.max(0, Math.round(Y * bd.sc)));
          const i = (y * bd.cw + x) * 4, L = lum(bd.px[i], bd.px[i + 1], bd.px[i + 2]);
          rs.push(Math.min(...ls.map((tl) => (Math.max(tl, L) + 0.05) / (Math.min(tl, L) + 0.05))));
        }
        if (ls.length && rs.length) {
          rs.sort((a, b) => a - b);
          const worst = rs[Math.floor(rs.length * 0.1)];   // 文字の範囲のうち、差の小さいほうから1割の所
          if (worst < 3) warnings.push({ id: t.id, msg: `文字の下に、文字の色と明るさの差が小さい所があります（比 ${worst.toFixed(1)}。3 以上がめやす）。縁取り（outline）か台紙（panel）を付けると読みやすくなります` });
        }
      }
      // 承認した文言を opacity（透明度）・clip（切り抜き）で見えなくしていないか
      {
        let op = 1;
        const clips = [];
        // 文字そのものから上へたどる（文字の部品は t.g が要素のまとまりで、clip の包みはその内側にある）
        for (let n = t.g.querySelector("text") || t.g; n && n !== svg; n = n.parentNode) {
          if (n.hasAttribute?.("opacity") && !n.hasAttribute("data-knock")) op *= Math.max(0, Math.min(1, +n.getAttribute("opacity")));
          const ref = /^url\(#(clip_\d+)\)$/.exec(n.getAttribute?.("clip-path") || "");   // 要素の clip で作った切り抜き（座標は紙面のまま）
          const shape = ref && svg.querySelector(`#${ref[1]} > *`);
          if (shape) clips.push(shape);
        }
        if (op <= 0.05) errors.push({ id: t.id, msg: `文字が透明で見えません（opacity ${fmtOp(op)}）。承認した文言は見える形で出してください` });
        else if (op < 0.4) warnings.push({ id: t.id, msg: `文字がかなり薄く見えます（opacity ${fmtOp(op)}）。承認した文言が読めるか確かめてください` });
        if (clips.length) Object.assign(t, { clips, inkBox: b });
      }
    }
    // clip の判定は、同じ文言の要素をまとめて行う（同じ文字を2つに分け、上下で色を変えるような見せ方は、合わせて見えていればよい）
    {
      const sayOf = (t) => [...new Set([...t.g.querySelectorAll("text")].map((x) => x.textContent))].sort().join("\n");
      const shown = (t, p) => !t.clips || t.clips.every((s) => s.isPointInFill(p));
      const inBox = (t, p) => { const c = t.inkBox ?? ink(t.g); return p.x >= c.x - tol && p.x <= c.x + c.width + tol && p.y >= c.y - tol && p.y <= c.y + c.height + tol; };
      // くり抜き（knockout）の文字も台紙の穴として見えるので、同じ文言を見せている側に数える
      const cands = ctx.texts;
      for (const t of ctx.texts.filter((t) => t.clips)) {
        const say = sayOf(t), same = cands.filter((o) => o === t || sayOf(o) === say), b = t.inkBox;
        let seen = 0, n = 0;
        const N = 12, R = Math.max(3, Math.round((N * b.height) / Math.max(b.width, 1e-6)));
        for (let j = 0; j <= R; j++) for (let i = 0; i <= N; i++) {
          const p = new DOMPoint(b.x + (b.width * i) / N, b.y + (b.height * j) / R);
          n++; if (same.some((o) => inBox(o, p) && shown(o, p))) seen++;
        }
        if (!seen) errors.push({ id: t.id, msg: "切り抜き（clip）で文字がすべて隠れています。承認した文言は見える形で出してください" });
        else if (seen < n * 0.9) warnings.push({ id: t.id, msg: `切り抜き（clip）で文字の一部が隠れています（見えているのは文字の範囲の約 ${Math.round((seen / n) * 100)}%）。承認した文言が欠けていないか確かめてください` });
      }
    }
    const texts = ctx.texts.filter((t) => t.bb && t.bb.width);
    // 言葉の検査は、文字の部品に加えて custom・イラストの中に描いた文字も対象にする
    const words = [...texts.map((t) => ({ id: t.id, txt: t.g.textContent })),
      ...[...svg.querySelectorAll("[data-el=custom],[data-el=illustration],[data-el=image]")].map((g) => ({ id: g.id, txt: [...g.querySelectorAll("text")].map((x) => x.textContent).join("\n") })).filter((x) => x.txt)];
    // custom・イラスト・画像の中に、商品情報と同じ文字を直接書いていたらエラー（bind を通らず、承認の照合から漏れる）
    const pw = [];
    const collect = (v) => { if (typeof v === "string") pw.push(...v.split("\n").map((x) => x.trim()).filter((x) => x.length >= 2)); else if (v && typeof v === "object") Object.values(v).forEach(collect); };
    collect(design.product); collect(design.store);
    if (typeof design.product?.price?.amount === "number") pw.push(design.product.price.amount.toLocaleString("ja-JP"), String(design.product.price.amount));
    for (const x of words.slice(texts.length)) for (const w of new Set(pw)) if (x.txt.includes(w)) errors.push({ id: x.id, msg: `商品情報の文字「${w}」を絵や custom の中に直接書いています。text 部品の bind で出してください` });
    for (const x of words) for (const w of NG_WORDS) if (x.txt.includes(w)) warnings.push({ id: x.id, msg: `「${w}」は言い切りの表現です。根拠が必要になることがあります（取引先の基準を確認してください）` });
    // 取引先の基準：使えない言葉はエラー、必ず入れる表記がどこにもなければエラー
    const rules = design.rules;
    if (rules) {
      const all = words.map((x) => x.txt).join("\n");
      for (const w of rules.ngWords || []) for (const x of words) if (x.txt.includes(w)) errors.push({ id: x.id, msg: `取引先の基準で使えない言葉「${w}」があります` });
      for (const w of rules.required || []) if (!all.includes(w)) errors.push({ id: "取引先の基準", msg: `必ず入れる表記「${w}」がありません` });
    }
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      if (a.owner === b.owner || a.allowOverlap || b.allowOverlap) continue;
      if (inter(a.bb, b.bb) > k2) errors.push({ id: a.id, msg: `「${b.id}」と文字が重なっています` });
    }
    for (const g of svg.querySelectorAll("[data-el]")) {
      const b = elBox(g);
      all.push({ id: g.id, type: g.dataset.el, layer: g.parentNode.id, x: b.x, y: b.y, w: b.width, h: b.height });
    }
    // 透明な写真の中身に、文字の四角がどれだけ乗っているか（16×16 の点で数える。傾きは逆に回して写真の画素を見る）
    const opaqueArea = ({ place, inf }, rot, tb, b) => {
      const x0 = Math.max(b.x, tb.x), y0 = Math.max(b.y, tb.y), x1 = Math.min(b.x + b.width, tb.x + tb.width), y1 = Math.min(b.y + b.height, tb.y + tb.height);
      if (x1 <= x0 || y1 <= y0) return 0;
      const N = 16, a = rot ? (-rot.a * Math.PI) / 180 : 0, c = Math.cos(a), sn = Math.sin(a);
      let hit = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let x = x0 + ((i + 0.5) / N) * (x1 - x0), y = y0 + ((j + 0.5) / N) * (y1 - y0);
        if (rot) { const dx = x - rot.cx, dy = y - rot.cy; x = rot.cx + dx * c - dy * sn; y = rot.cy + dx * sn + dy * c; }
        const u = (x - place.x) / place.w, v = (y - place.y) / place.h;
        if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
        if (inf.mask[Math.floor(v * inf.mh) * inf.mw + Math.floor(u * inf.mw)] > 128) hit++;
      }
      return (hit / (N * N)) * (x1 - x0) * (y1 - y0);
    };
    const elOf = (id) => design.layers.flatMap((l) => l.elements || []).find((e) => e.id === id);
    for (const g of svg.querySelectorAll("[data-el=image],[data-el=illustration]")) {
      const b = elBox(g), hit = ctx.hits?.get(g.id);
      // 生成スクリプトが作った全面の画像（gen.finish・gen.texture の紙の粒・繊維など）は質感の層なので、文字が乗るのが前提
      if (elOf(g.id)?.gen && b.width * b.height >= 0.8 * W * H) continue;
      for (const t of texts) {
        const owner = elOf(t.owner);
        if (owner?.allowOverlap) continue;
        if (inter(b, t.bb) > 4 * k2 && (!hit || opaqueArea(hit, rotOf(g), t.bb, b) > 4 * k2)) warnings.push({ id: t.id, msg: `「${g.id}」（画像・イラスト）に文字が重なっています。意図した重ねなら allowOverlap を付けてください` });
      }
    }
    const out = new XMLSerializer().serializeToString(svg);
    return { svg: out, W, H, errors, warnings, elements: all };
  };

  // 名札の置き場所。候補は枠の外だけ（上・下 × 左寄せ・右寄せ）。文字（自身の枠・ほかの文字の枠）を隠さないことを、名札どうしの重なりより優先する
  // 枠の中に付けるのは、外に1つも入らないとき（紙面の上下いっぱいの要素）だけ
  const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  function labelSpot(b, lw, lh, W, H, placed, textBoxes) {
    const xs = [...new Set([b.x, b.x + b.width - lw].map((x) => Math.max(0, Math.min(W - lw, x))))];
    const cands = [b.y - lh, b.y + b.height].flatMap((y) => xs.map((x) => ({ x, y, width: lw, height: lh }))).filter((c) => c.y >= 0 && c.y + lh <= H);
    const free = (c) => !placed.some((p) => hit(p, c)), clear = (c) => !hit(b, c) && !textBoxes.some((o) => hit(o, c));
    return cands.find((c) => free(c) && clear(c)) || cands.find(clear) || cands.find(free) || cands[0] || { x: xs[0], y: Math.max(0, Math.min(H - lh, b.y)), width: lw, height: lh };
  }

  // 名札（要素の名前）と方眼を重ねて表示する。cell は方眼の1マスの目安（mm）
  window.drawOverlay = function (svg, { labels = true, grid = true, cell = 35 } = {}) {
    svg.querySelector("#__overlay")?.remove();
    const [, , W, H] = svg.getAttribute("viewBox").split(" ").map(Number), k = +(svg.getAttribute("data-scale") || 1);
    cell *= k;
    const ov = mk("g", { id: "__overlay", "pointer-events": "none" }, svg);
    if (grid) {
      const nc = Math.max(2, Math.round(W / cell)), nr = Math.max(2, Math.round(H / cell)), cw = W / nc, ch = H / nr;
      for (let i = 1; i < nc; i++) mk("line", { x1: i * cw, y1: 0, x2: i * cw, y2: H, stroke: "#0066FF", "stroke-width": 0.3 * k, "stroke-dasharray": `${2 * k} ${1.5 * k}`, opacity: 0.7 }, ov);
      for (let j = 1; j < nr; j++) mk("line", { x1: 0, y1: j * ch, x2: W, y2: j * ch, stroke: "#0066FF", "stroke-width": 0.3 * k, "stroke-dasharray": `${2 * k} ${1.5 * k}`, opacity: 0.7 }, ov);
      for (let i = 0; i < nc; i++) for (let j = 0; j < nr; j++) {
        const t = mk("text", { x: i * cw + 1.2 * k, y: j * ch + 4 * k, "font-size": 3.2 * k, "font-family": "Noto Sans JP", "font-weight": 700, fill: "#0066FF", opacity: 0.85 }, ov);
        t.textContent = String.fromCharCode(65 + i) + (j + 1);
      }
    }
    if (labels) {
      // 名札は枠の外に付け、その要素自身の文字を隠さない。外の置き場所のうち、ほかの文字の枠・ほかの名札と重ならない所を選ぶ
      const placed = [], textBoxes = [...svg.querySelectorAll('[data-el="text"]')].map(elBox);
      for (const g of svg.querySelectorAll("[data-el]")) {
        const b = elBox(g);
        if (!b.width || (b.width >= W - 1 && b.height >= H - 1) || ["rays", "dots", "stripes", "waves", "gradient", "scatter"].includes(g.dataset.el)) continue;
        mk("rect", { x: b.x, y: b.y, width: b.width, height: b.height, fill: "none", stroke: "#FF00AA", "stroke-width": 0.35 * k }, ov);
        const t = mk("text", { x: 0, y: 0, "font-size": 2.8 * k, "font-family": "Noto Sans JP", "font-weight": 700, fill: "#FFFFFF" }, ov);
        t.textContent = g.id;
        const tb = t.getBBox(), lw = tb.width + 1.2 * k, lh = tb.height + 0.6 * k;
        const r = labelSpot(b, lw, lh, W, H, placed, textBoxes);
        placed.push(r);
        t.setAttribute("x", num(r.x + 0.6 * k - tb.x)); t.setAttribute("y", num(r.y + 0.3 * k - tb.y));
        ov.insertBefore(mk("rect", { x: r.x, y: r.y, width: lw, height: lh, rx: 0.6 * k, fill: "#FF00AA" }), t);
      }
    }
  };
  window.drawOverlay.spot = labelSpot;   // 試験（tools/test.mjs）が置き場所の決め方を直接確かめる
})();
