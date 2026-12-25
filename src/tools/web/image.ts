/** Image conversion through a canvas. Re-encoding also drops EXIF metadata. */
export type ImageFormat = 'webp' | 'jpeg' | 'png'
export interface ImageResult {
  blob: Blob
  width: number
  height: number
}

export function fitWithin(w: number, h: number, max: number): [number, number] {
  const k = max > 0 ? Math.min(1, max / Math.max(w, h)) : 1
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

export const outputName = (name: string, format: ImageFormat) => `${name.replace(/\.[^.]+$/, '')}.${format === 'jpeg' ? 'jpg' : format}`

export async function convertImage(url: string, o: { format: ImageFormat; quality: number; max: number }): Promise<ImageResult> {
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch (e) {
    throw new Error('Your browser can’t open this image. It may be damaged, or a format such as HEIC that only some browsers read.', { cause: e })
  }
  // An SVG without a size reports 0 in some browsers.
  const [width, height] = fitWithin(img.naturalWidth || 512, img.naturalHeight || 512, o.max)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This image is too large for your browser. Choose a smaller size.')
  if (o.format === 'jpeg') {
    // JPEG has no transparency; without this, clear areas turn black.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, width, height)
  const type = `image/${o.format}`
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, o.quality))
  canvas.width = 0
  if (!blob) throw new Error('This image is too large for your browser. Choose a smaller size.')
  if (blob.type !== type) throw new Error(`This browser can’t write ${o.format.toUpperCase()} files. Choose another format.`)
  return { blob, width, height }
}
