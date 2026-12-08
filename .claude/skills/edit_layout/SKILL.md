---
name: edit_layout
description: 既存作品の要素の位置・大きさを直すときに使う（「価格をもっと大きく」「C6へ」など）。
---

作品のdesign.jsonとdocs/edit.mdだけを読む。名札の名前＝layersの要素のid。直すのはその要素のbox（A4はmm、SNSはpx）とsize。
マス目で言われたら、docs/edit.mdの「位置の伝え方とマス目」で座標に直す。「もう少し」はA4で3〜5mm、SNSで15〜30pxから始める。
node tools/build.mjs <作品名>で検査し、重なり・はみ出し・端の余白の✕を直す。review/preview_check.png（名札と方眼つき）で確かめる。
作品READMEの確認の記録と状態を更新し、状態を確認中に戻す。
