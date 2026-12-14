function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image for resizing'));
    };
    img.src = objectUrl;
  });
}

/**
 * Downscales oversized raster images (e.g. 8MP tablet camera photos) to fit
 * within `maxDimension × maxDimension` before upload so clients do not decode
 * huge GPU textures. Leaves SVGs and already-small images untouched.
 */
export async function downscaleImageFile(
  file: File,
  maxDimension = 512,
  quality = 0.85
): Promise<File> {
  const lowerName = file.name.toLowerCase();
  if (
    file.type === 'image/svg+xml' ||
    lowerName.endsWith('.svg') ||
    (file.type && !file.type.startsWith('image/'))
  ) {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  let imgEl: HTMLImageElement | null = null;

  try {
    let srcWidth = 0;
    let srcHeight = 0;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
    } else {
      imgEl = await loadImageElement(file);
      srcWidth = imgEl.naturalWidth;
      srcHeight = imgEl.naturalHeight;
    }

    if (srcWidth <= 0 || srcHeight <= 0) {
      return file;
    }

    if (srcWidth <= maxDimension && srcHeight <= maxDimension) {
      return file;
    }

    const scale = Math.min(maxDimension / srcWidth, maxDimension / srcHeight);
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    } else if (imgEl) {
      ctx.drawImage(imgEl, 0, 0, targetWidth, targetHeight);
    }

    const isPng = file.type === 'image/png' || lowerName.endsWith('.png');
    const outputType = isPng ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outputType, isPng ? undefined : quality)
    );
    if (!blob) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
    const ext = isPng ? 'png' : 'jpg';
    return new File([blob], `${baseName}.${ext}`, {
      type: outputType,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}
