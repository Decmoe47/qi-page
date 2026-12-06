import { t } from '../i18n'
import type { Asset } from './image'

export async function optimize(
  file: Blob,
  maxSide: number,
  maxPixels: number,
  quality: number,
): Promise<Asset> {
  const bitmap = await createImageBitmap(file)
  try {
    const { width, height } = bitmap
    const ratio = Math.min(
      1,
      maxSide / Math.max(width, height),
      Math.sqrt(maxPixels / (width * height)),
    )
    if (ratio === 1 && file.size < 450_000 && file.type === 'image/jpeg')
      return { data: file, width, height }
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * ratio)),
      Math.max(1, Math.round(height * ratio)),
    )
    try {
      const context = canvas.getContext('2d')
      if (!context) throw new Error(t('imageUnavailable'))
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const data = await canvas.convertToBlob({ type: 'image/webp', quality })
      return { data, width, height }
    } finally {
      canvas.width = canvas.height = 1
    }
  } finally {
    bitmap.close()
  }
}
