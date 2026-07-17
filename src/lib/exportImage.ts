import type { CanvasLayer } from '../types'
import { loadImage, normalizeSource } from './images'

export type ExportFormat = 'png' | 'jpg' | 'webp' | 'svg'

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('浏览器无法生成该格式')), type, quality))
}

function trimAlpha(source: HTMLCanvasElement): HTMLCanvasElement {
  const context = source.getContext('2d', { willReadFrequently: true })!
  const pixels = context.getImageData(0, 0, source.width, source.height).data
  let minX = source.width
  let minY = source.height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      if (pixels[(y * source.width + x) * 4 + 3] === 0) continue
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }
  if (maxX < minX || maxY < minY || (minX === 0 && minY === 0 && maxX === source.width - 1 && maxY === source.height - 1)) return source
  const result = document.createElement('canvas')
  result.width = Math.max(1, maxX - minX + 1)
  result.height = Math.max(1, maxY - minY + 1)
  result.getContext('2d')!.drawImage(source, minX, minY, result.width, result.height, 0, 0, result.width, result.height)
  return result
}

export async function exportLayer(layer: CanvasLayer, options: { scale: number; format: ExportFormat; trim: boolean }): Promise<Blob> {
  const width = Math.max(1, Math.round(layer.width * options.scale))
  const height = Math.max(1, Math.round(layer.height * options.scale))
  if (options.format === 'svg') {
    const source = await normalizeSource(layer.src)
    const safeSource = source.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><image href="${safeSource}" width="${width}" height="${height}" opacity="${layer.opacity}" preserveAspectRatio="none"/></svg>`
    return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  }

  const image = await loadImage(layer.src)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  if (options.format === 'jpg') {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
  }
  context.globalAlpha = layer.opacity
  context.drawImage(image, 0, 0, width, height)
  const output = options.trim && options.format !== 'jpg' ? trimAlpha(canvas) : canvas
  const mime = options.format === 'jpg' ? 'image/jpeg' : options.format === 'webp' ? 'image/webp' : 'image/png'
  return canvasToBlob(output, mime, options.format === 'jpg' || options.format === 'webp' ? .94 : undefined)
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportFilename(layer: CanvasLayer, suffix: string, format: ExportFormat): string {
  const base = layer.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '-').trim() || 'image'
  return `${base}${suffix.trim()}-${Date.now().toString().slice(-6)}.${format}`
}
