import { join } from 'node:path'
import type { NextConfig } from 'next'

const config: NextConfig = {
  // The repository root, so Next does not pick another lockfile further up the disk.
  turbopack: { root: join(import.meta.dirname, '../..') },
  images: { formats: ['image/avif', 'image/webp'], deviceSizes: [400, 640, 828, 1200, 1600] },
  poweredByHeader: false,
}
export default config
