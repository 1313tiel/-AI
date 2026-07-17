import { LoaderCircle, LockKeyhole, Pipette, RotateCcw, Scissors, Trash2, Undo2, X } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type { SolidBackgroundRemovalOptions } from '../lib/images'
import { removeSolidBackground, sampleImageColor } from '../lib/images'
import { useEditorStore } from '../store'

const DEFAULT_OPTIONS: SolidBackgroundRemovalOptions = {
  color: { r: 0, g: 255, b: 0 },
  tolerance: 12,
  smoothness: 10,
  decontaminate: 10,
  edgeShift: -1,
  feather: 2,
  invert: false,
  samples: [],
  protectedPoints: [],
}

function toHex({ r, g, b }: { r: number; g: number; b: number }) {
  return `#${[r, g, b].map((value) => Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

function RangeSetting({ label, value, min, max, onBegin, onChange }: { label: string; value: number; min: number; max: number; onBegin: () => void; onChange: (value: number) => void }) {
  return (
    <label className="cutout-range">
      <span>{label}<b>{value}</b></span>
      <input type="range" min={min} max={max} value={value} onPointerDown={onBegin} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  )
}

export function CutoutWorkspace() {
  const layerId = useEditorStore((state) => state.cutoutLayerId)
  const layer = useEditorStore((state) => state.layers.find((item) => item.id === state.cutoutLayerId) ?? null)
  const closeCutout = useEditorStore((state) => state.closeCutout)
  const updateLayer = useEditorStore((state) => state.updateLayer)
  const setBusy = useEditorStore((state) => state.setBusy)
  const showToast = useEditorStore((state) => state.showToast)
  const [options, setOptions] = useState<SolidBackgroundRemovalOptions>(DEFAULT_OPTIONS)
  const [preview, setPreview] = useState<string | null>(null)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [mode, setMode] = useState<'sample' | 'protect' | null>(null)
  const [backdrop, setBackdrop] = useState<'checker' | 'black' | 'white'>('checker')
  const history = useRef<SolidBackgroundRemovalOptions[]>([])

  useEffect(() => {
    if (!layer) return
    let active = true
    setPreviewBusy(true)
    const timer = window.setTimeout(() => {
      removeSolidBackground(layer.src, { ...options, maxDimension: 1400 })
        .then((source) => { if (active) setPreview(source) })
        .catch((error) => showToast(error instanceof Error ? error.message : '抠图预览失败'))
        .finally(() => { if (active) setPreviewBusy(false) })
    }, 110)
    return () => { active = false; window.clearTimeout(timer) }
  }, [layer, options, showToast])

  if (!layerId || !layer) return null

  const remember = () => {
    const snapshot = { ...options, color: { ...options.color }, samples: [...(options.samples ?? [])], protectedPoints: [...(options.protectedPoints ?? [])] }
    const last = history.current.at(-1)
    if (!last || JSON.stringify(last) !== JSON.stringify(snapshot)) history.current = [...history.current.slice(-19), snapshot]
  }

  const undo = () => {
    const previous = history.current.pop()
    if (previous) setOptions(previous)
  }

  const reset = () => {
    remember()
    setOptions({ ...DEFAULT_OPTIONS, samples: [], protectedPoints: [] })
  }

  const handleImageClick = async (event: MouseEvent<HTMLImageElement>) => {
    if (!mode) return
    const rect = event.currentTarget.getBoundingClientRect()
    const point = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height }
    if (mode === 'protect') {
      remember()
      setOptions((current) => ({ ...current, protectedPoints: [...(current.protectedPoints ?? []), point] }))
      showToast('已保护该主体，可继续点击保护其他区域')
      return
    }
    try {
      const color = await sampleImageColor(layer.src, point.x, point.y)
      remember()
      setOptions((current) => ({ ...current, color, samples: [...(current.samples ?? []), point] }))
      showToast(`已加入背景色 ${toHex(color)}，可继续点击取色`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : '取色失败')
    }
  }

  const apply = async () => {
    setBusy('正在应用透明背景…')
    try {
      const source = await removeSolidBackground(layer.src, options)
      updateLayer(layer.id, { src: source, name: `${layer.name} · 抠图` })
      closeCutout()
      showToast('抠图已应用，可按 Ctrl+Z 恢复')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '应用抠图失败')
    } finally {
      setBusy(null)
    }
  }

  const setNumber = (key: 'tolerance' | 'smoothness' | 'decontaminate' | 'edgeShift' | 'feather', value: number) => setOptions((current) => ({ ...current, [key]: value }))

  return (
    <div className="cutout-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCutout() }}>
    <section className="cutout-workspace" role="dialog" aria-modal="true" aria-label="免费抠图">
      <header className="cutout-header">
        <span className="cutout-mark"><Scissors size={15} /></span>
        <div><strong>免费抠图</strong><small>{Math.round(layer.width)} × {Math.round(layer.height)}</small></div>
        <button onClick={closeCutout} aria-label="关闭抠图"><X size={17} /></button>
      </header>

      <div className="cutout-preview-area">
        <div className="cutout-backdrops">
          {(['checker', 'black', 'white'] as const).map((value) => <button key={value} className={`${value} ${backdrop === value ? 'active' : ''}`} onClick={() => setBackdrop(value)} aria-label={`${value}背景`} />)}
        </div>
        <div className={`cutout-image-stage ${backdrop}`}>
          {preview && <img className={mode ? 'is-sampling' : ''} src={preview} alt="抠图预览" onClick={(event) => void handleImageClick(event)} />}
          {previewBusy && <div className="cutout-preview-loading"><LoaderCircle className="spin" size={20} />正在更新预览</div>}
        </div>
        <div className="cutout-canvas-tools">
          <button className={mode === 'sample' ? 'active' : ''} onClick={() => setMode((value) => value === 'sample' ? null : 'sample')} data-tooltip="吸管取色"><Pipette size={15} /></button>
          <button className={mode === 'protect' ? 'active' : ''} onClick={() => setMode((value) => value === 'protect' ? null : 'protect')} data-tooltip="保护主体"><LockKeyhole size={14} /></button>
          <button onClick={() => { remember(); setOptions((current) => ({ ...current, samples: [] })) }} data-tooltip="清除取色"><Trash2 size={14} /></button>
          <span>{options.protectedPoints?.length ?? 0}</span>
        </div>
        <span className="cutout-tip">{mode === 'sample' ? '点击背景颜色完成取样' : mode === 'protect' ? '点击主体，锁定相连区域不被抠除' : '吸管取背景色 · 锁定工具保护主体'}</span>
      </div>

      <aside className="cutout-controls">
        <div className="cutout-tabs"><button className="active">纯色背景抠图</button><button disabled>光效抠图</button></div>
        <span className="cutout-label">抠除颜色</span>
        <p>仅抠除与画面边缘或取样点相连的背景，同色主体不会被误删。</p>
        <div className="cutout-color-row">
          <button className={mode === 'sample' ? 'active' : ''} onClick={() => setMode('sample')}><Pipette size={14} />连续取色 <span>{options.samples?.length ?? 0}</span></button>
          <i style={{ background: toHex(options.color) }} />
          <code>{toHex(options.color)}</code>
          <input type="color" value={toHex(options.color)} onChange={(event) => { const value = event.target.value; remember(); setOptions((current) => ({ ...current, samples: [], color: { r: parseInt(value.slice(1, 3), 16), g: parseInt(value.slice(3, 5), 16), b: parseInt(value.slice(5, 7), 16) } })) }} />
        </div>
        {(options.samples?.length ?? 0) > 0 && <button className="cutout-clear-samples" onClick={() => { remember(); setOptions((current) => ({ ...current, samples: [] })) }}><Trash2 size={12} />清除全部取色点</button>}
        <RangeSetting label="容差" min={0} max={100} value={options.tolerance} onBegin={remember} onChange={(value) => setNumber('tolerance', value)} />
        <RangeSetting label="边缘平滑" min={0} max={100} value={options.smoothness} onBegin={remember} onChange={(value) => setNumber('smoothness', value)} />
        <RangeSetting label="去溢色" min={0} max={100} value={options.decontaminate} onBegin={remember} onChange={(value) => setNumber('decontaminate', value)} />
        <span className="cutout-section-title">边缘处理</span>
        <RangeSetting label="收缩 / 扩散" min={-20} max={20} value={options.edgeShift} onBegin={remember} onChange={(value) => setNumber('edgeShift', value)} />
        <RangeSetting label="边缘羽化" min={0} max={20} value={options.feather} onBegin={remember} onChange={(value) => setNumber('feather', value)} />
        <span className="cutout-section-title">手动调整</span>
        <p>点击主体 / UI、按原图同色相连区域锁定保护，内部不被抠除。</p>
        <button className={`cutout-protect-button ${mode === 'protect' ? 'active' : ''}`} onClick={() => setMode('protect')}><LockKeyhole size={13} />点击保护主体<span>{options.protectedPoints?.length ?? 0}</span></button>
      </aside>

      <footer className="cutout-footer">
        <div><button onClick={undo} disabled={!history.current.length}><Undo2 size={13} />撤销</button><button onClick={reset}><RotateCcw size={13} />重置</button></div>
        <label>反向<input type="checkbox" checked={options.invert} onChange={() => { remember(); setOptions((current) => ({ ...current, invert: !current.invert })) }} /></label>
        <div><button onClick={closeCutout}>取消</button><button className="apply" onClick={() => void apply()}>应用</button></div>
      </footer>
    </section>
    </div>
  )
}
