// Shrinks an image in the browser before it is uploaded to Supabase Storage.
//
// Phone/camera photos are often 3-5 MB and several thousand pixels wide, but
// the store never shows an image bigger than ~800 CSS pixels. Every visitor
// downloads those bytes from Supabase, which is billed as egress — so images
// are scaled down (longest side 1600px) and re-encoded before upload.
//
// - JPEG stays JPEG (quality 0.85)
// - PNG / WebP become WebP (keeps transparency, far smaller than PNG)
// - Small images, unsupported types, and any failure return the original file
//   untouched, so an upload is never blocked by this step.
// - The result is only used if it is actually smaller than the original.

const MAX_SIDE = 1600
const QUALITY = 0.85
const SKIP_BELOW_BYTES = 250 * 1024

const EXT_BY_TYPE = { 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export async function optimizeImage(file) {
  try {
    if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return file

    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))

    if (scale === 1 && file.size <= SKIP_BELOW_BYTES) {
      bitmap.close?.()
      return file
    }

    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
    bitmap.close?.()

    const outType = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp'
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outType, QUALITY))

    // Some browsers silently fall back to PNG when they can't encode WebP.
    if (!blob || blob.type !== outType || blob.size >= file.size) return file

    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '')
    return new File([blob], `${baseName}.${EXT_BY_TYPE[outType]}`, { type: outType })
  } catch {
    return file
  }
}
