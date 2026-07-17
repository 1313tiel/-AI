import { ChevronDown, ChevronUp, Eye, EyeOff, Image as ImageIcon, Layers3, Lock, Search, Unlock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useEditorStore } from '../store'

function HighlightedName({ text, query }: { text: string; query: string }) {
  const needle = query.trim()
  if (!needle) return <>{text}</>
  const index = text.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase())
  if (index < 0) return <>{text}</>
  return <>{text.slice(0, index)}<mark className="search-hit">{text.slice(index, index + needle.length)}</mark>{text.slice(index + needle.length)}</>
}

export function LeftPanel() {
  const [query, setQuery] = useState('')
  const layers = useEditorStore((state) => state.layers)
  const selectedId = useEditorStore((state) => state.selectedId)
  const focusLayer = useEditorStore((state) => state.focusLayer)
  const updateLayer = useEditorStore((state) => state.updateLayer)
  const moveLayer = useEditorStore((state) => state.moveLayer)
  const scenes = useEditorStore((state) => state.scenes)
  const activeSceneId = useEditorStore((state) => state.activeSceneId)
  const addScene = useEditorStore((state) => state.addScene)
  const switchScene = useEditorStore((state) => state.switchScene)
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return [...layers].reverse().filter((layer) => !needle || layer.name.toLocaleLowerCase().includes(needle))
  }, [layers, query])

  return (
    <aside className="left-panel panel-surface">
      <div className="panel-title-row">
        <span className="layer-glyph"><Layers3 size={18} /></span>
        <div><small>工作区</small><strong>图层</strong></div>
        <span className="pin-dot" />
      </div>
      <div className="scene-row"><span>画布</span><b>{scenes.length}</b><button onClick={() => addScene()} aria-label="新建空白画布" title="新建空白画布">+</button></div>
      <div className="page-list" aria-label="画布列表">
        {scenes.map((scene) => (
          <button key={scene.id} className={`page-row ${scene.id === activeSceneId ? 'active' : ''}`} onClick={() => switchScene(scene.id)} aria-pressed={scene.id === activeSceneId}>
            <span className="page-icon">▦</span><span>{scene.name}</span><small>{scene.id === activeSceneId ? layers.length : scene.layers.length}</small>
          </button>
        ))}
      </div>
      <div className="panel-rule" />
      <label className="search-field layer-search"><Search size={15} /><input aria-label="搜索图层" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索图层..." /></label>
      <div className="layer-list" role="list" aria-label="图层列表">
        {filtered.map((layer) => (
          <div
            key={layer.id}
            className={`layer-row ${selectedId === layer.id ? 'selected' : ''}`}
            role="button"
            tabIndex={0}
            aria-pressed={selectedId === layer.id}
            title={`定位到 ${layer.name}`}
            onClick={() => focusLayer(layer.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                focusLayer(layer.id)
              }
            }}
          >
            <span className="layer-dot" />
            <button className="mini-icon" onClick={(e) => { e.stopPropagation(); updateLayer(layer.id, { visible: !layer.visible }) }} aria-label={layer.visible ? '隐藏图层' : '显示图层'}>
              {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
            <ImageIcon size={13} className="layer-type" />
            <span className="layer-name"><HighlightedName text={layer.name} query={query} /></span>
            <div className="layer-actions">
              <button onClick={(e) => { e.stopPropagation(); updateLayer(layer.id, { locked: !layer.locked }) }} aria-label={layer.locked ? '解锁图层' : '锁定图层'}>{layer.locked ? <Lock size={12} /> : <Unlock size={12} />}</button>
              <button onClick={(e) => { e.stopPropagation(); moveLayer(layer.id, 'up') }} aria-label="上移图层"><ChevronUp size={12} /></button>
              <button onClick={(e) => { e.stopPropagation(); moveLayer(layer.id, 'down') }} aria-label="下移图层"><ChevronDown size={12} /></button>
            </div>
          </div>
        ))}
        {!filtered.length && <div className="layer-empty"><Layers3 size={24} /><p>{layers.length ? '没有匹配的图层' : '导入图片开始设计'}</p></div>}
      </div>
    </aside>
  )
}
