import { useMemo, useState } from 'react'
import { ChevronDown, Sparkles, Trash2 } from 'lucide-react'
import { loadAiConfig, MODEL_OPTIONS } from '../lib/api'

export interface FreeExtractRegionItem {
  id: number
  color: string
}

interface FreeExtractPanelProps {
  regions: FreeExtractRegionItem[]
  selectedIds: number[]
  aspectRatio: string
  onToggleRegion: (id: number) => void
  onClear: () => void
  onCancel: () => void
  onStart: (options: { ids: number[]; model: string; outputSize: number; quality: 'low' | 'medium' | 'high'; notes: string }) => void
}

export function FreeExtractPanel({ regions, selectedIds, aspectRatio, onToggleRegion, onClear, onCancel, onStart }: FreeExtractPanelProps) {
  const savedModel = loadAiConfig().model
  const [model, setModel] = useState(MODEL_OPTIONS.some((item) => item.id === savedModel) ? savedModel : MODEL_OPTIONS[0].id)
  const [outputSize, setOutputSize] = useState(1024)
  const [quality, setQuality] = useState<'low' | 'medium' | 'high'>('medium')
  const [notes, setNotes] = useState('')
  const [expanded, setExpanded] = useState(false)
  const targetIds = selectedIds
  const estimate = targetIds.length ? Math.max(8, targetIds.length * 6 - 2) : 0
  const currentModel = MODEL_OPTIONS.find((item) => item.id === model) ?? MODEL_OPTIONS[0]
  const selectedRegions = useMemo(() => regions.filter((region) => targetIds.includes(region.id)), [regions, targetIds])

  return (
    <section className="free-extract-panel" aria-label="自由提取设置">
      <header className="free-extract-head">
        <span className="free-extract-ai"><Sparkles size={12} />AI</span>
        <strong>自由提取</strong>
        <span className="free-extract-count">{regions.length}/8</span>
        <button type="button" onClick={onClear} disabled={!regions.length}><Trash2 size={13} />清除区域</button>
      </header>

      <div className="free-extract-prompt">
        <div className="free-extract-prompt-chips">{selectedRegions.length ? selectedRegions.map((region) => (
          <button
            type="button"
            key={region.id}
            style={{ color: region.color, borderColor: region.color }}
            onClick={() => onToggleRegion(region.id)}
          >#{region.id}</button>
        )) : <span>在图片上拖动框选需要提取的区域</span>}</div>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="额外补充说明…（框只用于定位，AI 会识别完整对象）" />
      </div>

      <button type="button" className={`free-extract-summary ${expanded ? 'is-open' : ''}`} onClick={() => setExpanded((value) => !value)}>
        <ChevronDown size={13} />
        <span>{currentModel.label}</span>
        <i>·</i><span>{outputSize >= 1024 ? `${Math.round(outputSize / 1024)}K` : `${outputSize}px`}</span>
        <i>·</i><span>{aspectRatio}</span>
      </button>

      {expanded && (
        <div className="free-extract-settings">
          <label>模型</label>
          <div className="free-extract-models">
            {MODEL_OPTIONS.map((option) => (
              <button type="button" key={option.id} className={model === option.id ? 'active' : ''} onClick={() => setModel(option.id)}>
                {option.label}{model === option.id && <Sparkles size={11} />}
              </button>
            ))}
          </div>
          <label htmlFor="free-extract-size">输出尺寸</label>
          <div className="free-extract-size">
            <input
              id="free-extract-size"
              type="number"
              min={256}
              max={3840}
              step={16}
              value={outputSize}
              onChange={(event) => setOutputSize(Math.max(256, Math.min(3840, Number(event.target.value) || 1024)))}
            />
            <span>px · {aspectRatio}</span>
          </div>
          <small>最大 3840×3840 · 最小 256×256 · 步长 16</small>
          <label>质量</label>
          <div className="free-extract-quality">
            {(['low', 'medium', 'high'] as const).map((value) => (
              <button type="button" key={value} className={quality === value ? 'active' : ''} onClick={() => setQuality(value)}>
                {{ low: '低', medium: '中', high: '高' }[value]}
              </button>
            ))}
          </div>
        </div>
      )}

      <footer className="free-extract-footer">
        <div className="free-extract-region-list">
          {regions.map((region) => (
            <button
              type="button"
              key={region.id}
              className={targetIds.includes(region.id) ? 'active' : ''}
              style={{ color: region.color, borderColor: region.color }}
              onClick={() => onToggleRegion(region.id)}
            >#{region.id}</button>
          ))}
        </div>
        <span className="free-extract-cost">预计 ~{estimate} 积分</span>
        <button type="button" className="free-extract-cancel" onClick={onCancel}>取消</button>
        <button
          type="button"
          className="free-extract-start"
          disabled={!targetIds.length}
          onClick={() => onStart({ ids: targetIds, model, outputSize, quality, notes })}
        >开始提取 ({estimate})</button>
      </footer>
    </section>
  )
}
