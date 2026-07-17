import { Hand, MousePointer2, Sparkles, ZoomIn, ZoomOut } from 'lucide-react'
import { useEditorStore } from '../store'

export function BottomToolbar() {
  const tool = useEditorStore((state) => state.tool)
  const camera = useEditorStore((state) => state.camera)
  const setTool = useEditorStore((state) => state.setTool)
  const setCamera = useEditorStore((state) => state.setCamera)
  const requestGenerator = useEditorStore((state) => state.requestGenerator)
  const selectedGeneratorId = useEditorStore((state) => state.selectedGeneratorId)
  return (
    <div className="bottom-toolbar" role="toolbar" aria-label="画布工具">
      <button className={tool === 'select' ? 'active' : ''} onClick={() => setTool('select')} data-tooltip="移动 / 选择 (V)"><MousePointer2 size={18} /></button>
      <button className={tool === 'pan' ? 'active' : ''} onClick={() => setTool('pan')} data-tooltip="抓手 (H)"><Hand size={17} /></button>
      <span className="tool-divider vertical" />
      <button onClick={() => setCamera({ ...camera, scale: Math.max(.08, camera.scale / 1.15) })} data-tooltip="缩小"><ZoomOut size={17} /></button>
      <span className="zoom-value">{Math.round(camera.scale * 100)}%</span>
      <button onClick={() => setCamera({ ...camera, scale: Math.min(4, camera.scale * 1.15) })} data-tooltip="放大"><ZoomIn size={17} /></button>
      <span className="tool-divider vertical" />
      <button
        className={tool === 'ai-paint' && selectedGeneratorId ? 'active ai-button' : 'ai-button'}
        onClick={() => {
          requestGenerator()
          setTool('ai-paint')
        }}
        data-tooltip="新建 AI 图片生成器"
      ><Sparkles size={18} /></button>
    </div>
  )
}
