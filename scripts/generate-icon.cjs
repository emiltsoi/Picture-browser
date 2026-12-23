#!/usr/bin/env node
// Generates build/icon.ico (256x256 PNG-in-ICO) with no native deps —
// draws the pixels, encodes a PNG with zlib, and wraps it in the ICO
// container format (PNG-in-ICO is valid since Vista).
//
// Design: rounded-square deep-slate tile, a light picture-frame glyph
// with two mountains and a sun — the classic "image viewer" silhouette.
const zlib = require('node:zlib')
const fs = require('node:fs')
const path = require('node:path')

const SIZE = 256
const pixels = Buffer.alloc(SIZE * SIZE * 4)

function setPixel(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return
  const i = (y * SIZE + x) * 4
  // Alpha-composite over existing content
  const srcA = a / 255
  const dstA = pixels[i + 3] / 255
  const outA = srcA + dstA * (1 - srcA)
  if (outA === 0) return
  pixels[i] = Math.round((r * srcA + pixels[i] * dstA * (1 - srcA)) / outA)
  pixels[i + 1] = Math.round((g * srcA + pixels[i + 1] * dstA * (1 - srcA)) / outA)
  pixels[i + 2] = Math.round((b * srcA + pixels[i + 2] * dstA * (1 - srcA)) / outA)
  pixels[i + 3] = Math.round(outA * 255)
}

function fillCircle(cx, cy, radius, r, g, b, a) {
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      const d = Math.hypot(x - cx, y - cy)
      if (d <= radius) {
        // Soft edge over the outermost pixel for cheap antialiasing
        const edge = Math.min(1, radius - d)
        setPixel(x, y, r, g, b, Math.round(a * Math.min(1, edge + 0.5)))
      }
    }
  }
}

function fillTriangle(x1, y1, x2, y2, x3, y3, r, g, b, a) {
  const minX = Math.floor(Math.min(x1, x2, x3))
  const maxX = Math.ceil(Math.max(x1, x2, x3))
  const minY = Math.floor(Math.min(y1, y2, y3))
  const maxY = Math.ceil(Math.max(y1, y2, y3))
  const sign = (px, py, ax, ay, bx, by) => (px - bx) * (ay - by) - (ax - bx) * (py - by)
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d1 = sign(x, y, x1, y1, x2, y2)
      const d2 = sign(x, y, x2, y2, x3, y3)
      const d3 = sign(x, y, x3, y3, x1, y1)
      const hasNeg = d1 < 0 || d2 < 0 || d3 < 0
      const hasPos = d1 > 0 || d2 > 0 || d3 > 0
      if (!(hasNeg && hasPos)) {
        setPixel(x, y, r, g, b, a)
      }
    }
  }
}

function fillRoundedRect(x0, y0, w, h, radius, r, g, b, a) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      // Distance to the nearest corner-center for rounded corners
      const cx = Math.max(x0 + radius, Math.min(x, x0 + w - radius))
      const cy = Math.max(y0 + radius, Math.min(y, y0 + h - radius))
      if (Math.hypot(x - cx, y - cy) <= radius) {
        setPixel(x, y, r, g, b, a)
      }
    }
  }
}

// --- the artwork ---
// Background tile: deep slate blue, rounded corners
fillRoundedRect(8, 8, SIZE - 16, SIZE - 16, 48, 38, 54, 84, 255)

// Picture frame: white border card, slightly inset
fillRoundedRect(56, 66, 144, 124, 10, 238, 240, 245, 255)

// Sky inside the frame: soft blue
fillRoundedRect(66, 76, 124, 104, 4, 96, 150, 210, 255)

// Sun
fillCircle(108, 106, 14, 255, 214, 110, 255)

// Mountains: far (lighter) then near (darker), overlapping
fillTriangle(78, 170, 122, 108, 158, 170, 70, 120, 160, 255)
fillTriangle(108, 170, 152, 118, 192, 170, 45, 85, 130, 255)

// Ground strip at frame bottom to clean the mountain bases
fillRoundedRect(66, 168, 124, 12, 4, 45, 85, 130, 255)

// --- PNG encoding ---
function crc32(buf) {
  let table = crc32.table
  if (!table) {
    table = crc32.table = new Int32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c
    }
  }
  let c = ~0
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePng(size, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type RGBA
  // Filter bytes: one zero byte per scanline, then the raw pixels
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const idat = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])
}

// --- ICO container ---
function wrapIco(png) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type: icon
  header.writeUInt16LE(1, 4) // count
  const entry = Buffer.alloc(16)
  entry[0] = 0 // width 256 encoded as 0
  entry[1] = 0 // height 256
  entry[2] = 0 // palette
  entry[3] = 0 // reserved
  entry.writeUInt16LE(1, 4) // planes
  entry.writeUInt16LE(32, 6) // bpp
  entry.writeUInt32LE(png.length, 8)
  entry.writeUInt32LE(6 + 16, 12) // offset
  return Buffer.concat([header, entry, png])
}

const png = encodePng(SIZE, pixels)
const ico = wrapIco(png)
const outDir = path.join(__dirname, '..', 'build')
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'icon.ico'), ico)
fs.writeFileSync(path.join(outDir, 'icon.png'), png) // for inspection/linux
console.log(`icon written: ${ico.length} bytes`)
