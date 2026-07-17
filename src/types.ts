export type ToolMode = 'select' | 'pan' | 'ai-paint' | 'free-extract' | 'manual-layer' | 'crop' | 'split'

export interface CanvasLayer {
  id: string
  name: string
  kind: 'image'
  src: string
  x: number
  y: number
  width: number
  height: number
  visible: boolean
  locked: boolean
  opacity: number
  createdAt: number
  aiPrompt?: string
  aiModel?: string
  aiGeneratorId?: string
}

export interface AssetItem {
  id: string
  name: string
  src: string
  width: number
  height: number
}

export interface CameraState {
  x: number
  y: number
  scale: number
}

export interface LegacyProjectSnapshot {
  layers: CanvasLayer[]
  assets: AssetItem[]
  camera: CameraState
}

export interface CanvasScene {
  id: string
  name: string
  layers: CanvasLayer[]
  camera: CameraState
  generators: AiGeneratorItem[]
}

export interface LocalProject {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  lastOpenedAt: number
  activeSceneId: string
  assets: AssetItem[]
  notes: string
  thumbnail: string | null
  scenes: CanvasScene[]
}

export interface ProjectSummary {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  lastOpenedAt: number
  thumbnail: string | null
  sceneCount: number
}

export interface AiConfig {
  apiKey: string
  endpoints: Record<string, string>
  model: string
  expiresAt: number
}

export interface ModelOption {
  id: string
  label: string
  shortLabel: string
}

export interface SelectionRect {
  x: number
  y: number
  width: number
  height: number
}

export interface AiReference {
  src: string
  layerId: string | null
  name: string
  width: number
  height: number
}

export interface AiGeneratorItem {
  id: string
  frame: SelectionRect
  references: AiReference[]
}

export interface BackgroundJob {
  id: string
  label: string
  status: 'working' | 'complete' | 'failed'
  detail: string
  layerId?: string
  anchor?: SelectionRect
  sceneId?: string
}
