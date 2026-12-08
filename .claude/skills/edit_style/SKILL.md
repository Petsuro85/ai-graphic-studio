---
name: edit_style
description: 既存作品の色・書体・絵の色・スタイル・型を変えるときに使う。
---

作品のdesign.jsonとdocs/edit.mdだけを読む。色はcolors、書体はfonts（fonts/にあるものだけ）、絵の一部の色は絵の要素のcolorsで直す。
スタイル・型を変えるときはnode tools/compose.mjsを使う。手で直した配置と色が消えることを先に伝え、READMEの記録から必要な直しを入れ直す。形式を変えるときは新しい作品フォルダを作る。
商品の実物の色（fixed）は、指示がなければ変えない。色を変えたら検査の「読みにくい」の注意を必ず確かめる。
node tools/build.mjs <作品名>で検査し、作品READMEの記録と状態を更新し、状態を確認中に戻す。
