# 商品の絵・アイコンを描く

この目安は商品の絵・アイコン用。アート作品の描写は docs/art_create.md に従う（ここの「色は6つ以内・線の太さをそろえる」は当てはめない）。

アイコンや平らな小物・記号が欲しいとき、ビフォーアフターの平らな絵が要るときに読む。AIが SVG をコードで描く。自由構成の背景・主役の絵・質感のある絵は、描く前に docs/create_hearing.md の「素材集め」に従う（写真か、利用者が素材として作った生成画像を先に検討する）。AI が自分の判断で生成画像を紙面に置くことはしない（利用者が素材として作った生成画像は写真と同じに扱う。AGENTS.md）。利用者が画像を出さないときは、ここに従って描く。人物など有機的な形は、生成画像を下絵（形の元）にして描ける（docs/art_create.md の「下絵から人物を描く」）。

## 向いている絵・向いていない絵

| コードで描く | 描かない（利用者に写真・画像を用意してもらい、画像として置く。届くまでは仮画像） |
|---|---|
| 平面的な商品の絵・アイコン・記号 | 写真のような質感・立体感・水彩などの絵画的な質感・光や場のある背景 |
| マスコット・小物・吹き出しの中の絵 | 描き込みの多い風景・人の顔の細かい表情・写真の商品の横に並ぶ食材や飾り（写真との精細さの差が目立つ） |
| ビフォーアフターの前後の絵 | 他社・他作品のキャラクター（権利があるものは使わない） |

## 置き場所

- 作品の `assets/<名前>.svg`。いくつもの作品で使い回すものは `common_assets/illustrations/` にも置き、表に書く。
- design.json の `images` に登録する（例：`"product": "assets/kirari_cloth.svg"`）。

## 書き方の決まり

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200"
     data-roles='{"本体":{"default":"#3FB6E8","slot":"primary","fixed":true},
                  "本体_模様":{"default":"#2A9FD6","slot":"primary","shade":-0.1,"fixed":true},
                  "キラ":{"default":"#FFC83D","slot":"accent"},
                  "影":{"default":"#E8B800","slot":"shadow"}}'>
  <title>何の絵か</title>
  <g id="影"><ellipse cx="150" cy="182" rx="118" ry="11" data-fill="影"/></g>
  <g id="本体">
    <rect x="80" y="60" width="140" height="90" rx="12" data-fill="本体"/>
    <g id="本体_模様">…</g>
  </g>
  <g id="キラキラ">…<path d="…" data-fill="キラ"/></g>
</svg>
```

- **部品**：意味のまとまりごとに `<g id="日本語の部品名">` で囲む（例：本体・ふた・持ち手・影・キラキラ）。利用者が「ふたの色を変えて」「キラキラを消して」と言えるように、名前は見た目どおりにする。
- **色**：色は直接書かず、`data-fill="色の名前"`（線は `data-stroke`）で書く。色の名前ごとに、`data-roles` に初期の色（default）と役割を書く。
  - `slot`：スタイルの色合わせで、どの色に置き換えるか。primary（主役）・secondary（副）・accent（差し色）・light（光・白）・shadow（影）。置き換えない色は slot を書かない。
  - `shade`：主役の色を少し暗く（−）・明るく（＋）した色にする（模様・陰など。例：−0.1）。
  - `fixed: true`：**商品の実物の色**。スタイルを変えても変わらない。聞き取りで確かめた色を default に入れて fixed にする。
- **ビフォーアフター**：使う前だけに出す部品に `data-only="before"`、使った後だけに出す部品に `data-only="after"` を付ける（例：汚れ＝before、キラキラ＝after）。1枚の絵から前後を描き分ける。
- **使ってよい書き方**：g・path・rect・circle・ellipse・polygon・polyline・line・linearGradient・radialGradient・clipPath・mask・pattern・filter（fe〜。一覧は docs/parts.md）。script・style（CSS）・foreignObject・feImage・外のファイルへの参照は使えない（検査がエラーを出して取り除く）。
- **id**：グラデーションや切り抜きの id は、絵の名前を前に付けて重ならないようにする（例：`cloth_grad`）。
- **描き方のめやす**：色は6つ以内、形は丸みのある単純な形、線の太さはそろえる。小さすぎる描き込みは印刷で潰れる。

## 確かめ方

1. design.json の images に登録して `node tools/build.mjs <作品名>` を実行し、`review/preview.png` を見る。
2. 色が、聞き取った実物の色になっているかを見る。スタイルの色合わせで色が変わる部品（fixed でないもの）が浮いていないかも見る。
3. 利用者に見てもらい、部品の名前で直してもらう（「本体をもう少し丸く」「影を薄く」など）。直すのはその部品だけにする。
