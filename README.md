# quest-r3f-prototype

Meta Quest × React Three Fiber (WebXR) による、**Mac 完結・ビルド待ちゼロ**の MR/VR ラピッドプロトタイピング MVP です。

1つのパススルー MR シーン（`immersive-ar`）に、Quest で検証したい **3大インタラクション（Ray / Poke / Grab）** を最小構成でまとめています。

## 実装されている 3 つのインタラクション

1. **Ray（遠距離操作 — `src/scene/RayPanel.tsx`）**
   - `@react-three/uikit` 製の Flexbox 空間パネルを、ハンドトラッキングのピンチ Ray またはコントローラー Ray（デスクトップではマウスクリック）で操作できます。
   - アクセントカラー切替（4色）、キューブサイズ切替（`S / M / L`）、キューブ位置リセット、Poke カウンター表示を備えています。
2. **Poke（近距離・直接押し込み — `src/scene/PokeButton.tsx`）**
   - 腕を伸ばして届く位置（`[-0.22, 1.05, -0.45]`）に傾けて配置した 3D ボタンを、人差し指の先で直接押し込めます。
   - 押し込みアニメーション・発光フィードバック・Web Audio API によるクリック効果音で、物理反発がなくても心地よい手触りを実現しています。
3. **Grab（直接掴み・回転 — `src/scene/GrabbableCube.tsx`）**
   - `@react-three/handle` の `<Handle>` でラップしたキューブを、素手（ピンチ）またはコントローラー（グリップ）で掴んで自由な位置移動・回転ができます。
   - どの向きに回転しているか一目で分かるよう、前面インジケータと立体フレーム付きのパーツ構成にしています。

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
```
