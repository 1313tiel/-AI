import { ChevronDown, ImagePlus, Link2, Settings2, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getEndpointForModel, MODEL_OPTIONS, loadAiConfig, runImageEdit } from '../lib/api'
import { createBlankImage, fileToDataUrl, loadImage, makeId, normalizeSource, sourceToBlob } from '../lib/images'
import { useEditorStore } from '../store'
import type { AiReference } from '../types'
import { deliverBackgroundLayer } from '../lib/backgroundResults'

const RATIOS = {
  '16:9': [16, 9],
  '4:3': [4, 3],
  '1:1': [1, 1],
  '3:4': [3, 4],
  '9:16': [9, 16],
} as const

type RatioKey = keyof typeof RATIOS
type RatioMode = RatioKey | 'auto'
type Quality = 'low' | 'medium' | 'high'

function fixedOutput(ratio: RatioKey, resolution: '1K' | '2K'): [number, number] {
  const [rw, rh] = RATIOS[ratio]
  const long = resolution === '2K' ? 2048 : 1024
  if (rw >= rh) return [long, Math.max(256, Math.round((long * rh / rw) / 16) * 16)]
  return [Math.max(256, Math.round((long * rw / rh) / 16) * 16), long]
}

function fitReferenceSize(reference: AiReference): [number, number] {
  const width = Math.max(1, reference.width)
  const height = Math.max(1, reference.height)
  const scale = Math.min(3840 / Math.max(width, height), Math.max(256 / Math.min(width, height), 1))
  return [Math.round(width * scale), Math.round(height * scale)]
}

function outputFor(ratio: RatioMode, resolution: '1K' | '2K', reference?: AiReference): [number, number] {
  return ratio === 'auto' && reference ? fitReferenceSize(reference) : fixedOutput(ratio === 'auto' ? '1:1' : ratio, resolution)
}

interface AiGeneratorProps {
  generatorId: string
}

export function AiGenerator({ generatorId }: AiGeneratorProps) {
  const saved = loadAiConfig()
  const [prompt, setPrompt] = useState('')
  const [model, setModel] = useState(saved.model)
  const [ratio, setRatio] = useState<RatioMode>('1:1')
  const [resolution, setResolution] = useState<'1K' | '2K'>('1K')
  const [quality, setQuality] = useState<Quality>('medium')
  const [customSize, setCustomSize] = useState<[number, number]>([1024, 1024])
  const [quantity, setQuantity] = useState(1)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const camera = useEditorStore((state) => state.camera)
  const generator = useEditorStore((state) => state.generators.find((item) => item.id === generatorId))
  const selectedGeneratorId = useEditorStore((state) => state.selectedGeneratorId)
  const panelOpen = useEditorStore((state) => state.aiPanelOpen) && selectedGeneratorId === generatorId
  const transformGenerator = useEditorStore((state) => state.transformGenerator)
  const setAiPanelOpen = useEditorStore((state) => state.setAiPanelOpen)
  const setGeneratorReferences = useEditorStore((state) => state.setGeneratorReferences)
  const setBackgroundJobs = useEditorStore((state) => state.setBackgroundJobs)
  const activeSceneId = useEditorStore((state) => state.activeSceneId)
  const projectId = useEditorStore((state) => state.projectId)
  const setTool = useEditorStore((state) => state.setTool)
  const showToast = useEditorStore((state) => state.showToast)
  const frame = generator?.frame
  const aiReferences = generator?.references ?? []
  const firstReference = aiReferences[0]
  const outputSize = useMemo(() => outputFor(ratio, resolution, firstReference), [firstReference, ratio, resolution])
  const estimate = quantity * (resolution === '2K' ? 16 : 8) * (quality === 'high' ? 1.5 : quality === 'low' ? .75 : 1)

  useEffect(() => {
    if (!settingsOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSettingsOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [settingsOpen])

  useEffect(() => {
    if (!firstReference) {
      setRatio('1:1')
      setCustomSize([1024, 1024])
      return
    }
    const [width, height] = fitReferenceSize(firstReference)
    setRatio('auto')
    setCustomSize([width, height])
    const currentFrame = useEditorStore.getState().generators.find((item) => item.id === generatorId)?.frame
    if (!currentFrame) return
    const previewLongEdge = 360
    const frameWidth = width >= height ? previewLongEdge : previewLongEdge * width / height
    const frameHeight = height >= width ? previewLongEdge : previewLongEdge * height / width
    transformGenerator(generatorId, { ...currentFrame, width: frameWidth, height: frameHeight })
  }, [firstReference?.src, generatorId, transformGenerator])

  if (!frame || !panelOpen) return null

  const panelLeft = Math.max(12, frame.x * camera.scale + camera.x)
  const panelTop = Math.max(12, (frame.y + frame.height) * camera.scale + camera.y + 12)

  const changeRatio = (next: RatioMode) => {
    if (next === 'auto' && !firstReference) return showToast('添加参考图后才能使用自动比例')
    setRatio(next)
    const [width, height] = outputFor(next, resolution, firstReference)
    setCustomSize([width, height])
    const previewLongEdge = 360
    const frameWidth = width >= height ? previewLongEdge : previewLongEdge * width / height
    const frameHeight = height >= width ? previewLongEdge : previewLongEdge * height / width
    transformGenerator(generatorId, { ...frame, width: frameWidth, height: frameHeight })
  }

  const addLocalReferences = async (files: File[]) => {
    const remaining = Math.max(0, 8 - aiReferences.length)
    if (!remaining) return showToast('最多添加 8 张参考图')
    const accepted = files.filter((file) => file.type.startsWith('image/')).slice(0, remaining)
    if (!accepted.length) return showToast('请选择图片文件')
    try {
      const additions = await Promise.all(accepted.map(async (file) => {
        const src = await fileToDataUrl(file)
        const image = await loadImage(src)
        return { src, layerId: null, name: file.name, width: image.naturalWidth, height: image.naturalHeight }
      }))
      setGeneratorReferences(generatorId, (references) => [...references, ...additions])
      if (files.length > additions.length) showToast(`已添加 ${additions.length} 张，参考图最多 8 张`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : '参考图读取失败')
    }
  }

  const generate = async () => {
    if (!prompt.trim()) return showToast('先写下你想生成的画面')
    if (!activeSceneId || !projectId) return
    const originSceneId = activeSceneId
    const originProjectId = projectId
    const config = loadAiConfig()
    if (!config.apiKey) return showToast('请先在右侧 AI 设置中填写并保存 API Key')

    const [suggestedWidth, suggestedHeight] = outputSize
    const width = Math.max(256, Math.min(3840, customSize[0] || suggestedWidth))
    const height = Math.max(256, Math.min(3840, customSize[1] || suggestedHeight))
    const frameSnapshot = { ...frame }
    const referenceSnapshot = [...aiReferences]
    const promptSnapshot = prompt.trim()
    const quantitySnapshot = quantity
    const modelSnapshot = model
    const qualitySnapshot = quality
    const ratioSnapshot = ratio
    const jobId = makeId('image-generation-job')

    setBackgroundJobs((jobs) => [...jobs, {
      id: jobId,
      label: 'AI 图片生成',
      status: 'working',
      detail: `正在准备 0/${quantitySnapshot}`,
      anchor: frameSnapshot,
      sceneId: originSceneId,
    }])
    setSettingsOpen(false)
    setAiPanelOpen(false)
    setTool('select')
    showToast('AI 绘画已转入后台，可继续操作画布')

    let completed = 0
    try {
      const inputs = referenceSnapshot.length
        ? await Promise.all(referenceSnapshot.map((reference) => sourceToBlob(reference.src)))
        : [await createBlankImage(width, height)]

      for (let index = 0; index < quantitySnapshot; index += 1) {
        setBackgroundJobs((jobs) => jobs.map((job) => job.id === jobId ? { ...job, detail: `正在生成 ${index + 1}/${quantitySnapshot}` } : job))
        const referenceInstruction = referenceSnapshot.length
          ? `Use all ${referenceSnapshot.length} reference images in their supplied order. The first reference controls the automatic output ratio.`
          : 'Create the image from the text prompt.'
        const result = await runImageEdit({
          image: inputs,
          prompt: `${promptSnapshot}\n${referenceInstruction}\nOutput ${width}x${height}, ${qualitySnapshot} quality, aspect ratio ${ratioSnapshot}. Create a complete image without borders or captions.`,
          model: modelSnapshot,
          apiKey: config.apiKey,
          endpoint: getEndpointForModel(config, modelSnapshot),
        })
        const src = await normalizeSource(result)
        await deliverBackgroundLayer(originProjectId, originSceneId, {
          id: makeId('generated'),
          name: `AI 图像 · ${promptSnapshot.slice(0, 18)}${quantitySnapshot > 1 ? ` ${index + 1}` : ''}`,
          kind: 'image',
          src,
          x: frameSnapshot.x + index * 26 / camera.scale,
          y: frameSnapshot.y + index * 26 / camera.scale,
          width: frameSnapshot.width,
          height: frameSnapshot.height,
          visible: true,
          locked: false,
          opacity: 1,
          createdAt: Date.now() + index,
          aiPrompt: promptSnapshot,
          aiModel: modelSnapshot,
          aiGeneratorId: generatorId,
        })
        completed += 1
      }
      setBackgroundJobs((jobs) => jobs.map((job) => job.id === jobId ? { ...job, status: 'complete', detail: `已完成 ${completed} 张` } : job))
      showToast(`AI 绘画完成，已放入 ${completed} 张图片`)
      window.setTimeout(() => setBackgroundJobs((jobs) => jobs.filter((job) => job.id !== jobId)), 4200)
    } catch (error) {
      const message = error instanceof Error ? error.message : '生成失败'
      setBackgroundJobs((jobs) => jobs.map((job) => job.id === jobId ? { ...job, status: 'failed', detail: message } : job))
      showToast(message)
    }
  }

  return (
    <>
      <section className="generator-card generator-on-canvas" style={{ left: panelLeft, top: panelTop }} aria-label="AI 图片生成器">
        <div className="generator-title">
          <span><Sparkles size={15} />图片生成器</span>
          <small>{customSize[0]} × {customSize[1]}</small>
          <button onClick={() => setAiPanelOpen(false)} aria-label="收起生成器"><X size={16} /></button>
        </div>

        <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="今天我们要创作什么？" />

        <div className="generator-main-controls">
          <label><Sparkles size={13} /><select value={model} onChange={(event) => setModel(event.target.value)}>{MODEL_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
          <button className="generator-summary" onClick={() => setSettingsOpen(true)} aria-haspopup="dialog"><Settings2 size={13} />{resolution} · {ratio === 'auto' ? '自动' : ratio}<ChevronDown size={12} /></button>
        </div>

        <div className="generator-reference-row">
          <button onClick={() => fileRef.current?.click()}><ImagePlus size={15} />添加参考图</button>
          {aiReferences.length > 0 ? (
            <div className="generator-reference-list">
              {aiReferences.map((reference, index) => (
                <figure key={`${reference.layerId ?? reference.name}-${index}`} title={`${index + 1}. ${reference.name} · ${reference.width}×${reference.height}`}>
                  <img src={reference.src} alt={`参考图 ${index + 1}`} />
                  <span>{index + 1}</span>
                  <button aria-label={`移除参考图 ${index + 1}`} onClick={() => setGeneratorReferences(generatorId, (references) => references.filter((_, itemIndex) => itemIndex !== index))}><X size={10} /></button>
                </figure>
              ))}
            </div>
          ) : <small>可多选本地图片，也可从画布图片拖线连接</small>}
        </div>

        <div className="generator-footer">
          <span>预计 ~{Math.ceil(estimate)} 积分</span>
          <button className="generate-button" onClick={() => void generate()}><Sparkles size={15} />后台生成 ({Math.ceil(estimate)})</button>
        </div>
        <input
          ref={fileRef}
          className="sr-only"
          type="file"
          accept="image/*"
          multiple
          onChange={(event) => {
            const files = Array.from(event.target.files ?? [])
            event.currentTarget.value = ''
            if (files.length) void addLocalReferences(files)
          }}
        />
      </section>

      {settingsOpen && (
        <div className="generator-settings-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false) }}>
          <section className="generator-settings-dialog" role="dialog" aria-modal="true" aria-label="图像设置">
            <header><div><small>IMAGE SETTINGS</small><strong>图像设置</strong></div><button onClick={() => setSettingsOpen(false)} aria-label="关闭图像设置"><X size={16} /></button></header>
            <div className="generator-settings">
              <label>质量</label>
              <div className="generator-segments">{(['low', 'medium', 'high'] as const).map((value) => <button key={value} className={quality === value ? 'active' : ''} onClick={() => setQuality(value)}>{{ low: '低', medium: '中', high: '高' }[value]}</button>)}</div>
              <label>分辨率</label>
              <div className="generator-resolution">{(['1K', '2K'] as const).map((value) => <button key={value} className={resolution === value ? 'active' : ''} onClick={() => { setResolution(value); setCustomSize(outputFor(ratio, value, firstReference)) }}>{value}</button>)}</div>
              <label>自定义尺寸</label>
              <div className="generator-custom-size">
                <span>宽<input type="number" min={256} max={3840} step={16} value={customSize[0]} onChange={(event) => setCustomSize([Number(event.target.value), customSize[1]])} /></span>
                <Link2 size={13} />
                <span>高<input type="number" min={256} max={3840} step={16} value={customSize[1]} onChange={(event) => setCustomSize([customSize[0], Number(event.target.value)])} /></span>
              </div>
              <small>最大 3840×3840 · 最小 256×256 · 自动比例跟随第一张参考图</small>
              <label>格式</label>
              <div className="generator-ratios">
                <button className={ratio === 'auto' ? 'active' : ''} disabled={!firstReference} onClick={() => changeRatio('auto')}><i className="auto-ratio">A</i>自动<small>{firstReference ? fitReferenceSize(firstReference).join('×') : '需参考图'}</small></button>
                {(Object.keys(RATIOS) as RatioKey[]).map((value) => <button key={value} className={ratio === value ? 'active' : ''} onClick={() => changeRatio(value)}><i style={{ aspectRatio: value.replace(':', '/') }} />{value}<small>{fixedOutput(value, resolution).join('×')}</small></button>)}
              </div>
              <label>生成数量</label>
              <div className="generator-quantity">{Array.from({ length: 10 }, (_, index) => index + 1).map((value) => <button key={value} className={quantity === value ? 'active' : ''} onClick={() => setQuantity(value)}>{value}张</button>)}</div>
            </div>
            <footer><span>{resolution} · {ratio === 'auto' ? '自动' : ratio} · {quantity} 张</span><button onClick={() => setSettingsOpen(false)}>完成</button></footer>
          </section>
        </div>
      )}
    </>
  )
}
