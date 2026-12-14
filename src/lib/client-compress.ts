export interface CompressedResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Berkas bukan gambar yang valid."));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

function renderScaled(img: HTMLImageElement, maxDimension: number): HTMLCanvasElement | null {
  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

export async function compressImageFile(
  file: File,
  opts: { maxDimension?: number; targetBytes?: number } = {}
): Promise<CompressedResult> {
  const maxDimension = opts.maxDimension ?? 1080;
  const targetBytes = opts.targetBytes ?? 110 * 1024;
  const originalBytes = file.size;

  if (typeof document === "undefined") {
    return { file, originalBytes, compressedBytes: originalBytes };
  }

  const img = await loadImage(file);
  const canvas = renderScaled(img, maxDimension);
  if (!canvas) {
    return { file, originalBytes, compressedBytes: originalBytes };
  }

  let best = await canvasToBlob(canvas, 0.68);

  if (best && best.size > targetBytes) {
    const q2 = await canvasToBlob(canvas, 0.54);
    if (q2 && q2.size < best.size) best = q2;
  }

  if (best && best.size > targetBytes && maxDimension > 900) {
    const smallerCanvas = renderScaled(img, 900);
    if (smallerCanvas) {
      const q3 = await canvasToBlob(smallerCanvas, 0.52);
      if (q3 && q3.size < best.size) best = q3;
    }
  }

  if (best && best.size > targetBytes) {
    const q4 = await canvasToBlob(canvas, 0.44);
    if (q4 && q4.size < best.size) best = q4;
  }

  if (!best || best.size >= originalBytes) {
    return { file, originalBytes, compressedBytes: originalBytes };
  }

  const baseName = file.name.replace(/\.[^.]+$/, "");
  const compressedFile = new File([best], `${baseName}.jpg`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
  return {
    file: compressedFile,
    originalBytes,
    compressedBytes: compressedFile.size,
  };
}
