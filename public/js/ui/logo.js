export const logoSize = 192;

async function matchesImageType(file) {
  if (!file.size || file.size > 5 * 1024 * 1024) return false;
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const starts = (...values) => values.every((value, i) => bytes[i] === value);
  switch (file.type) {
    case 'image/png':
      return /\.png$/i.test(file.name) && starts(137, 80, 78, 71, 13, 10, 26, 10);
    case 'image/jpeg':
      return /\.jpe?g$/i.test(file.name) && starts(255, 216, 255);
    case 'image/webp':
      return (
        /\.webp$/i.test(file.name) &&
        starts(82, 73, 70, 70) &&
        String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
      );
    default:
      return false;
  }
}

export async function prepareLogo(file) {
  if (!(await matchesImageType(file))) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 16000000) throw Error();
    const side = logoSize;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const scale = side / Math.max(bitmap.width, bitmap.height);
    const w = bitmap.width * scale,
      h = bitmap.height * scale;
    ctx.drawImage(bitmap, (side - w) / 2, (side - h) / 2, w, h);
    const pixels = ctx.getImageData(0, 0, side, side).data;
    let binary = '';
    for (let i = 0; i < pixels.length; i += 8192)
      binary += String.fromCharCode(...pixels.subarray(i, i + 8192));
    return { preview: canvas.toDataURL('image/png'), payload: { logoPixels: btoa(binary) } };
  } finally {
    bitmap.close();
  }
}
