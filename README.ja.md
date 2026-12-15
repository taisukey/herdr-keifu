# herdr-keifu

エージェントのセッション系譜を herdr のペインで
[keifu-tui](https://www.npmjs.com/package/@taisukey/keifu-tui) に開く
herdr プラグインです。文法は1つ。道具は小さく、それぞれ1つの仕事。
データはそのまま渡ります。

席は、いつものターミナルの中で系譜を確認することです。描く道具で、
エージェントを運転する道具ではありません。

## 必要なもの

- herdr >= 0.9.0
- `PATH` 上の Node >= 18（生成スクリプトも keifu-tui も Node で動きます）
- keifu-tui：`PATH` に無ければ、版を固定した
  `@taisukey/keifu-tui@0.12.0` を `npx` で取得し、その旨を stderr に
  出します。取得を拒否するには `HERDR_KEIFU_NO_FETCH=1` を設定して、
  自分で導入してください。

## 導入

```sh
herdr plugin install taisukey/herdr-keifu
herdr plugin list
```

herdr プラグイン全般と同じく、導入前に `herdr-plugin.toml` を読んで
ください。この manifest は actions と panes の宣言だけで、build も
startup も無く、導入時に何も実行されません。

## 使い方

「keifu lineage」ペインを開くか、`~/.config/herdr/config.toml` で
アクションにキーを割り当てます。

```toml
[[keys.command]]
key = "prefix+alt+k"
command = "taisukey.keifu-lineage.open"
```

ペイン内は keifu-tui のキーが効きます。矢印で移動、Enter で根にし直し、
`/` で検索、`?` でヘルプ、`q` で終了です。

## 現状を正直に

アダプタは4つ入り、1つの系譜へ統合されます。Claude Code は
`~/.claude/projects/`、Opencode は
`~/.local/share/opencode/opencode.db` の session 表（`node:sqlite` のため
Node >= 22.5 が必要で、古い Node では名前付きで飛ばします）、Gemini
（Antigravity CLI）は `~/.gemini/antigravity-cli/conversations/` の
会話ファイル名と日付だけを読み、中身は開きません。いずれも構造
メタデータ（セッションID、開始時刻、プロジェクト）だけで、会話本文は
出力へ一切入れません。既定でエージェントごとの直近50セッション
（`HERDR_KEIFU_LIMIT`）、壊れたファイルや行は名前付きで飛ばします。
セッションが無ければ架空サンプルへ落ち、その旨を stderr に出します。
Codex CLI は `~/.codex/sessions/` の rollout ファイル冒頭の
`session_meta` 行だけを読みます。Web エージェント（ChatGPT、
ブラウザ版 Gemini）の記録は提供側にあり自分のマシンには無いため、
読める物が無く対象外です。

往復については、`stats` アクションが系譜へ質問して答えを出します。
選択したノードをエージェントへ返すには keifu-tui 本体に選択を外へ出す口が
要りますが、まだありません。線引きは
[docs/roundtrip.md](docs/roundtrip.md) に書きました。

## データ

すべて自分のマシンの中に留まります。系譜 JSON は権限600の一時ファイルに
書かれ、ペイン終了時に削除されます。どこへもアップロードされません。
ネットワークアクセスは、上記の任意の版固定 `npx` 取得だけです。

## herdr 無しで試す

```sh
node bin/gen-sessions.mjs > /tmp/lineage.json
npx -y @taisukey/keifu-tui@0.12.0 /tmp/lineage.json --print
node tests/conformance.mjs
```

## やらない事

- build / startup フック無し。導入時に何も実行されません。
- トランスクリプト本文は読みません。メタデータのみです。エージェントへの
  書き戻し無し、任意の版固定取得以外のネットワーク呼び出し無し。
- 画面の運転はしません。系譜を見せるだけで、セッションを操作しません。

MIT。[LICENSE](LICENSE) を参照してください。English: [README.md](README.md)。
