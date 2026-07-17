import { Check, ChevronDown, ChevronRight, Download, Image as ImageIcon, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ExportFormat } from '../lib/exportImage'
import { downloadBlob, exportFilename, exportLayer } from '../lib/exportImage'
import { useEditorStore } from '../store'

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const layers = useEditorStore((state) => state.layers)
  const selectedId = useEditorStore((state) => state.selectedId)
  const showToast = useEditorStore((state) => state.showToast)
  const firstTarget = selectedId ?? [...layers].reverse().find((layer) => layer.visible)?.id
  const [targets, setTargets] = useState<Set<string>>(() => new Set(firstTarget ? [firstTarget] : []))
  const [pickerOpen, setPickerOpen] = useState(false)
  const [scale, setScale] = useState(1)
  const [suffix, setSuffix] = useState('')
  const [format, setFormat] = useState<ExportFormat>('png')
  const [trim, setTrim] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const targetLayers = useMemo(() => layers.filter((layer) => targets.has(layer.id)), [layers, targets])
  const lead = targetLayers[0]

  const toggleTarget = (id: string) => {
    setTargets((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const runExport = async () => {
    if (!targetLayers.length) return showToast('请至少选择一个导出目标')
    setExporting(true)
    try {
      for (const layer of targetLayers) {
        const blob = await exportLayer(layer, { scale, format, trim })
        downloadBlob(blob, exportFilename(layer, suffix, format))
        await new Promise((resolve) => window.setTimeout(resolve, 120))
      }
      showToast(targetLayers.length === 1 ? '图片已导出' : `${targetLayers.length} 张图片已导出`)
      onClose()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '图片导出失败')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="export-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <header className="export-head">
          <span className="export-icon"><Download size={16} /></span>
          <div><small>EXPORT</small><h2 id="export-title">导出</h2></div>
          <button onClick={onClose} aria-label="关闭导出"><X size={17} /></button>
        </header>

        <div className="export-body">
          <section className="export-target-card">
            <div><strong>导出目标</strong><p>{targetLayers.length ? targetLayers.map((layer) => layer.name).join('、') : '尚未选择图层'}</p></div>
            <button onClick={() => setPickerOpen(!pickerOpen)}><Plus size={14} />添加导出</button>
            {pickerOpen && (
              <div className="export-target-picker">
                {[...layers].reverse().map((layer) => (
                  <button key={layer.id} onClick={() => toggleTarget(layer.id)}>
                    <span className={targets.has(layer.id) ? 'target-check checked' : 'target-check'}>{targets.has(layer.id) && <Check size={11} />}</span>
                    <ImageIcon size={14} /><span>{layer.name}</span><small>{Math.round(layer.width)}×{Math.round(layer.height)}</small>
                  </button>
                ))}
                {!layers.length && <p>画布中还没有图片</p>}
              </div>
            )}
          </section>

          <label className="trim-row">
            <input type="checkbox" checked={trim} disabled={format === 'jpg' || format === 'svg'} onChange={(event) => setTrim(event.target.checked)} />
            <span><strong>裁切透明边缘</strong><small>导出后自动裁掉四周全透明像素，仅 PNG / WEBP 有效</small></span>
          </label>

          <section className="export-setting-card">
            <div className="export-setting-title"><strong>{format.toUpperCase()} {scale}x</strong><span>{lead ? `${Math.round(lead.width * scale)}×${Math.round(lead.height * scale)}` : '—'}</span></div>
            <div className="export-fields">
              <select value={scale} onChange={(event) => setScale(Number(event.target.value))}>{[1, 2, 3, 4].map((value) => <option key={value} value={value}>{value}x</option>)}</select>
              <input value={suffix} onChange={(event) => setSuffix(event.target.value)} placeholder="后缀" />
              <select value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
                <option value="png">PNG</option><option value="jpg">JPG</option><option value="webp">WEBP</option><option value="svg">SVG</option>
              </select>
            </div>
          </section>

          <section className="export-preview">
            <button onClick={() => setPreviewOpen(!previewOpen)}>{previewOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}预览</button>
            {previewOpen && <div className="export-preview-grid">{targetLayers.map((layer) => <figure key={layer.id}><img src={layer.src} alt={layer.name} /><figcaption>{layer.name}<span>{Math.round(layer.width * scale)}×{Math.round(layer.height * scale)}</span></figcaption></figure>)}</div>}
          </section>
        </div>

        <footer className="export-footer">
          <button disabled={exporting || !targetLayers.length} onClick={() => void runExport()}>{exporting ? '正在导出…' : `全部导出 ${targetLayers.length ? `${targetLayers.length} 张图` : ''}`}</button>
        </footer>
      </section>
    </div>
  )
}
