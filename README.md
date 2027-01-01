# PWA-LABO

PWAとClaude開発の実験置き場です。作品ごとにフォルダを分けています。

| 作品 | 内容 |
| --- | --- |
| [supercooled-water](supercooled-water/) | 過冷却水。静かに冷やした水が、スマホを叩いた衝撃で一気に凍る |
| [oobleck](oobleck/) | 叩くと固まる水。濃く溶いた片栗粉のように、速く叩くと固まり、触れ続けると沈む([制作メモ](oobleck/NOTES.md)) |

## 動かし方

ビルドは不要です。

```sh
python3 -m http.server 8000
# http://localhost:8000/supercooled-water/
```

スマホで衝撃を検知するには、HTTPSでの配信が必要です。`http://` で開いた場合は、画面に触れて凍らせます。

テストは `node --test supercooled-water/test/physics.test.mjs oobleck/test/physics.test.mjs` で実行します。

ファイルを変更して公開するときは、その作品の `sw.js` の `CACHE` の番号を上げてください。上げないと、インストール済みの端末に変更が届きません。
