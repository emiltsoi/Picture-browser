import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { readExifMetadata } from '../../electron/exif.js'

describe('readExifMetadata', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pb-exif-test-'))
  })

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  it('reads EXIF fields and ICC profile from a real JPEG', async () => {
    const filePath = path.join(tempDir, 'photo-exif.jpg')
    await sharp({
      create: { width: 400, height: 200, channels: 3, background: { r: 120, g: 140, b: 160 } },
    })
      .jpeg()
      .withMetadata({
        orientation: 6,
        icc: 'p3',
        exif: {
          IFD0: {
            Make: 'Canon',
            Model: 'Canon EOS R5',
          },
          IFD2: {
            LensModel: 'RF50mm F1.2 L USM',
            FocalLength: '50/1',
            FocalLengthIn35mmFilm: '50',
            FNumber: '28/10',
            ExposureTime: '1/500',
            ISOSpeedRatings: '400',
            ExposureBiasValue: '-1/3',
            DateTimeOriginal: '2024:06:15 12:30:45',
            ColorSpace: '65535',
          },
        },
      })
      .toFile(filePath)

    const result = await readExifMetadata(filePath)

    expect(result).not.toBeNull()
    expect(result?.make).toBe('Canon')
    expect(result?.model).toBe('EOS R5')
    expect(result?.lens).toBe('RF50mm F1.2 L USM')
    expect(result?.focalLength).toBe(50)
    expect(result?.focalLength35mm).toBe(50)
    expect(result?.aperture).toBeCloseTo(2.8, 5)
    expect(result?.shutterSpeed).toBeCloseTo(0.002, 6)
    expect(result?.iso).toBe(400)
    expect(result?.exposureBias).toBeCloseTo(-1 / 3, 4)
    expect(result?.dateTaken).toMatch(/^2024-06-15T/)
    expect(result?.orientation).toBe(6)
    // ICC ProfileDescription is preferred over numeric ColorSpace (65535).
    expect(result?.colorSpace).toBeTruthy()
    expect(result?.colorSpace).not.toBe('Uncalibrated')
  })

  it('returns null for a PNG without EXIF or ICC metadata', async () => {
    const filePath = path.join(tempDir, 'plain.png')
    await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 20, g: 40, b: 60 } },
    })
      .png()
      .toFile(filePath)

    await expect(readExifMetadata(filePath)).resolves.toBeNull()
  })

  it('returns null for a missing file', async () => {
    const missingPath = path.join(tempDir, 'does-not-exist.jpg')

    await expect(readExifMetadata(missingPath)).resolves.toBeNull()
  })

  it('returns null when no meaningful EXIF fields are populated', async () => {
    const filePath = path.join(tempDir, 'orientation-only.jpg')
    const buf = await sharp({
      create: { width: 100, height: 50, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .jpeg()
      .toBuffer()
    await fs.writeFile(filePath, buf)

    await expect(readExifMetadata(filePath)).resolves.toBeNull()
  })
})
