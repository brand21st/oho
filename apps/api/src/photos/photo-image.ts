import sharp from 'sharp'

const MAX_PIXELS = 50_000_000
const MAX_SIDE = 2400

/** Something is wrong with the photo itself, so trying again cannot help. */
export class PhotoProblem extends Error {
  override readonly name = 'PhotoProblem'
  constructor(readonly reason: 'unreadable' | 'too_large') {
    super(`The photo is ${reason}`)
  }
}

/**
 * Turns a photo upright, shrinks it and saves it as WebP. The copy has no place, camera or other
 * details, because sharp leaves those out unless asked to keep them.
 */
export async function cleanPhoto(
  input: Buffer,
): Promise<{ body: Buffer; width: number; height: number }> {
  try {
    // Only the header is read here, so the size is known before any memory is used for pixels.
    const { format, width, height } = await sharp(input, { limitInputPixels: false }).metadata()
    if (!['jpeg', 'png', 'webp'].includes(format)) throw new PhotoProblem('unreadable')
    if (width * height > MAX_PIXELS) throw new PhotoProblem('too_large')
    // Phones often save photos with small faults; only broken ones are refused.
    const { data, info } = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer({ resolveWithObject: true })
    return { body: data, width: info.width, height: info.height }
  } catch (error) {
    throw error instanceof PhotoProblem ? error : new PhotoProblem('unreadable')
  }
}
