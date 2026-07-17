import { Bot, ChevronDown, Download, Home, ImagePlus, Layers3, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Sparkles, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useEditorStore } from '../store'
import { fileToDataUrl, loadImage, makeId } from '../lib/images'
import { ExportDialog } from './ExportDialog'
import { BrandLogo } from './BrandLogo'

interface TopBarProps {
  onHome: () => void
}

export function TopBar({ onHome }: TopBarProps) {
  const leftOpen = useEditorStore((state) => state.leftOpen)
  const rightOpen = useEditorStore((state) => state.rightOpen)
  const resourceOpen = useEditorStore((state) => state.resourceOpen)
  const assets = useEditorStore((state) => state.assets)
  const layers = useEditorStore((state) => state.layers)
  const toggleLeft = useEditorStore((state) => state.toggleLeft)
  const toggleRight = useEditorStore((state) => state.toggleRight)
  const setResourceOpen = useEditorStore((state) => state.setResourceOpen)
  const openRight = useEditorStore((state) => state.openRight)
  const addAsset = useEditorStore((state) => state.addAsset)
  const addLayer = useEditorStore((state) => state.addLayer)
  const showToast = useEditorStore((state) => state.showToast)
  const projectName = useEditorStore((state) => state.projectName)
  const inputRef = useRef<HTMLInputElement>(null)
  const [exportOpen, setExportOpen] = useState(false)

  const importFiles = async (files: FileList | null) => {
    if (!files) return
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue
      try {
        const src = await fileToDataUrl(file)
        const image = await loadImage(src)
        const scale = Math.min(1, 620 / image.naturalWidth, 620 / image.naturalHeight)
        const asset = { id: makeId('asset'), name: file.name, src, width: image.naturalWidth, height: image.naturalHeight }
        addAsset(asset)
        addLayer({
          id: makeId('layer'), name: file.name, kind: 'image', src,
          x: 260 + layers.length * 24, y: 180 + layers.length * 24,
          width: image.naturalWidth * scale, height: image.naturalHeight * scale,
          visible: true, locked: false, opacity: 1, createdAt: Date.now(),
        })
      } catch (error) {
        showToast(error instanceof Error ? error.message : '图片导入失败')
      }
    }
    showToast('图片已加入画布并保存在本机')
  }

  return (
    <>
      <header className="app-header">
        <div className="header-left">
          <button className="brand brand-button" onClick={onHome} aria-label="返回项目首页" title="返回项目首页">
            <BrandLogo className="editor-brand-logo" />
          </button>
          <button className="icon-button" onClick={toggleLeft} aria-label={leftOpen ? '收起图层面板' : '打开图层面板'}>
            {leftOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
          </button>
          <div className="zoom-chip project-name-chip"><Home size={12} />{projectName}</div>
        </div>

        <nav className="top-tools" aria-label="顶部工具栏">
          <button className={leftOpen ? 'top-tool active' : 'top-tool'} onClick={toggleLeft}><Layers3 size={16} />图层</button>
          <div className="resource-wrap">
            <button className={resourceOpen ? 'top-tool active' : 'top-tool'} onClick={() => setResourceOpen(!resourceOpen)}><ImagePlus size={15} />资源<ChevronDown size={13} /></button>
            {resourceOpen && (
              <div className="resource-popover">
                <div className="popover-head"><strong>资源</strong><span>{assets.length} 项</span></div>
                <button className="upload-drop" onClick={() => inputRef.current?.click()}><Upload size={18} /><span>上传图片</span><small>PNG、JPG、WEBP</small></button>
                <div className="asset-grid">
                  {assets.map((asset) => <img key={asset.id} src={asset.src} alt={asset.name} title={asset.name} />)}
                  {!assets.length && <p className="empty-hint">上传的图片会出现在这里</p>}
                </div>
              </div>
            )}
          </div>
          <button className="top-tool ai-top" onClick={() => openRight('ai')}><Sparkles size={16} />AI</button>
          <span className="tool-divider" />
          <button className="top-tool" onClick={() => inputRef.current?.click()}><Upload size={15} />导入</button>
          <button className="top-tool" onClick={() => setExportOpen(true)}><Download size={15} />导出</button>
        </nav>

        <div className="header-right">
          <button className="icon-button" onClick={toggleRight} aria-label={rightOpen ? '收起右侧面板' : '打开右侧面板'}>
            {rightOpen ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
          </button>
          <span className="plan-chip"><Bot size={14} />本机项目</span>
          <span className="avatar">Y</span>
        </div>
      </header>
      <input ref={inputRef} className="sr-only" type="file" accept="image/*" multiple onChange={(event) => void importFiles(event.target.files)} />
      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
    </>
  )
}
