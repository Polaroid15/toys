/**
 * Умный кроп фоновой картинки варианта — без внешних зависимостей (canvas 2D).
 *
 * Как выбирается кадр: исходник вписывается «по меньшей стороне» (cover),
 * точка кадра берётся с максимальной «интересностью» — суммой градиентов
 * яркости (Sobel-lite) на даунскейле. Это удерживает в кадре то, что в
 * картинке действительно нарисовано (персонаж/логотип), а не пустой угол.
 * Точку можно задать вручную (клик по превью) — она перекрывает авто.
 */

export type FocusPoint = { x: number; y: number }; // 0..1 по каждой оси

/** Прочитать File в HTMLImageElement. */
export function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("не удалось прочитать картинку"));
    };
    img.src = url;
  });
}

/** Карта «интересности»: |Δ| яркости между соседними пикселями (Sobel-lite). */
function interestMap(img: HTMLImageElement, size = 64): { map: Float32Array; w: number; h: number } {
  const w = size;
  const h = Math.max(1, Math.round((size * img.naturalHeight) / img.naturalWidth));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4] ?? 0;
    const g = data[i * 4 + 1] ?? 0;
    const b = data[i * 4 + 2] ?? 0;
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
  const map = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = lum[i] ?? 0;
      const dx = Math.abs((lum[i + 1] ?? 0) - (lum[i - 1] ?? 0));
      const dy = Math.abs((lum[i + w] ?? 0) - (lum[i - w] ?? 0));
      map[i] = dx + dy;
    }
  }
  return { map, w, h };
}

/**
 * Авто-точка фокуса: скользящее окно кропа по карте интересности,
 * интегральное изображение для O(1) суммы по окну.
 */
export function autoFocus(img: HTMLImageElement, targetW: number, targetH: number): FocusPoint {
  const { map, w, h } = interestMap(img);
  // доля окна кропа по каждой оси (отношение сторон источника и цели)
  const srcRatio = img.naturalWidth / img.naturalHeight;
  const dstRatio = targetW / targetH;
  const fracW = srcRatio > dstRatio ? dstRatio / srcRatio : 1;
  const fracH = srcRatio > dstRatio ? 1 : srcRatio / dstRatio;
  const winPx = Math.max(1, Math.round(w * fracW));
  const winPy = Math.max(1, Math.round(h * fracH));

  // интегральное изображение
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      rowSum += map[y * w + x] ?? 0;
      integral[(y + 1) * (w + 1) + (x + 1)] = (integral[y * (w + 1) + (x + 1)] ?? 0) + rowSum;
    }
  }
  const areaSum = (x0: number, y0: number, x1: number, y1: number): number =>
    (integral[y1 * (w + 1) + x1] ?? 0) - (integral[y0 * (w + 1) + x1] ?? 0) -
    (integral[y1 * (w + 1) + x0] ?? 0) + (integral[y0 * (w + 1) + x0] ?? 0);

  let bestX = 0;
  let bestY = 0;
  let bestScore = -1;
  for (let y0 = 0; y0 + winPy <= h; y0++) {
    for (let x0 = 0; x0 + winPx <= w; x0++) {
      const score = areaSum(x0, y0, x0 + winPx, y0 + winPy);
      if (score > bestScore) {
        bestScore = score;
        bestX = x0;
        bestY = y0;
      }
    }
  }
  // центр найденного окна в долях 0..1
  return {
    x: Math.min(1, Math.max(0, (bestX + winPx / 2) / w)),
    y: Math.min(1, Math.max(0, (bestY + winPy / 2) / h)),
  };
}

/** Cover-кроп с точкой фокуса → canvas целевого размера. */
export function cropToCanvas(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  focus?: FocusPoint,
): HTMLCanvasElement {
  const srcRatio = img.naturalWidth / img.naturalHeight;
  const dstRatio = targetW / targetH;
  // окно в исходных пикселях: по меньшей стороне, максимум размера
  let winW: number;
  let winH: number;
  if (srcRatio > dstRatio) {
    winH = img.naturalHeight;
    winW = Math.round(winH * dstRatio);
  } else {
    winW = img.naturalWidth;
    winH = Math.round(winW / dstRatio);
  }
  const f = focus ?? { x: 0.5, y: 0.5 };
  const x = Math.round(Math.min(1, Math.max(0, f.x)) * (img.naturalWidth - winW));
  const y = Math.round(Math.min(1, Math.max(0, f.y)) * (img.naturalHeight - winH));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x, y, winW, winH, 0, 0, targetW, targetH);
  return canvas;
}

/** Полный путь: автофокус → холст. Ручной focus перекрывает авто. */
export function smartCrop(
  img: HTMLImageElement,
  targetW = 780,
  targetH = 1400,
  manualFocus?: FocusPoint,
): { canvas: HTMLCanvasElement; autoFocus: FocusPoint } {
  const auto = autoFocus(img, targetW, targetH);
  return { canvas: cropToCanvas(img, targetW, targetH, manualFocus ?? auto), autoFocus: auto };
}

/** JPEG base64 (data URL) для POST в админ-API. */
export function canvasToJpegBase64(canvas: HTMLCanvasElement, quality = 0.85): string {
  return canvas.toDataURL("image/jpeg", quality);
}
