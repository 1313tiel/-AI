import type { CanvasLayer, SelectionRect } from '../types'

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
}

export async function sourceToBlob(source: string): Promise<Blob> {
  const response = await fetch(source)
  if (!response.ok) throw new Error('无法读取所选图片')
  return response.blob()
}

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    let retried = false
    if (!source.startsWith('data:') && !source.startsWith('blob:')) image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => {
      if (!retried && !source.startsWith('data:') && !source.startsWith('blob:')) {
        retried = true
        image.removeAttribute('crossorigin')
        image.src = source
        return
      }
      reject(new Error('图片加载失败'))
    }
    image.src = source
  })
}

export async function normalizeSource(source: string): Promise<string> {
  if (source.startsWith('data:')) return source
  try {
    return await fileToDataUrl(await sourceToBlob(source))
  } catch {
    return source
  }
}

export async function createBlankImage(width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  context.fillStyle = '#f4f4f1'
  context.fillRect(0, 0, width, height)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('无法创建画布')), 'image/png'))
}

export interface SolidBackgroundRemovalOptions {
  color: { r: number; g: number; b: number }
  tolerance: number
  smoothness: number
  decontaminate: number
  edgeShift: number
  feather: number
  invert: boolean
  samples?: Array<{ x: number; y: number }>
  protectedPoints?: Array<{ x: number; y: number }>
  maxDimension?: number
}

export async function sampleImageColor(source: string, normalizedX: number, normalizedY: number): Promise<{ r: number; g: number; b: number }> {
  const image = await loadImage(source)
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0)
  const x = Math.max(0, Math.min(canvas.width - 1, Math.floor(normalizedX * canvas.width)))
  const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(normalizedY * canvas.height)))
  const pixel = context.getImageData(x, y, 1, 1).data
  return { r: pixel[0], g: pixel[1], b: pixel[2] }
}

export async function removeSolidBackground(source: string, options: SolidBackgroundRemovalOptions): Promise<string> {
  const image = await loadImage(source)
  const naturalWidth = image.naturalWidth
  const naturalHeight = image.naturalHeight
  const limit = options.maxDimension ?? Math.max(naturalWidth, naturalHeight)
  const scale = Math.min(1, limit / Math.max(naturalWidth, naturalHeight))
  const width = Math.max(1, Math.round(naturalWidth * scale))
  const height = Math.max(1, Math.round(naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0, width, height)
  const pixels = context.getImageData(0, 0, width, height)
  const total = width * height
  const { r: targetR, g: targetG, b: targetB } = options.color
  const threshold = Math.max(0, Math.max(0, Math.min(100, options.tolerance)) / 100 * 441.67 + options.edgeShift * 1.8)
  const transition = Math.max(1, Math.max(0, options.smoothness) * .9 + Math.max(0, options.feather) * 3)
  const spill = Math.max(0, Math.min(100, options.decontaminate)) / 100
  const targetDominant = targetG >= targetR && targetG >= targetB ? 1 : targetR >= targetB ? 0 : 2
  const sampleColors = (options.samples ?? []).map((point) => {
    const x = Math.max(0, Math.min(width - 1, Math.floor(point.x * width)))
    const y = Math.max(0, Math.min(height - 1, Math.floor(point.y * height)))
    const offset = (y * width + x) * 4
    return { r: pixels.data[offset], g: pixels.data[offset + 1], b: pixels.data[offset + 2] }
  })
  const targetColors = sampleColors.length ? sampleColors : [options.color]
  const distanceToTarget = (pixelIndex: number) => {
    const offset = pixelIndex * 4
    let nearest = Number.POSITIVE_INFINITY
    for (const target of targetColors) {
      const distance = Math.sqrt((pixels.data[offset] - target.r) ** 2 + (pixels.data[offset + 1] - target.g) ** 2 + (pixels.data[offset + 2] - target.b) ** 2)
      if (distance < nearest) nearest = distance
    }
    return nearest
  }
  const queue = new Int32Array(total)
  const protectedMask = new Uint8Array(total)
  const backgroundMask = new Uint8Array(total)
  const pointToIndex = (point: { x: number; y: number }) => {
    const x = Math.max(0, Math.min(width - 1, Math.floor(point.x * width)))
    const y = Math.max(0, Math.min(height - 1, Math.floor(point.y * height)))
    return y * width + x
  }
  const enqueueNeighbors = (current: number, visit: (next: number) => void) => {
    const x = current % width
    const y = Math.floor(current / width)
    if (x > 0) visit(current - 1)
    if (x < width - 1) visit(current + 1)
    if (y > 0) visit(current - width)
    if (y < height - 1) visit(current + width)
  }

  for (const point of options.protectedPoints ?? []) {
    const seed = pointToIndex(point)
    if (protectedMask[seed]) continue
    const seedOffset = seed * 4
    const seedR = pixels.data[seedOffset]
    const seedG = pixels.data[seedOffset + 1]
    const seedB = pixels.data[seedOffset + 2]
    const protectTolerance = Math.max(20, threshold * .7 + options.smoothness * .35)
    let head = 0
    let tail = 0
    queue[tail++] = seed
    protectedMask[seed] = 1
    while (head < tail) {
      const current = queue[head++]
      enqueueNeighbors(current, (next) => {
        if (protectedMask[next] || pixels.data[next * 4 + 3] < 8) return
        const offset = next * 4
        const distance = Math.sqrt((pixels.data[offset] - seedR) ** 2 + (pixels.data[offset + 1] - seedG) ** 2 + (pixels.data[offset + 2] - seedB) ** 2)
        if (distance > protectTolerance) return
        protectedMask[next] = 1
        queue[tail++] = next
      })
    }
  }

  let head = 0
  let tail = 0
  const trySeed = (index: number) => {
    if (backgroundMask[index] || protectedMask[index] || pixels.data[index * 4 + 3] < 8 || distanceToTarget(index) > threshold + transition) return
    backgroundMask[index] = 1
    queue[tail++] = index
  }
  for (let x = 0; x < width; x += 1) { trySeed(x); trySeed((height - 1) * width + x) }
  for (let y = 1; y < height - 1; y += 1) { trySeed(y * width); trySeed(y * width + width - 1) }
  for (const point of options.samples ?? []) trySeed(pointToIndex(point))
  while (head < tail) {
    const current = queue[head++]
    enqueueNeighbors(current, (next) => {
      if (backgroundMask[next] || protectedMask[next] || pixels.data[next * 4 + 3] < 8 || distanceToTarget(next) > threshold + transition) return
      backgroundMask[next] = 1
      queue[tail++] = next
    })
  }

  for (let pixelIndex = 0; pixelIndex < total; pixelIndex += 1) {
    const index = pixelIndex * 4
    const r = pixels.data[index]
    const g = pixels.data[index + 1]
    const b = pixels.data[index + 2]
    const distance = distanceToTarget(pixelIndex)
    let keep = backgroundMask[pixelIndex] ? Math.max(0, Math.min(1, (distance - threshold) / transition)) : 1
    if (options.invert) keep = 1 - keep
    pixels.data[index + 3] = Math.round(pixels.data[index + 3] * keep)

    if (spill > 0 && keep > 0 && keep < 1 && !options.invert) {
      const strength = spill * (1 - keep)
      if (targetDominant === 1) pixels.data[index + 1] = Math.round(g * (1 - strength) + Math.max(r, b) * strength)
      else if (targetDominant === 0) pixels.data[index] = Math.round(r * (1 - strength) + Math.max(g, b) * strength)
      else pixels.data[index + 2] = Math.round(b * (1 - strength) + Math.max(r, g) * strength)
    }
  }
  context.putImageData(pixels, 0, 0)
  return canvas.toDataURL('image/png')
}

export async function cropLayer(layer: CanvasLayer, rect: SelectionRect): Promise<{ src: string; width: number; height: number; x: number; y: number }> {
  const image = await loadImage(layer.src)
  const left = Math.max(layer.x, rect.x)
  const top = Math.max(layer.y, rect.y)
  const right = Math.min(layer.x + layer.width, rect.x + rect.width)
  const bottom = Math.min(layer.y + layer.height, rect.y + rect.height)
  if (right - left < 4 || bottom - top < 4) throw new Error('选区需要落在图片范围内')

  const ratioX = image.naturalWidth / layer.width
  const ratioY = image.naturalHeight / layer.height
  const sx = (left - layer.x) * ratioX
  const sy = (top - layer.y) * ratioY
  const sw = (right - left) * ratioX
  const sh = (bottom - top) * ratioY
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sw))
  canvas.height = Math.max(1, Math.round(sh))
  canvas.getContext('2d')!.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return { src: canvas.toDataURL('image/png'), width: right - left, height: bottom - top, x: left, y: top }
}

export async function splitTransparentComponents(source: string): Promise<Array<{ src: string; width: number; height: number; offsetX: number; offsetY: number }>> {
  const image = await loadImage(source)
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
  const { width, height } = canvas
  const total = width * height
  const visited = new Uint8Array(total)
  const queue = new Int32Array(total)
  const components: Array<{ minX: number; minY: number; maxX: number; maxY: number; count: number }> = []
  const isSolid = (index: number) => pixels.data[index * 4 + 3] > 32

  for (let index = 0; index < total; index += 1) {
    if (visited[index] || !isSolid(index)) continue
    let head = 0
    let tail = 0
    queue[tail++] = index
    visited[index] = 1
    let minX = width
    let minY = height
    let maxX = 0
    let maxY = 0
    let count = 0
    while (head < tail) {
      const current = queue[head++]
      const x = current % width
      const y = Math.floor(current / width)
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      count += 1
      const neighbors = [current - 1, current + 1, current - width, current + width]
      for (const next of neighbors) {
        if (next < 0 || next >= total || visited[next]) continue
        const nx = next % width
        const ny = Math.floor(next / width)
        if (Math.abs(nx - x) + Math.abs(ny - y) !== 1 || !isSolid(next)) continue
        visited[next] = 1
        queue[tail++] = next
      }
    }
    if (count >= Math.max(120, total * 0.00025)) components.push({ minX, minY, maxX, maxY, count })
  }

  components.sort((a, b) => b.count - a.count)
  const useful = components.slice(0, 24)
  if (useful.length <= 1) return [{ src: canvas.toDataURL('image/png'), width, height, offsetX: 0, offsetY: 0 }]
  return useful.map((component) => {
    const pad = 2
    const x = Math.max(0, component.minX - pad)
    const y = Math.max(0, component.minY - pad)
    const w = Math.min(width - x, component.maxX - component.minX + 1 + pad * 2)
    const h = Math.min(height - y, component.maxY - component.minY + 1 + pad * 2)
    const piece = document.createElement('canvas')
    piece.width = w
    piece.height = h
    piece.getContext('2d')!.drawImage(canvas, x, y, w, h, 0, 0, w, h)
    return { src: piece.toDataURL('image/png'), width: w, height: h, offsetX: x, offsetY: y }
  })
}
