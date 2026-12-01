import * as React from "react";
import { ElementIcon } from "@/components/ui/element-icon";

const processedPortraitCache = new Map<string, string>();

/**
 * Removes a baked-in uniform rectangular background using edge-connected BFS flood-fill
 * with soft anti-aliased edge feathering. If the image already has transparency, returns
 * the original src untouched.
 */
export function removeBakedBackgroundFromImageData(imageData: ImageData): {
  modified: boolean;
  imageData: ImageData;
} {
  const { width, height, data } = imageData;
  if (width < 4 || height < 4) return { modified: false, imageData };

  // 1. Check if the portrait already has real transparency along its borders
  const sampleCoords: Array<[number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
    [Math.floor(width / 2), 0],
    [0, Math.floor(height / 2)],
    [width - 1, Math.floor(height / 2)],
  ];

  let transparentSamples = 0;
  for (const [x, y] of sampleCoords) {
    const a = data[(y * width + x) * 4 + 3];
    if (a < 245) transparentSamples++;
  }
  if (transparentSamples >= 2) {
    return { modified: false, imageData };
  }

  // 2. Estimate background RGB from the 4 corners
  const corners: Array<[number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const [x, y] of corners) {
    const idx = (y * width + x) * 4;
    sumR += data[idx];
    sumG += data[idx + 1];
    sumB += data[idx + 2];
  }
  const bgR = sumR / 4;
  const bgG = sumG / 4;
  const bgB = sumB / 4;

  // Ensure corners are reasonably consistent (uniform baked background)
  const colorDist = (r: number, g: number, b: number) =>
    Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);

  let matchingCorners = 0;
  for (const [x, y] of corners) {
    const idx = (y * width + x) * 4;
    if (colorDist(data[idx], data[idx + 1], data[idx + 2]) <= 32) {
      matchingCorners++;
    }
  }
  if (matchingCorners < 3) {
    return { modified: false, imageData };
  }

  // 3. Edge-connected BFS flood-fill to mark only outer background pixels
  const HARD_THRESHOLD = 28;
  const SOFT_THRESHOLD = 62;
  const visited = new Uint8Array(width * height);
  const removed = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const enqueueIfBg = (x: number, y: number) => {
    const p = y * width + x;
    if (visited[p]) return;
    const idx = p * 4;
    const dist = colorDist(data[idx], data[idx + 1], data[idx + 2]);
    if (dist <= HARD_THRESHOLD) {
      visited[p] = 1;
      removed[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;

    if (x > 0) enqueueIfBg(x - 1, y);
    if (x < width - 1) enqueueIfBg(x + 1, y);
    if (y > 0) enqueueIfBg(x, y - 1);
    if (y < height - 1) enqueueIfBg(x, y + 1);
  }

  if (tail === 0) {
    return { modified: false, imageData };
  }

  // 4. Clear background pixels & apply smooth anti-aliased feathering on immediate neighbors
  for (let p = 0; p < width * height; p++) {
    if (removed[p]) {
      data[p * 4 + 3] = 0;
    }
  }

  // Soften 1px fringe pixels directly adjacent to removed background
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (removed[p]) continue;
      const touchesRemoved =
        removed[p - 1] ||
        removed[p + 1] ||
        removed[p - width] ||
        removed[p + width];
      if (!touchesRemoved) continue;

      const idx = p * 4;
      const dist = colorDist(data[idx], data[idx + 1], data[idx + 2]);
      if (dist < SOFT_THRESHOLD) {
        const factor = Math.max(
          0,
          Math.min(1, (dist - HARD_THRESHOLD) / (SOFT_THRESHOLD - HARD_THRESHOLD))
        );
        data[idx + 3] = Math.round(data[idx + 3] * factor);
      }
    }
  }

  return { modified: true, imageData };
}

export interface ModalCharacterPortraitProps {
  src?: string;
  sourceUrl?: string;
  name: string;
  element: string;
}

/**
 * Character Details modal portrait renderer:
 * - Sized ~12.5% smaller (max-h-[210px] vs previous 240px) while remaining centered and prominent.
 * - Preserves transparency for already-transparent portraits.
 * - Removes baked-in solid backgrounds via edge-connected flood-fill so only the character cutout remains.
 */
export function ModalCharacterPortrait({
  src,
  sourceUrl,
  name,
  element,
}: ModalCharacterPortraitProps) {
  const [displaySrc, setDisplaySrc] = React.useState<string | undefined>(
    src ? processedPortraitCache.get(src) ?? src : undefined
  );
  const [hasError, setHasError] = React.useState(false);

  React.useEffect(() => {
    setHasError(false);
    if (!src) {
      setDisplaySrc(undefined);
      return;
    }

    const cached = processedPortraitCache.get(src);
    if (cached) {
      setDisplaySrc(cached);
      return;
    }

    setDisplaySrc(src);

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx || canvas.width === 0 || canvas.height === 0) return;

        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = removeBakedBackgroundFromImageData(imgData);

        if (result.modified) {
          ctx.putImageData(result.imageData, 0, 0);
          const cutoutUrl = canvas.toDataURL("image/png");
          processedPortraitCache.set(src, cutoutUrl);
          if (!cancelled) setDisplaySrc(cutoutUrl);
        } else {
          processedPortraitCache.set(src, src);
        }
      } catch {
        // Fallback to original src if canvas readback is unavailable
      }
    };
    img.onerror = () => {
      if (!cancelled) setHasError(true);
    };
    img.src = src;

    return () => {
      cancelled = true;
    };
  }, [src]);

  return (
    <div className="relative rounded-xl border border-[#D7B66D]/30 bg-gradient-to-b from-[#1C3154]/45 via-[#101B35]/65 to-[#0b1426]/80 px-4 py-3 flex flex-col items-center justify-center min-h-[196px] overflow-hidden">
      {displaySrc && !hasError ? (
        <>
          <div className="w-full flex items-center justify-center">
            <img
              src={displaySrc}
              alt={`${name} Portrait`}
              loading="lazy"
              decoding="async"
              onError={() => setHasError(true)}
              className="w-auto max-w-[88%] max-h-[210px] object-contain mx-auto select-none drop-shadow-[0_6px_16px_rgba(0,0,0,0.55)]"
            />
          </div>
          {sourceUrl && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 text-[10px] text-muted-foreground/75 hover:text-[#F2D38A] transition-colors"
            >
              Portrait via Genshin Impact Wiki
            </a>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center py-8 gap-2 text-muted-foreground">
          <ElementIcon element={element} size="md" showBg />
          <span className="text-xs font-medium">{name}</span>
        </div>
      )}
    </div>
  );
}
