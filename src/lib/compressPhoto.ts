const MAX_DIM = 512;
const TARGET_BYTES = 100_000;

function drawToCanvas(img: HTMLImageElement, width: number, height: number): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

function shrinkDimensions(width: number, height: number, maxDim: number): [number, number] {
  if (width > height && width > maxDim) {
    return [maxDim, Math.round((height / width) * maxDim)];
  }
  if (height > maxDim) {
    return [Math.round((width / height) * maxDim), maxDim];
  }
  return [width, height];
}

function dataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? Math.floor((dataUrl.length - commaIdx - 1) * 0.75) : dataUrl.length;
}

function compressImg(img: HTMLImageElement, width: number, height: number): string {
  let currentWidth = width;
  let currentHeight = height;
  let quality = 0.85;

  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = currentWidth;
    canvas.height = currentHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    ctx.drawImage(img, 0, 0, currentWidth, currentHeight);
    const result = canvas.toDataURL('image/jpeg', quality);
    if (dataUrlBytes(result) <= TARGET_BYTES) return result;

    // Reduce quality first, then dimensions
    if (quality > 0.5) {
      quality -= 0.1;
    } else {
      currentWidth = Math.round(currentWidth * 0.8);
      currentHeight = Math.round(currentHeight * 0.8);
      if (currentWidth < 32) break;
    }
  }

  // Last resort: smallest quality at smallest size
  const canvas = document.createElement('canvas');
  canvas.width = currentWidth;
  canvas.height = currentHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return drawToCanvas(img, width, height) ?? '';
  ctx.drawImage(img, 0, 0, currentWidth, currentHeight);
  return canvas.toDataURL('image/jpeg', 0.4);
}

export function compressPhoto(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const [w, h] = shrinkDimensions(img.width, img.height, MAX_DIM);
      resolve(compressImg(img, w, h));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export function compressFile(file: File): Promise<string> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const [w, h] = shrinkDimensions(img.width, img.height, MAX_DIM);
      resolve(compressImg(img, w, h));
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve('');
    };
    img.src = objectUrl;
  });
}
