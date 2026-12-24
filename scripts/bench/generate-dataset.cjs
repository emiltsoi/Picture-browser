// Generates a synthetic photo-album dataset for benchmarking: many large JPEGs
// with photo-like compressibility. Run with: npx electron scripts/bench/generate-dataset.cjs [count] [dir]
const { app, nativeImage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const WIDTH = 6000
const HEIGHT = 4000
const QUALITY = 85
// Noise amplitude: full-random bytes barely compress (unrealistic ~20MB files);
// scaling noise toward mid-gray yields photo-like JPEG sizes. Measured at this
// scale: ~9.8-10.4MB per 6000x4000 frame at q85 — heavier than the ~4-8MB the
// original design note claimed, so every bench measures a ~2.5x heavier album
// than the note described. Change the scale only if you regenerate the album.
const NOISE_SCALE = 0.35

async function main() {
  await app.whenReady()

  const count = Number(process.argv[2]) || 1000
  const outDir = process.argv[3] || path.join(__dirname, '..', '..', 'bench-data', 'album')
  fs.mkdirSync(outDir, { recursive: true })

  console.log(`Generating ${count} images at ${WIDTH}x${HEIGHT} into ${outDir}`)

  // One shared noise buffer, cheaply mutated per file so files differ.
  const pixels = crypto.randomBytes(WIDTH * HEIGHT * 4)
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = 128 + Math.round((pixels[i] - 128) * NOISE_SCALE)
  }

  const sizes = []
  const start = Date.now()

  for (let n = 0; n < count; n++) {
    // Mutate a slice so each file is unique but statistics stay identical.
    const offset = (n * 4096) % (pixels.length - 4096)
    for (let i = 0; i < 4096; i++) {
      pixels[offset + i] = (pixels[offset + i] + n) % 256
    }

    const image = nativeImage.createFromBitmap(Buffer.from(pixels), { width: WIDTH, height: HEIGHT })
    const jpeg = image.toJPEG(QUALITY)
    const filePath = path.join(outDir, `photo_${String(n).padStart(5, '0')}.jpg`)
    fs.writeFileSync(filePath, jpeg)
    if (n < 5 || n === count - 1) {
      sizes.push(jpeg.length)
    }

    if ((n + 1) % 100 === 0) {
      console.log(`  ${n + 1}/${count} (${((Date.now() - start) / 1000).toFixed(0)}s)`)
    }
  }

  const avgMb = (sizes.reduce((a, b) => a + b, 0) / sizes.length / 1024 / 1024).toFixed(2)
  console.log(`Done in ${((Date.now() - start) / 1000).toFixed(0)}s. Sample avg size: ${avgMb}MB`)

  app.exit(0)
}

main()
