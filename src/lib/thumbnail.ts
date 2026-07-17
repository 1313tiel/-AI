import { loadImage } from './images'
import type { CanvasScene } from '../types'

const WIDTH = 640
const HEIGHT = 360

export async function createSceneThumbnail(scene: CanvasScene): Promise<string | null> {
  const layers = scene.layers.filter((layer) => layer.visible && layer.opacity > 0 && layer.width > 0 && layer.height > 0)
  if (!layers.length) return null

  const left = Math.min(...layers.map((layer) => layer.x))
  const top = Math.min(...layers.map((layer) => layer.y))
  const right = Math.max(...layers.map((layer) => layer.x + layer.width))
  const bottom = Math.max(...layers.map((layer) => layer.y + layer.height))
  const scale = Math.min((WIDTH - 48) / Math.max(1, right - left), (HEIGHT - 48) / Math.max(1, bottom - top))
  const offsetX = (WIDTH - (right - left) * scale) / 2 - left * scale
  const offsetY = (HEIGHT - (bottom - top) * scale) / 2 - top * scale
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#050506'
  context.fillRect(0, 0, WIDTH, HEIGHT)
  context.fillStyle = 'rgba(255,255,255,.13)'
  for (let y = 8; y < HEIGHT; y += 16) for (let x = 8; x < WIDTH; x += 16) context.fillRect(x, y, 1, 1)

  for (const layer of layers) {
    try {
      const image = await loadImage(layer.src)
      context.globalAlpha = layer.opacity
      context.drawImage(image, offsetX + layer.x * scale, offsetY + layer.y * scale, layer.width * scale, layer.height * scale)
    } catch {
      // 单张图片无法读取时继续合成其他可见图层。
    }
  }
  context.globalAlpha = 1
  try {
    return canvas.toDataURL('image/jpeg', .78)
  } catch {
    return null
  }
}
