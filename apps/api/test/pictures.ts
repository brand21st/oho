import sharp from 'sharp'

/** A picture made for a test. `gps` adds a place, as phones do. */
export function picture(
  width: number,
  height: number,
  options: { orientation?: number; gps?: boolean; type?: 'jpeg' | 'png' | 'webp' } = {},
): Promise<Buffer> {
  let image = sharp({ create: { width, height, channels: 3, background: '#2a7' } })
  if (options.gps) {
    image = image.withExif({
      IFD0: { Make: 'Phone' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '11/1 36/1 0/1' },
    })
  }
  if (options.orientation) image = image.withMetadata({ orientation: options.orientation })
  return image.toFormat(options.type ?? 'jpeg').toBuffer()
}
