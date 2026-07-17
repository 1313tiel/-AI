import { appendLayerToProject } from './persistence'
import { useEditorStore } from '../store'
import type { CanvasLayer } from '../types'

export async function deliverBackgroundLayer(projectId: string, sceneId: string, layer: CanvasLayer): Promise<void> {
  const state = useEditorStore.getState()
  const routeMatch = /^\/editor\/([^/]+)\/?$/.exec(window.location.pathname)
  const routeProjectId = routeMatch ? decodeURIComponent(routeMatch[1]) : null
  if (state.projectId === projectId && routeProjectId === projectId) {
    state.addLayerToScene(sceneId, layer)
    return
  }
  await appendLayerToProject(projectId, sceneId, layer)
}
