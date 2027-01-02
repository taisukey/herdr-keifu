# herdr-keifu

<p align="center"><img src="assets/icon.png" alt="herdr-keifu icon" width="88"></p>

<p align="center">
  <a href="https://deepwiki.com/taisukey/herdr-keifu"><img src="https://devin.ai/assets/askdeepwiki.png" alt="Ask DeepWiki" height="20"></a>
</p>

エージェントのセッション系譜を herdr のペインで
[keifu-tui](https://www.npmjs.com/package/@taisukey/keifu-tui) に開く
herdr プラグインです。

文法は1つ。道具は小さく、それぞれ1つの仕事。データはそのまま渡ります。

席は、いつものターミナルの中で系譜を確認することです。
描く道具で、エージェントを運転する道具ではありません。

## 必要なもの

- herdr >= 0.9.0
- `PATH` 上の Node >= 18（生成スクリプトも keifu-tui も Node で動きます）
- keifu-tui：
  - `PATH` に無ければ、版を固定した `@taisukey/keifu-tui@0.17.0` を
    `npx` で取得し、その旨を stderr に出します。
  - 取得を拒否するには `HERDR_KEIFU_NO_FETCH=1` を設定して、
    自分で導入してください。

## 導入

```sh
herdr plugin install taisukey/herdr-keifu
herdr plugin list
```

- herdr プラグイン全般と同じく、導入前に `herdr-plugin.toml` を
  読んでください。
- この manifest は actions と panes の宣言だけです。
- build も startup も無く、導入時に何も実行されません。

## 使い方

「keifu lineage」ペインを開くか、`~/.config/herdr/config.toml` で
アクションにキーを割り当てます。

```toml
[[keys.command]]
key = "prefix+alt+k"
command = "taisukey.keifu-lineage.open"
```

ペイン内は keifu-tui のキーが効きます。

- 矢印で移動、Enter で根にし直します。
- `/` で検索、`?` でヘルプ、`q` で終了です。

## 現状

アダプタは6つ入り、1つの系譜へ統合されます。

| エージェント | 読む場所 | 備考 |
|---|---|---|
| Claude Code | `~/.claude/projects/` | セッションID、開始時刻、cwd |
| Opencode | `~/.local/share/opencode/opencode.db` の session 表 | Node >= 22.5（`node:sqlite`）が必要。古い Node では名前付きで飛ばします |
| Gemini（Antigravity CLI） | `~/.gemini/antigravity-cli/conversations/` | 実験的: ファイル名と日付だけ。中身は開きません。形式は1台で確認した物です |
| Codex CLI | `~/.codex/sessions/` の rollout ファイル | 冒頭の `session_meta` 行だけ |
| Copilot CLI | `~/.copilot/session-state/<id>/workspace.yaml` | id、cwd、created_at。セッション名は拾わず、保持もしません |
| Hermes | `~/.hermes/state.db` の sessions 表 | Node >= 22.5 が必要。ローカル、または SSH 経由のリモート断片（下記） |

### どのアダプタも拾う物

- 構造メタデータだけです。セッションID、開始時刻、プロジェクト、
  記録があれば親です。
- トランスクリプトは冒頭だけを走査して、その欄を拾います。
- 会話本文もタイトルも、保持も出力もしません。

### 上限と、壊れた記録

- 既定で、エージェントごとの直近50セッションです
  （`HERDR_KEIFU_LIMIT`）。
- 上限で系譜が欠ける時は、その旨を stderr に名前付きで出します。
  走査や取得の上限で欠ける時も同じです。
- 壊れたファイルや行は、名前付きで飛ばします。
- 開始時刻が1990〜2100の範囲外の記録は、壊れた物として扱います。
  - 1990年は、どのエージェントハーネスより前です。
  - 上限は、記録の秒・ミリ秒の取り違えを捕まえるためです。
- セッションが無ければ架空サンプルへ落ち、その旨を stderr に出します。

### 対象外の物

- Web エージェント（ChatGPT、ブラウザ版 Gemini）：
  - 記録は提供側にあり、自分のマシンにはありません。
  - 読める物が無いため、対象外です。
- 手元にセッション記録が無いハーネス（Pi、OpenClaw、Aider 等）：
  - 実物が現れるまで、アダプタを作りません。
  - 形式の推測はしません。

### 別マシンの Hermes（既定オフ）

- `HERDR_KEIFU_HERMES_SSH` に ssh のホスト名を設定すると、
  ペインはこう動きます。
  - そのマシンから系譜の断片を取りに行きます。
  - ローカルの系譜へ統合します。
  - 終了時に断片を削除します。
- 相手のマシンには、このプラグインを `~/herdr-keifu` に置いて
  おく必要があります。
  - コマンドは `HERDR_KEIFU_HERMES_REMOTE_CMD` で上書きできます。
  - 断片は相手側で `node bin/gen-sessions.mjs --only hermes` が、
    構造メタデータだけで作ります。
- 日付は断片の `meta.day0` で揃えます。
- 取得に失敗したら名前付きで飛ばし、ペインはローカルの系譜で開きます。
- 変数を設定しなければ、外への接続は一切しません。

取得時の ssh の安全策です。

- ホスト名の解決（HostName / User / IdentityFile）には、
  自分の ssh 設定が効きます。
- コマンドを実行する設定は、取得時に明示的に無効化します。
  - ProxyCommand / ProxyJump、LocalCommand、転送系を切ります。
  - 設定の1行が、断片取得をローカルコマンド実行に変える事は
    ありません。
- ホスト鍵は通常どおり `known_hosts` で確認します。
- 未知・変更時は BatchMode のため問い合わせず、名前付きで
  取得を失敗させます。

### 往復

向きは2つです。

- `stats` アクションが系譜へ質問して、答えを出します。
- ペインは、選んだノードをファイルで返します。

選択返しは、keifu-tui 0.13.0 以上が入っておれば効きます。

- ペインを `q` で閉じると、選択ノードが JSON 1行で書かれます。
  `{"schema":1,"selected":"<id>","node":{...}}`、権限600です。
- 置き場所はプラグイン config ディレクトリの、インスタンス別
  `selected.<nonce>.json` です。
  - 並行ペイン同士で、上書きし合う事はありません。
- 起動時に、既存の対象ファイルは削除されます。
  - ファイルが無い事が「まだ選択なし」の合図です。
  - SIGKILL の後でも、古い選択は生き残りません。
- Ctrl-C は `{"schema":1,"selected":null}` を明示的に書きます。
  - 古い選択を、新しい物と誤読させません。
- 置き場所は `HERDR_KEIFU_SELECT_OUT` で決められます。
  環境変数でも、プラグイン config ファイルでも構いません。
  - 1つのパスへ固定できます。
  - `off` で無効化できます。
- `selected` アクションは、最新の選択ファイルを検証して出します。
  - 無い場合・キャンセルの場合・不正な場合も、名前付きで知らせます。

版についての注意です。

- npx の版固定は 0.17.0 なので、その経路では選択返しが効きます。
- 導入済みの古い keifu-tui では、ペインは選択返し無しで開き、
  その旨を stderr へ出します。
- 詳細は [docs/roundtrip.md](docs/roundtrip.md) に書きました。

## データ

- すべて自分のマシンの中に留まります。どこへもアップロードされません。
- 系譜 JSON は権限600の一時ファイルに書かれます。
  - ペイン終了時に削除されます。
  - 取得したリモート断片も同様です。
- ネットワークアクセスは、次の2つだけです。
  - 任意の版固定 `npx` 取得です。
  - `HERDR_KEIFU_HERMES_SSH` を設定した時だけの、自分のマシンへの
    ssh 断片取得です。

### 設定

- 環境変数が優先です。
- 未設定の分は、プラグインの設定ファイルから読めます。
  `$(herdr plugin config-dir taisukey.keifu-lineage)/config`
- 設定ファイルは `KEY=VALUE` 形式です。

```ini
HERDR_KEIFU_HERMES_SSH=mx
```

- 白名簿で解析するだけで、実行はしません。
- `HERDR_KEIFU_HERMES_REMOTE_CMD` はコマンドなので、環境変数のみです。

### 堅牢化の要点

入力と出力です。

- 入力には上限があります。
  - トランスクリプトは冒頭だけ走査し、走査件数にも上限があります。
  - 断片の大きさ、ノード・辺の数、ネスト深さに上限があります。
  - 日付と時刻の範囲にも上限があります。
- 出力文字列は、文字の白名簿を通します。
  文字・結合文字・数字・句読点・記号・空白だけです。
  - 細工した id やラベルで、ターミナルへエスケープを注入できません。
- 自己辺と循環を作る辺は、名前付きで落とします。
- 出力順は決定的です。同じ入力なら、同じ JSON になります。

SQLite についてです。

- `-wal` ごと私用の一時ディレクトリへコピーして、そこで開きます。
  理由は2つです。
  - その場で読み取り専用に開くと、`-shm`/`-wal` が生まれます。
  - `node:sqlite` の backup API も、その場開きが前提です。
- コピー中に WAL が動いたら、再試行します。
  - 忙しいままなら、名前付きで stderr に出します。
  - 最近のセッションが静かに消える形を残しません。
- コピーは `PRAGMA quick_check` を通す必要があります。

一時ファイルと ssh です。

- 一時ファイルは `mktemp` の権限600です。
- ssh 取得には、次の備えがあります。
  - ホスト検証（オプション注入の拒否）です。
  - BatchMode です。
  - プロキシ・ローカルコマンドと転送の無効化です。
  - 20秒の見張りと、8 MiB の上限です。

## herdr 無しで試す

```sh
node bin/gen-sessions.mjs > /tmp/lineage.json
npx -y @taisukey/keifu-tui@0.17.0 /tmp/lineage.json --print
node tests/conformance.mjs
```

## やらない事

- build / startup フック無し。導入時に何も実行されません。
- 会話本文もタイトルも保持も出力もしません。構造メタデータのみです。
- エージェントへの書き戻し無しです。
- 任意の版固定取得と、明示設定時の ssh 断片取得以外の
  ネットワーク呼び出し無しです。
- 画面の運転はしません。系譜を見せるだけで、セッションを
  操作しません。

## 一家

文法は1つ、役割ごとにレンダラーを分けます。

- [keifu](https://github.com/taisukey/keifu) — ブラウザの 2D、読むため
- [keifu-3d](https://github.com/taisukey/keifu-3d) — 3D、眺めるため
- [keifu-tui](https://github.com/taisukey/keifu-tui) — ターミナル、シェルから確認するため
- [keifu-mcp](https://github.com/taisukey/keifu-mcp) — MCP、エージェントが系譜へ質問するため
- [keifu-balloon](https://github.com/taisukey/keifu-balloon) — 吹き出しの表現層、流すため
- [keifu-quicklook](https://github.com/taisukey/keifu-quicklook) — Finder の Quick Look、ひと目で見るため
- herdr-keifu — herdr プラグイン、ペインでセッションの系譜を見る（[マーケットプレイス](https://herdr.dev/tui/plugins/)）（この repo）
- [ohgi](https://github.com/taisukey/ohgi) — 同じ木のサンバースト／icicle 表示
- [holon](https://github.com/taisukey/holon) — どの部分も全体になれる木の探索
- [chatmap](https://github.com/taisukey/chatmap) — チャットのスレッドを地図にするスキル
- 文法そのもの：[keifu 文法 1](https://taisukey.github.io/keifu/grammar.ja.md) — 言葉での仕様。JSON Schema と適合の案内もここから辿れます。
- 変換器：[変換器の型](https://taisukey.github.io/keifu/converters.ja.md) — 一家の変換器が守る約束と、それを測るペアフィクスチャ。


MIT。[LICENSE](LICENSE) を参照してください。English: [README.md](README.md)。

保守は [Studio Tico](https://studiotico.com/) が行っています。
