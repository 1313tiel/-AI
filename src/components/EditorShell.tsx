import { useEffect } from 'react'
import { LoaderCircle } from 'lucide-react'
import { TopBar } from './TopBar'
import { LeftPanel } from './LeftPanel'
import { RightPanel } from './RightPanel'
import { BottomToolbar } from './BottomToolbar'
import { CanvasStage } from './CanvasStage'
import { AiGenerator } from './AiGenerator'
import { CutoutWorkspace } from './CutoutWorkspace'
import { useEditorStore } from '../store'
import { BrandLogo } from './BrandLogo'

interface EditorShellProps {
  loadingProgress: number
  onHome: () => void
}

export function EditorShell({ loadingProgress, onHome }: EditorShellProps) {
  const hydrated = useEditorStore((state) => state.hydrated)
  const leftOpen = useEditorStore((state) => state.leftOpen)
  const rightOpen = useEditorStore((state) => state.rightOpen)
  const generators = useEditorStore((state) => state.generators)
  const selectedGeneratorId = useEditorStore((state) => state.selectedGeneratorId)
  const busyMessage = useEditorStore((state) => state.busyMessage)
  const toast = useEditorStore((state) => state.toast)
  const showToast = useEditorStore((state) => state.showToast)
  const setTool = useEditorStore((state) => state.setTool)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)
  const selectedId = useEditorStore((state) => state.selectedId)
  const removeLayer = useEditorStore((state) => state.removeLayer)
  const removeGenerator = useEditorStore((state) => state.removeGenerator)
  const currentTool = useEditorStore((state) => state.tool)
  const cutoutLayerId = useEditorStore((state) => state.cutoutLayerId)
  const closeCutout = useEditorStore((state) => state.closeCutout)
  const activeSceneId = useEditorStore((state) => state.activeSceneId)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const editingText = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || (event.target instanceof HTMLElement && event.target.isContentEditable)
      if (cutoutLayerId) {
        if (event.key === 'Escape') { event.preventDefault(); closeCutout() }
        return
      }
      if ((event.ctrlKey || event.metaKey) && !editingText) {
        const key = event.key.toLowerCase()
        if (key === 'z') {
          event.preventDefault()
          const changed = event.shiftKey ? redo() : undo()
          if (changed) showToast(event.shiftKey ? '已重做' : '已撤回')
          return
        }
        if (key === 'y') {
          event.preventDefault()
          if (redo()) showToast('已重做')
          return
        }
      }
      if (editingText) return
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedGeneratorId && currentTool === 'ai-paint') {
        event.preventDefault()
        removeGenerator(selectedGeneratorId)
        setTool('select')
        return
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId && currentTool === 'select') {
        event.preventDefault()
        removeLayer(selectedId)
        showToast('图层已删除，可按 Ctrl+Z 恢复')
        return
      }
      if (event.key.toLowerCase() === 'v') setTool('select')
      if (event.key.toLowerCase() === 'h' || event.code === 'Space') setTool('pan')
      if (event.key === 'Escape') setTool('select')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeCutout, currentTool, cutoutLayerId, redo, removeGenerator, removeLayer, selectedGeneratorId, selectedId, setTool, showToast, undo])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => showToast(null), 3200)
    return () => window.clearTimeout(timer)
  }, [toast, showToast])

  if (!hydrated) {
    const progress = Math.max(0, Math.min(100, Math.round(loadingProgress)))
    return (
      <div className="app-loading">
        <div className="app-loading-content">
          <div className="app-loading-row"><BrandLogo className="loading-brand-logo" /><span>正在打开画布...</span></div>
          <div className="app-loading-progress" role="progressbar" aria-label="画布加载进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <span style={{ width: `${progress}%` }} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <main className="editor-shell" onContextMenu={(event) => { if (!(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) event.preventDefault() }}>
      <div className="dot-canvas" aria-hidden="true" />
      <TopBar onHome={onHome} />
      {leftOpen && <LeftPanel />}
      <section className={`canvas-viewport ${leftOpen ? 'with-left' : ''} ${rightOpen ? 'with-right' : ''}`} aria-label="无限画布">
        <CanvasStage key={activeSceneId} />
        {generators.map((generator) => <AiGenerator key={generator.id} generatorId={generator.id} />)}
      </section>
      {rightOpen && <RightPanel />}
      {currentTool !== 'free-extract' && <BottomToolbar />}
      {cutoutLayerId && <CutoutWorkspace />}
      {busyMessage && (
        <div className="busy-overlay" role="status" aria-live="polite">
          <div className="busy-card"><LoaderCircle className="spin" size={20} /><span>{busyMessage}</span></div>
        </div>
      )}
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
      <div className="mobile-blocker">
        <BrandLogo className="mobile-brand-logo" />
        <h1>请使用桌面浏览器</h1>
        <p>无限画布需要更大的操作空间，建议窗口宽度至少 1024px。</p>
      </div>
    </main>
  )
}
