/** The PNG's longest side at most: within every major browser's canvas limit. */
export const PNG_MAX_SIDE = 8192;

/** The scale that keeps both sides within PNG_MAX_SIDE, never above 1. */
export function pngScale(width: number, height: number): number {
  return Math.min(1, PNG_MAX_SIDE / width, PNG_MAX_SIDE / height);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    // The error says nothing of the image: it holds model data. [NFR-001]
    img.onerror = () => reject(new Error("The image failed to load"));
    img.src = url;
  });
}

/** The SVG document svg drawn on a canvas at pngScale, as a PNG. Rejects when the browser can't. */
export async function toPng(svg: string): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await loadImage(url);
    const scale = pngScale(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.floor(img.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas context");
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("The canvas gave no PNG");
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}
