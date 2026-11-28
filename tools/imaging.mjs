// Zero-dependency image helpers for proof artifacts.
// The simulator framebuffer stores black pixels as transparent green chroma;
// flattening composites alpha over black so screenshots stay legible in
// browsers, viewers and video pipelines without requiring ImageMagick.
import { deflateSync, inflateSync } from 'node:zlib'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length)
  return out
}

// Decode an 8-bit PNG (color types 6 RGBA and 2 RGB) into raw RGBA pixels.
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a png')
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  const bitDepth = buf[24]
  const colorType = buf[25]
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) throw new Error(`unsupported png bitDepth=${bitDepth} colorType=${colorType}`)
  const idat = []
  let o = 8
  while (o < buf.length) {
    const len = buf.readUInt32BE(o)
    const type = buf.slice(o + 4, o + 8).toString('ascii')
    if (type === 'IDAT') idat.push(buf.slice(o + 8, o + 8 + len))
    if (type === 'IEND') break
    o += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const bpp = colorType === 6 ? 4 : 3
  const stride = width * bpp
  const out = Buffer.alloc(width * height * 4)
  let prev = Buffer.alloc(stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const recon = Buffer.alloc(stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? recon[x - bpp] : 0
      const b = prev[x]
      const c = x >= bpp ? prev[x - bpp] : 0
      let v = line[x]
      if (filter === 1) v = (v + a) & 0xff
      else if (filter === 2) v = (v + b) & 0xff
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 0xff
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff
      } else if (filter !== 0) throw new Error(`unsupported png filter ${filter}`)
      recon[x] = v
    }
    for (let x = 0; x < width; x++) {
      const s = x * bpp
      const d = (y * width + x) * 4
      out[d] = recon[s]
      out[d + 1] = recon[s + 1]
      out[d + 2] = recon[s + 2]
      out[d + 3] = bpp === 4 ? recon[s + 3] : 255
    }
    prev = recon
  }
  return { width, height, data: out }
}

export function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Composite RGBA pixels over black and return opaque RGBA.
export function flattenOverBlack(data) {
  const out = Buffer.from(data)
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3]
    out[i] = Math.round((out[i] * a) / 255)
    out[i + 1] = Math.round((out[i + 1] * a) / 255)
    out[i + 2] = Math.round((out[i + 2] * a) / 255)
    out[i + 3] = 255
  }
  return out
}

export function flattenPngBuffer(buf) {
  const { width, height, data } = decodePng(buf)
  return encodePng(width, height, flattenOverBlack(data))
}

// GIF89a encoder using a uniform 6x6x6 color cube palette (216 entries,
// padded to 256). Lens screenshots are green-on-black with anti-aliasing,
// which the cube reproduces faithfully.
function cubeIndex(r, g, b) {
  const ri = Math.min(5, Math.floor((r * 6) / 256))
  const gi = Math.min(5, Math.floor((g * 6) / 256))
  const bi = Math.min(5, Math.floor((b * 6) / 256))
  return 16 + 36 * ri + 6 * gi + bi
}

function lzwEncode(indices, minCodeSize) {
  const clear = 1 << minCodeSize
  const end = clear + 1
  const bytes = []
  let bitbuf = 0
  let bitcount = 0
  const emit = (code, size) => {
    bitbuf |= code << bitcount
    bitcount += size
    while (bitcount >= 8) {
      bytes.push(bitbuf & 0xff)
      bitbuf >>>= 8
      bitcount -= 8
    }
  }
  let codeSize = minCodeSize + 1
  let dict
  const resetDict = () => {
    dict = new Map()
    for (let i = 0; i < clear; i++) dict.set(String(i), i)
    dict.size // no-op clarity
  }
  let nextCode
  resetDict()
  nextCode = end + 1
  emit(clear, codeSize)
  let prefix = String(indices[0])
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]
    const joined = prefix + ',' + k
    if (dict.has(joined)) {
      prefix = joined
    } else {
      emit(dict.get(prefix), codeSize)
      dict.set(joined, nextCode++)
      if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++
      if (nextCode >= 4096) {
        emit(clear, codeSize)
        resetDict()
        nextCode = end + 1
        codeSize = minCodeSize + 1
      }
      prefix = String(k)
    }
  }
  emit(dict.get(prefix), codeSize)
  emit(end, codeSize)
  if (bitcount > 0) bytes.push(bitbuf & 0xff)
  return Buffer.from(bytes)
}

// frames: array of RGBA buffers (opaque), delayCs in centiseconds.
export function encodeGif(width, height, frames, delayCs = 70) {
  const palette = Buffer.alloc(256 * 3)
  for (let n = 0; n < 216; n++) {
    const idx = 16 + n
    palette[idx * 3] = Math.floor(n / 36) * 51
    palette[idx * 3 + 1] = (Math.floor(n / 6) % 6) * 51
    palette[idx * 3 + 2] = (n % 6) * 51
  }
  const parts = [Buffer.from('GIF89a', 'ascii')]
  const lsd = Buffer.alloc(7)
  lsd.writeUInt16LE(width, 0)
  lsd.writeUInt16LE(height, 2)
  lsd[4] = 0xf7 // global color table, 256 entries
  parts.push(lsd, palette)
  // NETSCAPE looping extension
  parts.push(Buffer.from([0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0', 'ascii'), 0x03, 0x01, 0x00, 0x00, 0x00]))
  for (const rgba of frames) {
    parts.push(Buffer.from([0x21, 0xf9, 0x04, 0x00, delayCs & 0xff, (delayCs >> 8) & 0xff, 0x00, 0x00]))
    const desc = Buffer.alloc(10)
    desc[0] = 0x2c
    desc.writeUInt16LE(0, 1)
    desc.writeUInt16LE(0, 3)
    desc.writeUInt16LE(width, 5)
    desc.writeUInt16LE(height, 7)
    desc[9] = 0x00
    parts.push(desc)
    const indices = Buffer.alloc(width * height)
    for (let i = 0; i < width * height; i++) {
      indices[i] = cubeIndex(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])
    }
    const compressed = lzwEncode(indices, 8)
    parts.push(Buffer.from([0x08]))
    for (let o = 0; o < compressed.length; o += 255) {
      const slice = compressed.subarray(o, Math.min(o + 255, compressed.length))
      parts.push(Buffer.from([slice.length]), slice)
    }
    parts.push(Buffer.from([0x00]))
  }
  parts.push(Buffer.from([0x3b]))
  return Buffer.concat(parts)
}
