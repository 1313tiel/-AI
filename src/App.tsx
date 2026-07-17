import { useCallback, useEffect, useRef, useState } from 'react'
import { EditorShell } from './components/EditorShell'
import { HomePage } from './components/HomePage'
import { loadLocalProject, saveLocalProject } from './lib/persistence'
import { createSceneThumbnail } from './lib/thumbnail'
import { useEditorStore } from './store'

type AppRoute = { page: 'home' } | { page: 'editor'; projectId: string }

function readRoute(): AppRoute {
  const match = /^\/editor\/([^/]+)\/?$/.exec(window.location.pathname)
  return match ? { page: 'editor', projectId: decodeURIComponent(match[1]) } : { page: 'home' }
}

function pushRoute(path: string): void {
  window.history.pushState(null, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

interface ProjectEditorProps {
  projectId: string
  onHome: () => void
  onInvalid: () => void
}

function ProjectEditor({ projectId, onHome, onInvalid }: ProjectEditorProps) {
  const restoreProject = useEditorStore((state) => state.restoreProject)
  const setHydrated = useEditorStore((state) => state.setHydrated)
  const [loadingProgress, setLoadingProgress] = useState(0)
  const loadedIdRef = useRef<string | null>(null)
  const saveTimerRef = useRef<number>()
  const thumbnailTimerRef = useRef<number>()

  const saveNow = useCallback(async (withThumbnail = false) => {
    if (loadedIdRef.current !== projectId) return
    const snapshot = useEditorStore.getState().getProjectSnapshot()
    if (!snapshot || snapshot.id !== projectId) return
    let project = snapshot
    if (withThumbnail) {
      const scene = snapshot.scenes.find((item) => item.id === snapshot.activeSceneId)
      if (scene) {
        const thumbnail = await createSceneThumbnail(scene)
        project = { ...project, thumbnail }
        useEditorStore.getState().setProjectThumbnail(thumbnail)
      }
    }
    await saveLocalProject(project)
  }, [projectId])

  useEffect(() => {
    let active = true
    const startedAt = performance.now()
    setHydrated(false)
    setLoadingProgress(8)
    const progressTimer = window.setInterval(() => {
      setLoadingProgress((current) => {
        if (current >= 88) return current
        if (current < 40) return Math.min(40, current + 5)
        if (current < 72) return Math.min(72, current + 2)
        return Math.min(88, current + 1)
      })
    }, 90)
    loadLocalProject(projectId).then(async (project) => {
      if (!active) return
      if (!project) {
        onInvalid()
        return
      }
      setLoadingProgress((current) => Math.max(current, 62))
      const opened = { ...project, lastOpenedAt: Date.now() }
      await saveLocalProject(opened)
      if (!active) return
      setLoadingProgress(92)
      loadedIdRef.current = projectId
      window.clearInterval(progressTimer)
      setLoadingProgress(100)
      const remaining = Math.max(0, 420 - (performance.now() - startedAt))
      if (remaining) await new Promise((resolve) => window.setTimeout(resolve, remaining))
      if (!active) return
      restoreProject(opened)
    }).catch(onInvalid)
    return () => {
      active = false
      window.clearInterval(progressTimer)
      if (loadedIdRef.current === projectId) void saveNow(true)
      loadedIdRef.current = null
    }
  }, [onInvalid, projectId, restoreProject, saveNow, setHydrated])

  useEffect(() => {
    const unsubscribe = useEditorStore.subscribe((state, previous) => {
      if (!state.hydrated || loadedIdRef.current !== projectId || state.projectId !== projectId) return
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = window.setTimeout(() => { void saveNow(false) }, 600)
      const visualChanged = state.layers !== previous.layers || state.activeSceneId !== previous.activeSceneId || state.scenes !== previous.scenes
      if (state.activeSceneId !== previous.activeSceneId) void saveNow(false)
      if (visualChanged) {
        window.clearTimeout(thumbnailTimerRef.current)
        thumbnailTimerRef.current = window.setTimeout(() => { void saveNow(true) }, 1800)
      }
    })
    const onBeforeUnload = () => { void saveNow(false) }
    const onVisibility = () => { if (document.visibilityState === 'hidden') void saveNow(false) }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      unsubscribe()
      window.clearTimeout(saveTimerRef.current)
      window.clearTimeout(thumbnailTimerRef.current)
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [projectId, saveNow])

  const returnHome = async () => {
    await saveNow(true)
    onHome()
  }

  return <EditorShell loadingProgress={loadingProgress} onHome={() => void returnHome()} />
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => readRoute())
  const [notice, setNotice] = useState<string>()

  useEffect(() => {
    const onPopState = () => setRoute(readRoute())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const openProject = useCallback((projectId: string) => {
    setNotice(undefined)
    pushRoute(`/editor/${encodeURIComponent(projectId)}`)
  }, [])

  const goHome = useCallback(() => {
    setNotice(undefined)
    pushRoute('/')
  }, [])

  const invalidProject = useCallback(() => {
    window.history.replaceState(null, '', '/')
    setNotice('项目不存在或本地数据已不可用。')
    setRoute({ page: 'home' })
  }, [])

  return route.page === 'home'
    ? <HomePage notice={notice} onOpenProject={openProject} />
    : <ProjectEditor projectId={route.projectId} onHome={goHome} onInvalid={invalidProject} />
}
