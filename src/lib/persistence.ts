import { get, set } from 'idb-keyval'
import type { CanvasLayer, CanvasScene, LegacyProjectSnapshot, LocalProject, ProjectSummary } from '../types'

const LEGACY_PROJECT_KEY = 'muse-canvas-project-v1'
const PROJECT_INDEX_KEY = 'muse-project-index-v1'
const PROJECT_KEY_PREFIX = 'muse-project-v2:'

function makeProjectId(): string {
  return `project_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function makeScene(name = 'Page 1'): CanvasScene {
  return {
    id: `scene_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    layers: [],
    camera: { x: 0, y: 0, scale: 1 },
    generators: [],
  }
}

function toSummary(project: LocalProject): ProjectSummary {
  return {
    id: project.id,
    name: project.name,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    lastOpenedAt: project.lastOpenedAt,
    thumbnail: project.thumbnail,
    sceneCount: project.scenes.length,
  }
}

export function makeBlankProject(name: string): LocalProject {
  const now = Date.now()
  const scene = makeScene()
  return {
    id: makeProjectId(),
    name: name.trim() || '未命名项目',
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    activeSceneId: scene.id,
    assets: [],
    notes: '',
    thumbnail: null,
    scenes: [scene],
  }
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const index = (await get<ProjectSummary[]>(PROJECT_INDEX_KEY)) ?? []
  return [...index].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)
}

export async function loadLocalProject(id: string): Promise<LocalProject | null> {
  return (await get<LocalProject>(`${PROJECT_KEY_PREFIX}${id}`)) ?? null
}

export async function saveLocalProject(project: LocalProject): Promise<void> {
  await set(`${PROJECT_KEY_PREFIX}${project.id}`, project)
  const index = (await get<ProjectSummary[]>(PROJECT_INDEX_KEY)) ?? []
  const summary = toSummary(project)
  const next = [summary, ...index.filter((item) => item.id !== project.id)]
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)
  await set(PROJECT_INDEX_KEY, next)
}

export async function createLocalProject(name: string): Promise<LocalProject> {
  const project = makeBlankProject(name)
  await saveLocalProject(project)
  return project
}

export async function appendLayerToProject(projectId: string, sceneId: string, layer: CanvasLayer): Promise<void> {
  const project = await loadLocalProject(projectId)
  if (!project) return
  const hasScene = project.scenes.some((scene) => scene.id === sceneId)
  if (!hasScene) return
  await saveLocalProject({
    ...project,
    updatedAt: Date.now(),
    scenes: project.scenes.map((scene) => scene.id === sceneId ? { ...scene, layers: [...scene.layers, layer] } : scene),
  })
}

export async function migrateLegacyProject(): Promise<LocalProject | null> {
  const existing = await listProjects()
  if (existing.length) return null
  const legacy = (await get<LegacyProjectSnapshot>(LEGACY_PROJECT_KEY)) ?? null
  if (!legacy) return null

  const project = makeBlankProject('我的第一个项目')
  const scene = project.scenes[0]
  scene.layers = Array.isArray(legacy.layers) ? legacy.layers : []
  scene.camera = legacy.camera ?? { x: 0, y: 0, scale: 1 }
  project.assets = Array.isArray(legacy.assets) ? legacy.assets : []
  project.notes = window.localStorage.getItem('muse-notes') ?? ''
  await saveLocalProject(project)
  return project
}

export async function ensureProjectIndex(): Promise<ProjectSummary[]> {
  await migrateLegacyProject()
  return listProjects()
}
