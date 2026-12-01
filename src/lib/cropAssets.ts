import type { CroppedAssetResult, DesignAssetSpec } from '../types';

export interface ImageDimensions {
  width: number;
  height: number;
}

export function readImageFileDimensions(file: File): Promise<ImageDimensions> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(objectUrl);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image dimensions in the browser.'));
    };
    img.src = objectUrl;
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load screenshot image for asset cropping.'));
    img.src = src;
  });
}

/**
 * Crops extractable assets directly from the uploaded screenshot using HTML5 Canvas
 * and each asset's normalized 0..1000 bounding box from the Gemini DesignSpec.
 */
export async function cropDesignAssetsFromScreenshot(
  screenshotSrc: string,
  assets: DesignAssetSpec[]
): Promise<CroppedAssetResult[]> {
  if (assets.length === 0) return [];

  const img = await loadImage(screenshotSrc);
  const naturalWidth = img.naturalWidth;
  const naturalHeight = img.naturalHeight;

  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return assets.map((asset) => ({
      assetId: asset.id,
      status: asset.extractionStatus === 'extractable' ? 'failed' : 'placeholder',
      dataUrl: null,
      pixelBox: null,
      error: 'Screenshot dimensions were invalid.',
    }));
  }

  return assets.map((asset) => {
    if (asset.extractionStatus !== 'extractable') {
      return {
        assetId: asset.id,
        status: 'placeholder',
        dataUrl: null,
        pixelBox: null,
      };
    }

    const rawX = Math.round((asset.boundingBox.x / 1000) * naturalWidth);
    const rawY = Math.round((asset.boundingBox.y / 1000) * naturalHeight);
    const rawW = Math.round((asset.boundingBox.width / 1000) * naturalWidth);
    const rawH = Math.round((asset.boundingBox.height / 1000) * naturalHeight);

    const clampedX = Math.max(0, Math.min(rawX, naturalWidth - 1));
    const clampedY = Math.max(0, Math.min(rawY, naturalHeight - 1));
    const clampedW = Math.max(1, Math.min(rawW, naturalWidth - clampedX));
    const clampedH = Math.max(1, Math.min(rawH, naturalHeight - clampedY));

    if (clampedW < 4 || clampedH < 4) {
      return {
        assetId: asset.id,
        status: 'failed',
        dataUrl: null,
        pixelBox: { x: clampedX, y: clampedY, width: clampedW, height: clampedH },
        error: 'Bounding box is too small to extract cleanly.',
      };
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = clampedW;
      canvas.height = clampedH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return {
          assetId: asset.id,
          status: 'failed',
          dataUrl: null,
          pixelBox: { x: clampedX, y: clampedY, width: clampedW, height: clampedH },
          error: '2D canvas context unavailable.',
        };
      }

      ctx.drawImage(
        img,
        clampedX,
        clampedY,
        clampedW,
        clampedH,
        0,
        0,
        clampedW,
        clampedH
      );

      const dataUrl = canvas.toDataURL('image/png');
      return {
        assetId: asset.id,
        status: 'cropped',
        dataUrl,
        pixelBox: { x: clampedX, y: clampedY, width: clampedW, height: clampedH },
      };
    } catch (err) {
      return {
        assetId: asset.id,
        status: 'failed',
        dataUrl: null,
        pixelBox: { x: clampedX, y: clampedY, width: clampedW, height: clampedH },
        error: err instanceof Error ? err.message : 'Canvas cropping failed.',
      };
    }
  });
}
