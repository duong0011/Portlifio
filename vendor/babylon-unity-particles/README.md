# babylon-unity-particles

Hiệu ứng Particle System của Unity (lấy từ Particles Library) chạy và vẽ bằng Babylon.js, mô phỏng y như preview của
library (Luna 7.2 + Luna Particle Patch 1.7.1). Gói này lấy từ repo `babylon-PS-test`; `BUILD.txt` ghi commit đã build.

- Cần: `@babylonjs/core` 9.x (đã thử với 9.38.0), dự án TypeScript chạy bằng Vite (hoặc bundler khác hiểu
  `new URL(..., import.meta.url)` và import JSON).
- Mã nguồn là TypeScript, không phải bản build: bundler của dự án tự biên dịch. Đã chạy qua `tsc` với `strict`,
  `noUnusedLocals`, `isolatedModules`, `verbatimModuleSyntax` và `erasableSyntaxOnly`.
- Đã thử trên WebGL2.

## Cài vào dự án

1. Giải nén vào dự án, ví dụ `vendor/babylon-unity-particles/`.
2. Thêm vào `package.json` của dự án rồi chạy `npm install`:

   ```json
   "dependencies": {
     "babylon-unity-particles": "file:./vendor/babylon-unity-particles"
   }
   ```

   (Hoặc import thẳng `./vendor/babylon-unity-particles/src/index.ts`.)

## Xuất hiệu ứng từ Particles Library

Game không gọi API của library. Mỗi hiệu ứng được xuất ra một file JSON, texture để riêng trong `textures/`
(đặt tên theo nội dung, các hiệu ứng dùng chung). Chạy trên máy có API local của library (mặc định
`http://127.0.0.1:47821`):

```bash
PP_API_KEY_FILE=/Volumes/Volumes/UnityProject/ParticlePower/web/.cache/local-api-dev/local-api.credential node node_modules/babylon-unity-particles/tools/export-effects.mjs --out public/effects 850982d1fde2 c8824a5e15f6
```

- Nhiều hiệu ứng: `--list ids.txt` (mỗi dòng một psId, `#` là chú thích).
- Key: biến `PP_API_KEY`, hoặc file `PP_API_KEY_FILE` / `--key-file`. Địa chỉ API khác: `--api <url>`.
- Kết quả: `public/effects/<psId>.json`, `public/effects/textures/*`, và `public/effects/index.json` (psId → tên).
- Cảnh báo của API (ví dụ mesh không có trong DB) được in ra. Hệ thống nào thiếu thứ cần vẽ thì preview của library
  cũng không vẽ nó.

Xuất lại khi hiệu ứng trong library thay đổi hoặc khi cập nhật gói này.

## Dùng trong game

```ts
import { loadUnityEffect } from "babylon-unity-particles";

const effect = await loadUnityEffect("/effects/850982d1fde2.json", scene);
effect.root!.position.set(0, 1, 0);   // root là TransformNode gốc của prefab: gắn parent, di chuyển, xoay
// effect.root!.parent = someMesh;

// Hiệu ứng không lặp: dọn khi chạy xong
const obs = scene.onBeforeRenderObservable.add(() => {
    if (effect.finished) {
        scene.onBeforeRenderObservable.remove(obs);
        effect.dispose();
    }
});
```

`UnityEffect`:

| | |
|---|---|
| `restart()` | Chạy lại từ đầu (Play trên prefab) |
| `stop()` | Unity Stop: ngừng phát hạt mới, hạt đang sống chạy hết đời |
| `clear()` | Dừng và xoá hết hạt |
| `finished` | `true` khi không còn system nào phát hoặc còn hạt (hiệu ứng lặp chỉ xong sau `stop()`) |
| `alive` | Số hạt đang sống |
| `root` | `TransformNode` gốc của prefab |
| `systems` | Từng `UnityParticleSystem` (`ps`) theo thứ tự vẽ |
| `report` | Những gì không dựng được như preview (`status: "error"`) |
| `dispose()` | Huỷ system, material, texture và node |

- `loadUnityEffect(url, scene, { autoplay: false })`: dựng xong nhưng chưa chạy; gọi `restart()` khi cần.
- Mỗi lần gọi `loadUnityEffect` dựng một instance mới. File JSON chỉ tải một lần cho mỗi url; texture được Babylon cache.
  Khi dựng, hiệu ứng mô phỏng thử khoảng 2 giây để biết nó có hiện gì khi để nguyên như prefab không (preview của
  library cũng làm vậy). Hiệu ứng xuất hiện liên tục thì nên dựng sẵn vài instance rồi `restart()` lại, đừng dựng mới
  mỗi lần.
- Đồng hồ: mỗi system tự chạy theo thời gian frame của scene (`scene.getAnimationRatio()`), mỗi bước tối đa 1/3 s.
  Đổi tốc độ: `ps.updateSpeed` (và `ps.timeScale` như `Time.timeScale` của Unity) trên từng `effect.systems[i].ps`.
- Trọng lực và ánh sáng lấy theo scene preview của library (gravity `-8.16`, một directional light và SH ambient, trong
  `src/effect/preview-settings.js`), để hiệu ứng trông giống lúc duyệt trên library.

## Bỏ hệ thống cũ

1. Xuất các hiệu ứng game đang dùng bằng `export-effects.mjs` (psId lấy trên Particles Library).
2. Thay chỗ tạo hiệu ứng cũ bằng `loadUnityEffect(...)`, chỗ dừng / huỷ bằng `stop()` / `dispose()` như trên.
3. Xoá code và asset của hệ thống cũ (loader, shader, data hiệu ứng cũ) khi không còn chỗ nào import chúng.
4. Nếu dự án đang import từ barrel `@babylonjs/core`, không cần đổi: gói này dùng deep import
   (`@babylonjs/core/...`), cùng một bản Babylon trong `node_modules`.

## Dùng thẳng UnityParticleSystem

Cho settings tạo cách khác (không qua library):

```ts
import { UnityParticleSystem, UnityParticleSystemDataDefaults } from "babylon-unity-particles";

const data = UnityParticleSystemDataDefaults();
data.main.startLifetime = { mode: 0, scalar: 2, minScalar: 2 };
const ps = new UnityParticleSystem("sparks", data.main.maxParticles, scene, data);
ps.emitter = someNode;
ps.start();
```

## Thư mục

- `src/unity/`: `UnityParticleSystem`, mô phỏng, material, shader dịch từ Unity (từ `Babylon.js/.../Particles/Unity`).
- `src/shaders/`: shader GLSL của particle, đăng ký vào `ShaderStore` khi import.
- `src/effect/`: dựng hiệu ứng từ bundle pp-luna của library (dùng chung với trang review).
- `src/loadUnityEffect.ts`: đọc file đã xuất.
- `assets/`: texture built-in của Unity (Default-Particle, Default-ParticleSystem) như preview của library.
- `tools/export-effects.mjs`: xuất hiệu ứng từ API của library.

Gói được build bằng `node package/build.mjs` trong repo `babylon-PS-test`; sửa ở repo đó rồi build lại, đừng sửa bản
đã giải nén.
