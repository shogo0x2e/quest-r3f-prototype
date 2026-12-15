# quest-r3f-prototype

Meta Quest × React Three Fiber (WebXR) による、**Mac 完結・ビルド待ちゼロ**の MR/VR ラピッドプロトタイピング MVP です。

1つのパススルー MR シーン（`immersive-ar`）に、Quest で検証したい **3大インタラクション（Ray / Poke / Grab）** を最小構成でまとめています。URL パスで単体版とマルチユーザー共有版を切り替えられます：

- **`/` ・ `/v1`（デフォルト：単体 MVP）**: Ray / Poke / Grab のみ（WebSocket 接続ゼロ・完全ローカル動作）
- **`/v2`（マルチユーザー同期＋2点コロケーション）**: `/ws?room=<name>` によるリアルタイム共有・相手アバター表示・2点キャリブレーション対応（画面下の 2D HUD から 1 タップで `/v1` ⇔ `/v2` 切替可能）

## 実装されている 3 つのインタラクション

1. **Ray（遠距離操作 — `src/scene/RayPanel.tsx`）**
   - `@react-three/uikit` 製の Flexbox 空間パネルを、ハンドトラッキングのピンチ Ray またはコントローラー Ray（デスクトップではマウスクリック）で操作できます。
   - アクセントカラー切替（4色）、キューブサイズ切替（`S / M / L`）、キューブ位置リセット、Poke カウンター表示、さらに **Sync & Colocation** セクション（接続状態 / `Room` / `Peers` / `2-Point Align` / `Reset Align`）を備えています。
2. **Poke（近距離・直接押し込み — `src/scene/PokeButton.tsx`）**
   - 腕を伸ばして届く位置（`[-0.22, 1.05, -0.45]`）に傾けて配置した 3D ボタンを、人差し指の先で直接押し込めます。
   - 押し込みアニメーション・発光フィードバック・Web Audio API によるクリック効果音に加え、カウントがルーム内全ピアへリアルタイム同期されます。
3. **Grab（直接掴み・回転 — `src/scene/GrabbableCube.tsx`）**
   - `@react-three/handle` の `<Handle>` でラップしたキューブを、素手（ピンチ）またはコントローラー（グリップ）で掴んで自由な位置移動・回転ができます。
   - どの向きに回転しているか一目で分かるよう、前面インジケータと立体フレーム付きのパーツ構成にしています。他ピアが掴んでいる間はロック＆オーナーカラー発光で排他制御されます。
4. **マルチユーザー同期 & 2点コロケーション（`server/wsRelayPlugin.ts`, `src/scene/CalibrationRig.tsx`, `src/xr/persistentAnchor.ts`）**
   - Vite サーバーに組み込まれた同一オリジン WebSocket リレー（`/ws?room=<name>`）により、別サーバーなしで共有状態・キューブ姿勢・相手ヘッドセット/手アバターを同期します。
   - 2台の Quest で机の角など現実空間の2点（`P1`, `P2`）を順にタップすることで、同じ物理位置にオブジェクトと相手アバターが重なるよう座標系を合わせられます。
   - `/v2` では **WebXR Persistent Anchors**（`XRAnchor` + `localStorage`）に対応しており、同じ部屋で Quest を外して被り直した場合やブラウザを再読み込みした場合でもキャリブレーションを自動復元します（`Reset Align` で保存済みアンカーも削除されます）。

## 技術スタックと設計制約

- **スタック**: Vite + React 19 + TypeScript + `three` + `@react-three/fiber` + `@react-three/xr` + `@react-three/handle` + `@react-three/uikit`
- **厳守しているパフォーマンス / WebXR 制約**:
  - 空間 UI に `@react-three/drei` の `<Html>` を使わず、`@react-three/uikit` のみを使用（没入型 WebXR 内で確実に描画されるため）
  - `useFrame` 内で React の `setState` を呼ばない（`useRef` で Three.js オブジェクトを直接更新）
  - `useFrame` 内で `new THREE.Vector3()` / `new THREE.Color()` 等のオブジェクトを生成しない（GC によるフレーム落ち・VR 酔いを防止）

## セットアップ

```sh
npm install
```

## 3 つの動作確認ワークフロー

### 1. Mac 単体開発（ヘッドセット不要 / `iwer` エミュレータ）

Mac 上だけでロジックや UI を素早く確認するフローです。

```sh
npm run dev
```

1. Mac の Chrome で `http://localhost:5173` を開きます。
2. デスクトップ画面でそのままクリック / ドラッグ操作ができるほか、`@react-three/xr` 組み込みの `iwer`（Meta Quest 3 エミュレータ）が自動有効化され、`Enter AR (Passthrough)` / `Enter VR` から疑似 WebXR 空間で検証できます。

### 2. Meta Quest ケーブルレス実機確認（Cloudflare Quick Tunnel 分離構成）

Vite サーバーと `cloudflared` トンネルを **別ターミナルで分離起動** することで、コードを直して Vite を再起動しても `*.trycloudflare.com` の HTTPS URL が変わらず、Quest 側でリロードするだけで即座に再確認できます。

**ターミナル 1（トンネル — 起動したまま維持）:**
```sh
npm run tunnel
```
表示される `https://xxxx.trycloudflare.com` を確認します。

**ターミナル 2（Vite 開発サーバー）:**
```sh
npm run dev:tunnel
```

Quest のブラウザでターミナル 1 の `https://xxxx.trycloudflare.com` を開き、`Enter AR (Passthrough)` を押してパススルー MR を確認します。

> 自己署名証明書を使わないため、Quest ブラウザでの証明書警告スキップは不要です。

#### 1つの URL で 2 台の Quest を同期 + 2点コロケーションする手順（`/v2`）

追加のバックエンドサーバー起動は不要で、同じ `npm run tunnel` + `npm run dev:tunnel` の HTTPS URL に **`/v2`** を付けて 2 台の Quest で開くだけで同一ルームに接続されます（URL 末尾に `?room=任意の部屋名` を付けるとルームを分けられます。例: `https://xxxx.trycloudflare.com/v2?room=demo`、省略時は `default`）。`/` や `/v1` を開いた場合は単体 MVP モードになるため、画面下の 2D HUD の `v2 Shared (/v2)` リンクからも 1 タップで移動できます。

1. **接続**: 2台の Quest（または Quest + Mac Chrome）で `https://xxxx.trycloudflare.com/v2` を開き、`Enter AR (Passthrough)` を押します。RayPanel 右上のステータスが `Synced`、`Peers: 1` に変わります。
2. **机上の2点（P1 / P2）を決める**: 机の手前左角を **P1**、手前右角など 5cm 以上離れた点を **P2** として両者で共有します。
3. **2-Point Align を実行（各自の Quest で順番に）**:
   - RayPanel の **2-Point Align** を押します（誤タップ防止のため 0.5 秒の猶予後に有効になります）。
   - `Step 1/2: Touch P1 & pinch/trigger` が表示されたら、人差し指先（ハンドトラッキング時はピンチ、コントローラー時はトリガー）を **P1** に合わせて確定します。
   - `Step 2/2: Touch P2 & pinch/trigger` が表示されたら、同じように **P2** を確定します。
4. **コロケーション完了**: パネルが `Aligned (X.XXm · Anchored)`（非対応環境では `Aligned (X.XXm · Session)` / `Aligned (X.XXm)`）になり、机上に同じ空間座標で Button / Cube / Panel と相手のアバター（半透明バイザー＋手オーブ）が重なります。WebXR Persistent Anchor が有効な環境ではハンドルが `localStorage` に保存されるため、同じ部屋で HMD を外して被り直したりページをリロードして AR に再入室したりしても自動的に再アライメントされます。やり直す場合は **Reset Align** を押してください（保存済みアンカーもクリアされます）。

### 3. Meta Quest USB + ADB デバッグ

コンソールログやパフォーマンスを Mac Chrome DevTools で追いたい場合のフローです。

1. Mac と Meta Quest を USB-C ケーブルで接続します（Quest 側で USB デバッグを許可）。
2. Mac 側でローカル開発サーバーを起動します:
   ```sh
   npm run dev
   ```
3. 別ターミナルで ADB リバースポートフォワーディングを設定します:
   ```sh
   adb reverse tcp:5173 tcp:5173
   ```
4. Quest 側のブラウザで `http://localhost:5173` を開きます（`localhost` はセキュアコンテキスト扱いのため WebXR がそのまま動作します）。
5. Mac Chrome で `chrome://inspect/#devices` を開き、Quest のタブを `inspect` して DevTools でデバッグします。

## 検証コマンド

```sh
npm run typecheck
npm run build
npm test
```
