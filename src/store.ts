import { create } from 'zustand'
import type {
  AiGeneratorItem,
  AiReference,
  AssetItem,
  BackgroundJob,
  CameraState,
  CanvasLayer,
  CanvasScene,
  LocalProject,
  ToolMode,
} from './types'

interface DocumentSnapshot {
  layers: CanvasLayer[]
  assets: AssetItem[]
  selectedId: string | null
}

interface FocusRequest {
  id: string
  token: number
}

interface EditorState {
  projectId: string | null
  projectName: string
  projectCreatedAt: number
  projectLastOpenedAt: number
  projectNotes: string
  projectThumbnail: string | null
  scenes: CanvasScene[]
  activeSceneId: string | null
  layers: CanvasLayer[]
  assets: AssetItem[]
  selectedId: string | null
  camera: CameraState
  tool: ToolMode
  leftOpen: boolean
  rightOpen: boolean
  rightTab: 'design' | 'notes' | 'ai'
  resourceOpen: boolean
  generators: AiGeneratorItem[]
  selectedGeneratorId: string | null
  generatorCreateToken: number
  aiPanelOpen: boolean
  backgroundJobs: BackgroundJob[]
  cutoutLayerId: string | null
  hydrated: boolean
  busyMessage: string | null
  toast: string | null
  history: DocumentSnapshot[]
  future: DocumentSnapshot[]
  focusRequest: FocusRequest | null
  restoreProject: (project: LocalProject) => void
  getProjectSnapshot: () => LocalProject | null
  setHydrated: (value: boolean) => void
  setProjectNotes: (notes: string) => void
  setProjectThumbnail: (thumbnail: string | null) => void
  addScene: () => string
  switchScene: (id: string) => void
  addLayer: (layer: CanvasLayer) => void
  addLayerInBackground: (layer: CanvasLayer) => void
  addLayerToScene: (sceneId: string, layer: CanvasLayer) => void
  removeLayer: (id: string) => void
  replaceLayerWithLayers: (id: string, layers: CanvasLayer[]) => void
  updateLayer: (id: string, patch: Partial<CanvasLayer>) => void
  selectLayer: (id: string | null) => void
  focusLayer: (id: string) => void
  moveLayer: (id: string, direction: 'up' | 'down') => void
  addAsset: (asset: AssetItem) => void
  undo: () => boolean
  redo: () => boolean
  setCamera: (camera: CameraState) => void
  setTool: (tool: ToolMode) => void
  toggleLeft: () => void
  openRight: (tab?: 'design' | 'notes' | 'ai') => void
  toggleRight: () => void
  setRightTab: (tab: 'design' | 'notes' | 'ai') => void
  setResourceOpen: (value: boolean) => void
  requestGenerator: () => void
  addGenerator: (generator: AiGeneratorItem) => void
  updateGenerator: (id: string, patch: Partial<Omit<AiGeneratorItem, 'id'>>) => void
  transformGenerator: (id: string, frame: AiGeneratorItem['frame']) => void
  removeGenerator: (id: string) => void
  selectGenerator: (id: string | null) => void
  setAiPanelOpen: (value: boolean) => void
  setGeneratorReferences: (id: string, updater: AiReference[] | ((references: AiReference[]) => AiReference[])) => void
  setBackgroundJobs: (updater: BackgroundJob[] | ((jobs: BackgroundJob[]) => BackgroundJob[])) => void
  openCutout: (layerId: string) => void
  closeCutout: () => void
  setBusy: (message: string | null) => void
  showToast: (message: string | null) => void
}

const HISTORY_LIMIT = 80
const EMPTY_CAMERA: CameraState = { x: 0, y: 0, scale: 1 }

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function snapshot(state: EditorState): DocumentSnapshot {
  return { layers: state.layers, assets: state.assets, selectedId: state.selectedId }
}

function withHistory(state: EditorState, patch: Partial<EditorState>): Partial<EditorState> {
  return {
    ...patch,
    history: [...state.history.slice(-(HISTORY_LIMIT - 1)), snapshot(state)],
    future: [],
  }
}

function syncActiveScene(state: EditorState): CanvasScene[] {
  return state.scenes.map((scene) => scene.id === state.activeSceneId
    ? { ...scene, layers: state.layers, camera: state.camera, generators: state.generators }
    : scene)
}

export const useEditorStore = create<EditorState>((set, get) => ({
  projectId: null,
  projectName: '',
  projectCreatedAt: 0,
  projectLastOpenedAt: 0,
  projectNotes: '',
  projectThumbnail: null,
  scenes: [],
  activeSceneId: null,
  layers: [],
  assets: [],
  selectedId: null,
  camera: EMPTY_CAMERA,
  tool: 'select',
  leftOpen: true,
  rightOpen: true,
  rightTab: 'ai',
  resourceOpen: false,
  generators: [],
  selectedGeneratorId: null,
  generatorCreateToken: 0,
  aiPanelOpen: false,
  backgroundJobs: [],
  cutoutLayerId: null,
  hydrated: false,
  busyMessage: null,
  toast: null,
  history: [],
  future: [],
  focusRequest: null,
  restoreProject: (project) => {
    const active = project.scenes.find((scene) => scene.id === project.activeSceneId) ?? project.scenes[0]
    set({
      projectId: project.id,
      projectName: project.name,
      projectCreatedAt: project.createdAt,
      projectLastOpenedAt: project.lastOpenedAt,
      projectNotes: project.notes ?? '',
      projectThumbnail: project.thumbnail ?? null,
      scenes: project.scenes,
      activeSceneId: active?.id ?? null,
      layers: active?.layers ?? [],
      assets: project.assets ?? [],
      camera: active?.camera ?? EMPTY_CAMERA,
      generators: active?.generators ?? [],
      selectedId: null,
      selectedGeneratorId: null,
      tool: 'select',
      aiPanelOpen: false,
      resourceOpen: false,
      backgroundJobs: [],
      cutoutLayerId: null,
      busyMessage: null,
      toast: null,
      history: [],
      future: [],
      focusRequest: null,
      hydrated: true,
    })
  },
  getProjectSnapshot: () => {
    const state = get()
    if (!state.projectId || !state.activeSceneId) return null
    return {
      id: state.projectId,
      name: state.projectName,
      createdAt: state.projectCreatedAt,
      updatedAt: Date.now(),
      lastOpenedAt: state.projectLastOpenedAt,
      activeSceneId: state.activeSceneId,
      assets: state.assets,
      notes: state.projectNotes,
      thumbnail: state.projectThumbnail,
      scenes: syncActiveScene(state),
    }
  },
  setHydrated: (hydrated) => set({ hydrated }),
  setProjectNotes: (projectNotes) => set({ projectNotes }),
  setProjectThumbnail: (projectThumbnail) => set({ projectThumbnail }),
  addScene: () => {
    const state = get()
    const nextNumber = state.scenes.reduce((max, scene) => {
      const match = /^Page\s+(\d+)$/i.exec(scene.name)
      return Math.max(max, match ? Number(match[1]) : 0)
    }, 0) + 1
    const id = makeId('scene')
    const scene: CanvasScene = { id, name: `Page ${nextNumber}`, layers: [], camera: EMPTY_CAMERA, generators: [] }
    set({
      scenes: [...syncActiveScene(state), scene],
      activeSceneId: id,
      layers: [],
      camera: EMPTY_CAMERA,
      generators: [],
      selectedId: null,
      selectedGeneratorId: null,
      tool: 'select',
      aiPanelOpen: false,
      resourceOpen: false,
      cutoutLayerId: null,
      busyMessage: null,
      history: [],
      future: [],
      focusRequest: null,
    })
    return id
  },
  switchScene: (id) => {
    const state = get()
    if (id === state.activeSceneId) return
    const scenes = syncActiveScene(state)
    const next = scenes.find((scene) => scene.id === id)
    if (!next) return
    set({
      scenes,
      activeSceneId: id,
      layers: next.layers,
      camera: next.camera,
      generators: next.generators,
      selectedId: null,
      selectedGeneratorId: null,
      tool: 'select',
      aiPanelOpen: false,
      resourceOpen: false,
      cutoutLayerId: null,
      busyMessage: null,
      history: [],
      future: [],
      focusRequest: null,
    })
  },
  addLayer: (layer) => set((state) => withHistory(state, { layers: [...state.layers, layer], selectedId: layer.id })),
  addLayerInBackground: (layer) => set((state) => withHistory(state, { layers: [...state.layers, layer] })),
  addLayerToScene: (sceneId, layer) => set((state) => {
    if (sceneId === state.activeSceneId) return withHistory(state, { layers: [...state.layers, layer] })
    return {
      scenes: state.scenes.map((scene) => scene.id === sceneId
        ? { ...scene, layers: [...scene.layers, layer] }
        : scene),
    }
  }),
  removeLayer: (id) => set((state) => {
    if (!state.layers.some((layer) => layer.id === id)) return state
    const layers = state.layers.filter((layer) => layer.id !== id)
    const selectedId = state.selectedId === id ? layers.at(-1)?.id ?? null : state.selectedId
    const generators = state.generators.map((generator) => ({
      ...generator,
      references: generator.references.filter((reference) => reference.layerId !== id),
    }))
    return withHistory(state, { layers, selectedId, generators })
  }),
  replaceLayerWithLayers: (id, replacements) => set((state) => {
    const index = state.layers.findIndex((layer) => layer.id === id)
    if (index < 0 || !replacements.length) return state
    const layers = [...state.layers.slice(0, index), ...replacements, ...state.layers.slice(index + 1)]
    return withHistory(state, { layers, selectedId: replacements[0].id })
  }),
  updateLayer: (id, patch) => set((state) => {
    if (!state.layers.some((layer) => layer.id === id)) return state
    return withHistory(state, { layers: state.layers.map((layer) => layer.id === id ? { ...layer, ...patch } : layer) })
  }),
  selectLayer: (selectedId) => set((state) => {
    const selected = state.layers.find((layer) => layer.id === selectedId)
    return selected?.aiPrompt ? { selectedId, rightOpen: true, rightTab: 'notes' } : { selectedId }
  }),
  focusLayer: (id) => set((state) => {
    const layer = state.layers.find((item) => item.id === id)
    return {
      selectedId: id,
      tool: 'select',
      rightOpen: layer?.aiPrompt ? true : state.rightOpen,
      rightTab: layer?.aiPrompt ? 'notes' : state.rightTab,
      focusRequest: { id, token: (state.focusRequest?.token ?? 0) + 1 },
    }
  }),
  moveLayer: (id, direction) => set((state) => {
    const index = state.layers.findIndex((layer) => layer.id === id)
    const target = direction === 'up' ? index + 1 : index - 1
    if (index < 0 || target < 0 || target >= state.layers.length) return state
    const layers = [...state.layers]
    ;[layers[index], layers[target]] = [layers[target], layers[index]]
    return withHistory(state, { layers })
  }),
  addAsset: (asset) => set((state) => withHistory(state, { assets: [...state.assets, asset] })),
  undo: () => {
    const state = get()
    const previous = state.history.at(-1)
    if (!previous) return false
    set({ ...previous, history: state.history.slice(0, -1), future: [snapshot(state), ...state.future].slice(0, HISTORY_LIMIT), tool: 'select' })
    return true
  },
  redo: () => {
    const state = get()
    const next = state.future[0]
    if (!next) return false
    set({ ...next, history: [...state.history.slice(-(HISTORY_LIMIT - 1)), snapshot(state)], future: state.future.slice(1), tool: 'select' })
    return true
  },
  setCamera: (camera) => set({ camera }),
  setTool: (tool) => set({ tool }),
  toggleLeft: () => set((state) => ({ leftOpen: !state.leftOpen })),
  openRight: (rightTab = 'ai') => set({ rightOpen: true, rightTab }),
  toggleRight: () => set((state) => ({ rightOpen: !state.rightOpen })),
  setRightTab: (rightTab) => set({ rightTab }),
  setResourceOpen: (resourceOpen) => set({ resourceOpen }),
  requestGenerator: () => set((state) => ({ generatorCreateToken: state.generatorCreateToken + 1, aiPanelOpen: false })),
  addGenerator: (generator) => set((state) => ({ generators: [...state.generators, generator], selectedGeneratorId: generator.id })),
  updateGenerator: (id, patch) => set((state) => ({ generators: state.generators.map((generator) => generator.id === id ? { ...generator, ...patch } : generator) })),
  transformGenerator: (id, frame) => set((state) => {
    const generator = state.generators.find((item) => item.id === id)
    if (!generator) return state
    const previous = generator.frame
    const scaleX = frame.width / Math.max(1, previous.width)
    const scaleY = frame.height / Math.max(1, previous.height)
    return {
      generators: state.generators.map((item) => item.id === id ? { ...item, frame } : item),
      layers: state.layers.map((layer) => layer.aiGeneratorId === id ? {
        ...layer,
        x: frame.x + (layer.x - previous.x) * scaleX,
        y: frame.y + (layer.y - previous.y) * scaleY,
        width: layer.width * scaleX,
        height: layer.height * scaleY,
      } : layer),
    }
  }),
  removeGenerator: (id) => set((state) => {
    const generators = state.generators.filter((generator) => generator.id !== id)
    return {
      generators,
      selectedGeneratorId: state.selectedGeneratorId === id ? generators.at(-1)?.id ?? null : state.selectedGeneratorId,
      aiPanelOpen: state.selectedGeneratorId === id ? false : state.aiPanelOpen,
    }
  }),
  selectGenerator: (selectedGeneratorId) => set({ selectedGeneratorId }),
  setAiPanelOpen: (aiPanelOpen) => set({ aiPanelOpen }),
  setGeneratorReferences: (id, updater) => set((state) => ({
    generators: state.generators.map((generator) => generator.id === id
      ? { ...generator, references: typeof updater === 'function' ? updater(generator.references) : updater }
      : generator),
  })),
  setBackgroundJobs: (updater) => set((state) => ({ backgroundJobs: typeof updater === 'function' ? updater(state.backgroundJobs) : updater })),
  openCutout: (cutoutLayerId) => set({ cutoutLayerId }),
  closeCutout: () => set({ cutoutLayerId: null }),
  setBusy: (busyMessage) => set({ busyMessage }),
  showToast: (toast) => set({ toast }),
}))
