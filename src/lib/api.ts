import type { AiConfig, ModelOption } from '../types'

export const IMAGE_EDIT_ENDPOINT = 'https://openai.5054399.com/bakics/v1/images/edits'
export const GEMINI_CHAT_ENDPOINT = 'https://openai.5054399.com/wangsu/v1/chat/completions'

export const MODEL_OPTIONS: ModelOption[] = [
  { id: 'gpt-image-2', label: 'iMage-2', shortLabel: 'iMage-2' },
  { id: 'gemini-3-pro-image', label: 'Gemini 3 Pro Image', shortLabel: 'Gemini 3 Pro' },
  { id: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image', shortLabel: 'Gemini 3.1 Flash' },
]

export const DEFAULT_ENDPOINTS: Record<string, string> = {
  'gpt-image-2': IMAGE_EDIT_ENDPOINT,
  'gemini-3-pro-image': GEMINI_CHAT_ENDPOINT,
  'gemini-3.1-flash-image': GEMINI_CHAT_ENDPOINT,
}

const CONFIG_KEY = 'muse-ai-config-v1'
const TTL = 24 * 60 * 60 * 1000

export function getEndpointForModel(config: AiConfig, model: string): string {
  return config.endpoints[model] || DEFAULT_ENDPOINTS[model] || IMAGE_EDIT_ENDPOINT
}

export function loadAiConfig(): AiConfig {
  const fallback: AiConfig = {
    apiKey: '',
    endpoints: { ...DEFAULT_ENDPOINTS },
    model: MODEL_OPTIONS[0].id,
    expiresAt: 0,
  }
  try {
    const raw = sessionStorage.getItem(CONFIG_KEY)
    if (!raw) return fallback
    const legacy = JSON.parse(raw) as Partial<AiConfig> & { endpoint?: string }
    if (!legacy.expiresAt || legacy.expiresAt < Date.now()) {
      sessionStorage.removeItem(CONFIG_KEY)
      return fallback
    }
    const endpoints = { ...DEFAULT_ENDPOINTS, ...(legacy.endpoints ?? {}) }
    if (legacy.endpoint && legacy.model) endpoints[legacy.model] = legacy.endpoint
    return { ...fallback, ...legacy, endpoints } as AiConfig
  } catch {
    return fallback
  }
}

export function saveAiConfig(config: Omit<AiConfig, 'expiresAt'>): AiConfig {
  const saved = { ...config, endpoints: { ...DEFAULT_ENDPOINTS, ...config.endpoints }, expiresAt: Date.now() + TTL }
  sessionStorage.setItem(CONFIG_KEY, JSON.stringify(saved))
  return saved
}

export function clearAiConfig(): void {
  sessionStorage.removeItem(CONFIG_KEY)
}

function asImageSource(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  if (value.startsWith('data:image/') || value.startsWith('http://') || value.startsWith('https://') || value.startsWith('blob:')) return value
  if (/^[A-Za-z0-9+/=\s]+$/.test(value) && value.replace(/\s/g, '').length > 256) return `data:image/png;base64,${value.replace(/\s/g, '')}`
  const markdown = value.match(/!\[[^\]]*\]\((data:image\/[^)]+|https?:\/\/[^)]+)\)/)
  if (markdown?.[1]) return markdown[1]
  const inline = value.match(/(data:image\/[a-zA-Z+.-]+;base64,[A-Za-z0-9+/=]+)/)
  return inline?.[1] ?? null
}

function parseImageObject(value: unknown): string | null {
  if (typeof value === 'string') return asImageSource(value)
  if (!value || typeof value !== 'object') return null
  const object = value as Record<string, unknown>
  const direct = object.b64_json ?? object.base64 ?? object.url ?? object.data
  const parsedDirect = asImageSource(direct)
  if (parsedDirect) return parsedDirect
  const imageUrl = object.image_url
  if (typeof imageUrl === 'string') return asImageSource(imageUrl)
  if (imageUrl && typeof imageUrl === 'object') return asImageSource((imageUrl as Record<string, unknown>).url)
  const inlineData = object.inline_data ?? object.inlineData
  if (inlineData && typeof inlineData === 'object') return asImageSource((inlineData as Record<string, unknown>).data)
  return null
}

function parseResultSource(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const value = payload as Record<string, unknown>
  for (const key of ['data', 'images', 'output']) {
    const items = value[key]
    if (Array.isArray(items)) {
      for (const item of items) {
        const parsed = parseImageObject(item)
        if (parsed) return parsed
      }
    }
  }
  const choices = Array.isArray(value.choices) ? value.choices : []
  for (const choice of choices) {
    if (!choice || typeof choice !== 'object') continue
    const message = (choice as Record<string, unknown>).message
    if (!message || typeof message !== 'object') continue
    const messageObject = message as Record<string, unknown>
    const images = Array.isArray(messageObject.images) ? messageObject.images : []
    for (const image of images) {
      const parsed = parseImageObject(image)
      if (parsed) return parsed
    }
    const content = messageObject.content
    if (Array.isArray(content)) {
      for (const part of content) {
        const parsed = parseImageObject(part)
        if (parsed) return parsed
      }
    } else {
      const parsed = parseImageObject(content)
      if (parsed) return parsed
    }
  }
  return parseImageObject(value)
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('无法读取输入图片'))
    reader.readAsDataURL(blob)
  })
}

export async function runImageEdit(options: {
  image: Blob | Blob[]
  prompt: string
  model: string
  apiKey: string
  endpoint: string
}): Promise<string> {
  if (!options.apiKey.trim()) throw new Error('请先在右侧 AI 设置中填写 API Key')
  const images = Array.isArray(options.image) ? options.image : [options.image]
  if (!images.length) throw new Error('请至少提供一张输入图片')
  const usesChat = options.endpoint.includes('/chat/completions') || options.model.startsWith('gemini-')
  let body: BodyInit
  let headers: HeadersInit = { Authorization: `Bearer ${options.apiKey.trim()}` }

  if (usesChat) {
    const imageUrls = await Promise.all(images.map(blobToDataUrl))
    headers = { ...headers, 'Content-Type': 'application/json' }
    body = JSON.stringify({
      model: options.model,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: options.prompt },
          ...imageUrls.map((url) => ({ type: 'image_url', image_url: { url } })),
        ],
      }],
      stream: false,
    })
  } else {
    const form = new FormData()
    form.append('model', options.model)
    form.append('prompt', options.prompt)
    images.forEach((image, index) => form.append('image', image, `canvas-input-${index + 1}.png`))
    form.append('n', '1')
    body = form
  }

  let response: Response
  try {
    response = await fetch(options.endpoint, { method: 'POST', headers, body })
  } catch (error) {
    throw new Error(error instanceof TypeError ? '无法连接接口，请检查地址、网络或接口跨域设置' : '接口连接失败')
  }

  const text = await response.text()
  let payload: unknown = null
  try { payload = text ? JSON.parse(text) : null } catch { payload = null }
  if (!response.ok) {
    const errorBody = payload as { error?: { message?: string } | string; message?: string } | null
    const detail = typeof errorBody?.error === 'string' ? errorBody.error : errorBody?.error?.message ?? errorBody?.message
    throw new Error(detail || `接口返回错误 ${response.status}`)
  }
  const source = parseResultSource(payload)
  if (!source) throw new Error('接口已响应，但没有找到图片数据；请确认该模型支持图片输出')
  return source
}
