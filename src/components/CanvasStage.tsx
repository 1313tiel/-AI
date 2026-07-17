import { useEffect, useMemo, useRef, useState } from 'react'
import Konva from 'konva'
import { Circle, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Text, Transformer } from 'react-konva'
import { BoxSelect, CheckCircle2, CircleAlert, Grid2X2, ImageMinus, Layers2, LoaderCircle, MousePointer2, Scissors, Sparkles, UploadCloud, WandSparkles } from 'lucide-react'
import { useEditorStore } from '../store'
import type { CanvasLayer, SelectionRect } from '../types'
import { cropLayer, fileToDataUrl, loadImage, makeId, normalizeSource, sourceToBlob, splitTransparentComponents } from '../lib/images'
import { getEndpointForModel, loadAiConfig, runImageEdit } from '../lib/api'
import { deliverBackgroundLayer } from '../lib/backgroundResults'
import { FreeExtractPanel } from './FreeExtractPanel'

interface FreeExtractRegion {
  id: number
  color: string
  rect: SelectionRect
}

interface ReferenceLinkDrag {
  layerId: string
  start: { x: number; y: number }
  current: { x: number; y: number }
}

const FREE_EXTRACT_COLORS = ['#3987ff', '#ffab00', '#00d879', '#ff4f9a', '#a855f7', '#00c4d6', '#ff6b35', '#e6f14a']

function CanvasImage({ layer, selected, interactive, onSelect }: { layer: CanvasLayer; selected: boolean; interactive: boolean; onSelect: () => void }) {
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [hovered, setHovered] = useState(false)
  const updateLayer = useEditorStore((state) => state.updateLayer)
  const setTool = useEditorStore((state) => state.setTool)
  useEffect(() => {
    let active = true
    loadImage(layer.src).then((loaded) => active && setImage(loaded)).catch(() => undefined)
    return () => { active = false }
  }, [layer.src])
  if (!image || !layer.visible) return null
  return (
    <KonvaImage
      id={`node-${layer.id}`}
      image={image}
      x={layer.x}
      y={layer.y}
      width={layer.width}
      height={layer.height}
      opacity={layer.opacity}
      draggable={!layer.locked}
      listening={interactive}
      stroke={hovered && !selected ? '#8cf000' : undefined}
      strokeWidth={1.5}
      strokeScaleEnabled={false}
      shadowColor={selected || hovered ? '#8cf000' : 'transparent'}
      shadowBlur={selected ? 8 : hovered ? 5 : 0}
      shadowOpacity={0.35}
      onMouseDown={(event) => { event.cancelBubble = true; onSelect() }}
      onTouchStart={(event) => { event.cancelBubble = true; onSelect() }}
      onDragStart={(event) => { event.cancelBubble = true; onSelect() }}
      onMouseEnter={(event) => { setHovered(true); event.target.getStage()!.container().style.cursor = layer.locked ? 'default' : 'move' }}
      onMouseLeave={(event) => { setHovered(false); event.target.getStage()!.container().style.cursor = '' }}
      onClick={(event) => { event.cancelBubble = true; onSelect() }}
      onTap={(event) => { event.cancelBubble = true; onSelect() }}
      onDragEnd={(event) => { updateLayer(layer.id, { x: event.target.x(), y: event.target.y() }); setTool('select') }}
      onTransformEnd={(event) => {
        const node = event.target
        const scaleX = node.scaleX()
        const scaleY = node.scaleY()
        node.scaleX(1)
        node.scaleY(1)
        updateLayer(layer.id, {
          x: node.x(), y: node.y(),
          width: Math.max(20, node.width() * scaleX),
          height: Math.max(20, node.height() * scaleY),
        })
      }}
    />
  )
}

function normalizeRect(start: { x: number; y: number }, end: { x: number; y: number }): SelectionRect {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) }
}

function clampRect(rect: SelectionRect, bounds: SelectionRect): SelectionRect {
  const x = Math.max(bounds.x, Math.min(rect.x, bounds.x + bounds.width - 8))
  const y = Math.max(bounds.y, Math.min(rect.y, bounds.y + bounds.height - 8))
  return {
    x,
    y,
    width: Math.max(8, Math.min(rect.width, bounds.x + bounds.width - x)),
    height: Math.max(8, Math.min(rect.height, bounds.y + bounds.height - y)),
  }
}

function referencePorts(layer: CanvasLayer, frame: SelectionRect) {
  const sourceOnLeft = layer.x + layer.width / 2 <= frame.x + frame.width / 2
  return {
    source: { x: sourceOnLeft ? layer.x + layer.width : layer.x, y: layer.y + layer.height / 2 },
    target: { x: sourceOnLeft ? frame.x : frame.x + frame.width, y: frame.y + frame.height / 2 },
  }
}

function curvedLinkPoints(start: { x: number; y: number }, end: { x: number; y: number }) {
  const direction = end.x >= start.x ? 1 : -1
  const bend = Math.max(48, Math.abs(end.x - start.x) * .42)
  return [start.x, start.y, start.x + bend * direction, start.y, end.x - bend * direction, end.y, end.x, end.y]
}

function FreeRegionBox({ region, bounds, active, chosen, cameraScale, onActivate, onChange, onToggle, onRemove }: {
  region: FreeExtractRegion
  bounds: SelectionRect
  active: boolean
  chosen: boolean
  cameraScale: number
  onActivate: () => void
  onChange: (rect: SelectionRect) => void
  onToggle: () => void
  onRemove: () => void
}) {
  const nodeRef = useRef<Konva.Rect>(null)
  const transformerRef = useRef<Konva.Transformer>(null)
  const unit = 1 / cameraScale
  const controlRadius = 17 * unit

  useEffect(() => {
    if (!active || !nodeRef.current || !transformerRef.current) return
    transformerRef.current.nodes([nodeRef.current])
    transformerRef.current.getLayer()?.batchDraw()
  }, [active, region.rect])

  return (
    <>
      <Rect
        ref={nodeRef}
        {...region.rect}
        fill={`${region.color}16`}
        stroke={region.color}
        strokeWidth={active ? 2 : 1.4}
        strokeScaleEnabled={false}
        draggable
        dragBoundFunc={(position) => {
          const next = clampRect({ ...region.rect, x: position.x, y: position.y }, bounds)
          return { x: next.x, y: next.y }
        }}
        onMouseDown={(event) => { event.cancelBubble = true; onActivate() }}
        onTouchStart={(event) => { event.cancelBubble = true; onActivate() }}
        onDragMove={(event) => onChange(clampRect({ ...region.rect, x: event.target.x(), y: event.target.y() }, bounds))}
        onTransformEnd={(event) => {
          const node = event.target
          const next = clampRect({
            x: node.x(), y: node.y(),
            width: node.width() * node.scaleX(),
            height: node.height() * node.scaleY(),
          }, bounds)
          node.scaleX(1)
          node.scaleY(1)
          onChange(next)
        }}
      />

      <Group x={region.rect.x} y={region.rect.y} listening={false}>
        <Circle radius={10 * unit} fill={region.color} />
        <Text x={-10 * unit} y={-5.5 * unit} width={20 * unit} height={11 * unit} text={String(region.id)} align="center" fontSize={11 * unit} fontStyle="bold" fill="#fff" />
      </Group>

      <Group
        x={region.rect.x + region.rect.width / 2}
        y={region.rect.y + region.rect.height / 2}
        onMouseDown={(event) => { event.cancelBubble = true }}
        onClick={(event) => { event.cancelBubble = true; onToggle() }}
        onTap={(event) => { event.cancelBubble = true; onToggle() }}
      >
        <Circle radius={controlRadius} fill={chosen ? '#8cf000' : '#111315'} stroke="#081000" strokeWidth={1.5 * unit} shadowColor="#000" shadowBlur={8 * unit} shadowOpacity={.45} />
        <Text x={-controlRadius} y={-9 * unit} width={controlRadius * 2} height={18 * unit} text={chosen ? '✓' : '+'} align="center" fontSize={21 * unit} fontStyle="bold" fill={chosen ? '#071000' : '#8cf000'} />
      </Group>

      <Group
        x={region.rect.x + region.rect.width}
        y={region.rect.y}
        onMouseDown={(event) => { event.cancelBubble = true }}
        onClick={(event) => { event.cancelBubble = true; onRemove() }}
        onTap={(event) => { event.cancelBubble = true; onRemove() }}
      >
        <Circle radius={10 * unit} fill="#111315" stroke="#fff" strokeWidth={1.2 * unit} />
        <Text x={-10 * unit} y={-7 * unit} width={20 * unit} height={14 * unit} text="×" align="center" fontSize={14 * unit} fill="#fff" />
      </Group>

      {active && (
        <Transformer
          ref={transformerRef}
          rotateEnabled={false}
          flipEnabled={false}
          keepRatio={false}
          enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
          anchorFill="#fff"
          anchorStroke={region.color}
          anchorStrokeWidth={1.5}
          anchorSize={9}
          anchorCornerRadius={9}
          borderStroke={region.color}
          borderStrokeWidth={1.5}
          boundBoxFunc={(oldBox, newBox) => {
            if (newBox.width < 16 || newBox.height < 16) return oldBox
            return { ...clampRect(newBox, bounds), rotation: newBox.rotation }
          }}
        />
      )}
    </>
  )
}

export function CanvasStage() {
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const transformerRef = useRef<Konva.Transformer>(null)
  const cropRef = useRef<Konva.Rect>(null)
  const cropTransformerRef = useRef<Konva.Transformer>(null)
  const aiFrameTransformerRef = useRef<Konva.Transformer>(null)
  const handledGeneratorCreate = useRef(0)
  const [size, setSize] = useState({ width: 900, height: 700 })
  const [menuOpen, setMenuOpen] = useState(false)
  const [splitMenuOpen, setSplitMenuOpen] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const dragDepth = useRef(0)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null)
  const [selection, setSelection] = useState<SelectionRect | null>(null)
  const [cropRect, setCropRect] = useState<SelectionRect | null>(null)
  const [splitGuides, setSplitGuides] = useState<{ vertical: number[]; horizontal: number[] } | null>(null)
  const [activeGuide, setActiveGuide] = useState<{ axis: 'vertical' | 'horizontal'; index: number } | null>(null)
  const [freeRegions, setFreeRegions] = useState<FreeExtractRegion[]>([])
  const [activeFreeRegionId, setActiveFreeRegionId] = useState<number | null>(null)
  const [selectedFreeRegionIds, setSelectedFreeRegionIds] = useState<number[]>([])
  const [referenceLinkDrag, setReferenceLinkDrag] = useState<ReferenceLinkDrag | null>(null)
  const layers = useEditorStore((state) => state.layers)
  const selectedId = useEditorStore((state) => state.selectedId)
  const camera = useEditorStore((state) => state.camera)
  const tool = useEditorStore((state) => state.tool)
  const leftOpen = useEditorStore((state) => state.leftOpen)
  const rightOpen = useEditorStore((state) => state.rightOpen)
  const focusRequest = useEditorStore((state) => state.focusRequest)
  const generators = useEditorStore((state) => state.generators)
  const selectedGeneratorId = useEditorStore((state) => state.selectedGeneratorId)
  const generatorCreateToken = useEditorStore((state) => state.generatorCreateToken)
  const backgroundJobs = useEditorStore((state) => state.backgroundJobs)
  const activeSceneId = useEditorStore((state) => state.activeSceneId)
  const projectId = useEditorStore((state) => state.projectId)
  const selectLayer = useEditorStore((state) => state.selectLayer)
  const setCamera = useEditorStore((state) => state.setCamera)
  const setTool = useEditorStore((state) => state.setTool)
  const addGenerator = useEditorStore((state) => state.addGenerator)
  const transformGenerator = useEditorStore((state) => state.transformGenerator)
  const selectGenerator = useEditorStore((state) => state.selectGenerator)
  const setAiPanelOpen = useEditorStore((state) => state.setAiPanelOpen)
  const setGeneratorReferences = useEditorStore((state) => state.setGeneratorReferences)
  const setBackgroundJobs = useEditorStore((state) => state.setBackgroundJobs)
  const openCutout = useEditorStore((state) => state.openCutout)
  const addLayer = useEditorStore((state) => state.addLayer)
  const addAsset = useEditorStore((state) => state.addAsset)
  const replaceLayerWithLayers = useEditorStore((state) => state.replaceLayerWithLayers)
  const setBusy = useEditorStore((state) => state.setBusy)
  const showToast = useEditorStore((state) => state.showToast)
  const selectedLayer = useMemo(() => layers.find((layer) => layer.id === selectedId) ?? null, [layers, selectedId])
  const activeGenerator = useMemo(() => generators.find((generator) => generator.id === selectedGeneratorId) ?? null, [generators, selectedGeneratorId])
  const aiFrame = activeGenerator?.frame ?? null
  const aiReferences = activeGenerator?.references ?? []
  const freeAspectRatio = useMemo(() => {
    if (!selectedLayer) return '1:1'
    const width = Math.max(1, Math.round(selectedLayer.width))
    const height = Math.max(1, Math.round(selectedLayer.height))
    const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
    const divisor = gcd(width, height)
    const ratioWidth = width / divisor
    const ratioHeight = height / divisor
    return ratioWidth > 24 || ratioHeight > 24 ? `${(width / height).toFixed(2)}:1` : `${ratioWidth}:${ratioHeight}`
  }, [selectedLayer])

  const importDroppedFiles = async (files: File[], clientX: number, clientY: number) => {
    const rect = hostRef.current?.getBoundingClientRect()
    if (!rect) return
    const worldX = (clientX - rect.left - camera.x) / camera.scale
    const worldY = (clientY - rect.top - camera.y) / camera.scale
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (!images.length) return showToast('请拖入 PNG、JPG、WEBP、GIF 或 SVG 图片')
    let added = 0
    for (const [index, file] of images.entries()) {
      try {
        const src = await fileToDataUrl(file)
        const image = await loadImage(src)
        const fit = Math.min(1, 620 / image.naturalWidth, 620 / image.naturalHeight)
        const width = image.naturalWidth * fit
        const height = image.naturalHeight * fit
        addAsset({ id: makeId('asset'), name: file.name, src, width: image.naturalWidth, height: image.naturalHeight })
        addLayer({
          id: makeId('layer'), name: file.name, kind: 'image', src,
          x: worldX - width / 2 + index * 28, y: worldY - height / 2 + index * 28,
          width, height, visible: true, locked: false, opacity: 1, createdAt: Date.now() + index,
        })
        added += 1
      } catch (error) {
        showToast(error instanceof Error ? error.message : '图片拖入失败')
      }
    }
    if (added) showToast(added === 1 ? '图片已放入画布' : `${added} 张图片已放入画布`)
  }

  useEffect(() => {
    if (!hostRef.current) return
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(hostRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const transformer = transformerRef.current
    const stage = stageRef.current
    if (!transformer || !stage || !selectedLayer || selectedLayer.locked || tool !== 'select') {
      transformer?.nodes([])
      return
    }
    const node = stage.findOne(`#node-${selectedLayer.id}`)
    transformer.nodes(node ? [node] : [])
    transformer.getLayer()?.batchDraw()
  }, [selectedLayer, tool, layers])

  useEffect(() => {
    const transformer = cropTransformerRef.current
    const node = cropRef.current
    if (tool !== 'crop' || !cropRect || !node) {
      transformer?.nodes([])
      return
    }
    transformer?.nodes([node])
    transformer?.getLayer()?.batchDraw()
  }, [cropRect, tool])

  useEffect(() => {
    if (generatorCreateToken === handledGeneratorCreate.current) return
    handledGeneratorCreate.current = generatorCreateToken
    const worldSize = 360
    const cascadeOffset = (generators.length % 6) * 32
    const id = makeId('ai-generator')
    addGenerator({
      id,
      frame: {
        x: (size.width / 2 - camera.x) / camera.scale - worldSize / 2 + cascadeOffset,
        y: (size.height * .42 - camera.y) / camera.scale - worldSize / 2 + cascadeOffset,
        width: worldSize,
        height: worldSize,
      },
      references: [],
    })
    selectLayer(null)
  }, [addGenerator, camera.scale, camera.x, camera.y, generatorCreateToken, generators.length, selectLayer, size.height, size.width])

  useEffect(() => {
    const transformer = aiFrameTransformerRef.current
    const stage = stageRef.current
    const node = selectedGeneratorId ? stage?.findOne(`#generator-${selectedGeneratorId}`) : null
    if (!aiFrame || !node || tool !== 'ai-paint') {
      transformer?.nodes([])
      return
    }
    transformer?.nodes([node])
    transformer?.getLayer()?.batchDraw()
  }, [aiFrame, generators, selectedGeneratorId, tool])

  useEffect(() => {
    if (tool !== 'crop') setCropRect(null)
    if (tool !== 'split') { setSplitGuides(null); setActiveGuide(null) }
    if (tool !== 'select') { setMenuOpen(false); setSplitMenuOpen(false) }
    if (tool !== 'free-extract') {
      setFreeRegions([])
      setActiveFreeRegionId(null)
      setSelectedFreeRegionIds([])
    }
  }, [tool])

  useEffect(() => {
    setMenuOpen(false)
    setSplitMenuOpen(false)
  }, [selectedId])

  useEffect(() => {
    if (tool !== 'split' || !activeGuide || !splitGuides) return
    const onDeleteGuide = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      event.preventDefault()
      event.stopPropagation()
      const values = splitGuides[activeGuide.axis].filter((_, index) => index !== activeGuide.index)
      setSplitGuides({ ...splitGuides, [activeGuide.axis]: values })
      setActiveGuide(null)
      showToast('分割线已删除')
    }
    document.addEventListener('keydown', onDeleteGuide, true)
    return () => document.removeEventListener('keydown', onDeleteGuide, true)
  }, [activeGuide, showToast, splitGuides, tool])

  useEffect(() => {
    if (!focusRequest) return
    const layer = layers.find((item) => item.id === focusRequest.id)
    if (!layer) return
    const leftInset = leftOpen ? 310 : 24
    const rightInset = rightOpen ? 360 : 24
    const topInset = 28
    const bottomInset = 86
    const usableWidth = Math.max(220, size.width - leftInset - rightInset)
    const usableHeight = Math.max(180, size.height - topInset - bottomInset)
    const fitScale = Math.min((usableWidth - 72) / layer.width, (usableHeight - 72) / layer.height)
    const scale = Math.max(.08, Math.min(1, fitScale))
    const centerX = leftInset + usableWidth / 2
    const centerY = topInset + usableHeight / 2
    setCamera({
      scale,
      x: centerX - (layer.x + layer.width / 2) * scale,
      y: centerY - (layer.y + layer.height / 2) * scale,
    })
  }, [focusRequest?.token, leftOpen, rightOpen, size.height, size.width, setCamera])

  const pointerInWorld = () => {
    const pointer = stageRef.current?.getPointerPosition()
    if (!pointer) return null
    return { x: (pointer.x - camera.x) / camera.scale, y: (pointer.y - camera.y) / camera.scale }
  }

  const finishReferenceLink = async () => {
    if (!referenceLinkDrag) return
    const point = pointerInWorld()
    const sourceLayer = layers.find((layer) => layer.id === referenceLinkDrag.layerId)
    const targetGenerator = point ? [...generators].reverse().find((generator) => (
      point.x >= generator.frame.x && point.x <= generator.frame.x + generator.frame.width
      && point.y >= generator.frame.y && point.y <= generator.frame.y + generator.frame.height
    )) : null
    if (sourceLayer && targetGenerator) {
      if (targetGenerator.references.some((reference) => reference.layerId === sourceLayer.id)) {
        showToast(`${sourceLayer.name} 已经是参考图`)
        setReferenceLinkDrag(null)
        return
      }
      if (targetGenerator.references.length >= 8) {
        showToast('最多连接 8 张参考图')
        setReferenceLinkDrag(null)
        return
      }
      const image = await loadImage(sourceLayer.src)
      setGeneratorReferences(targetGenerator.id, (references) => [...references, {
        src: sourceLayer.src,
        layerId: sourceLayer.id,
        name: sourceLayer.name,
        width: image.naturalWidth,
        height: image.naturalHeight,
      }])
      selectGenerator(targetGenerator.id)
      setAiPanelOpen(true)
      showToast(`${sourceLayer.name} 已连接为参考图`)
    }
    setReferenceLinkDrag(null)
  }

  const beginCrop = () => {
    if (!selectedLayer) return showToast('请先选择要裁剪的图层')
    setMenuOpen(false)
    setSplitMenuOpen(false)
    setCropRect({ x: selectedLayer.x, y: selectedLayer.y, width: selectedLayer.width, height: selectedLayer.height })
    setTool('crop')
  }

  const applyCrop = async () => {
    if (!selectedLayer || !cropRect) return
    try {
      const crop = await cropLayer(selectedLayer, cropRect)
      useEditorStore.getState().updateLayer(selectedLayer.id, { src: crop.src, x: crop.x, y: crop.y, width: crop.width, height: crop.height })
      setTool('select')
      showToast('裁剪已应用，可按 Ctrl+Z 恢复')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '裁剪失败')
    }
  }

  const beginManualSplit = () => {
    if (!selectedLayer) return showToast('请先选择要拆分的图层')
    setMenuOpen(false)
    setSplitMenuOpen(false)
    setSplitGuides({
      vertical: [selectedLayer.x + selectedLayer.width / 2],
      horizontal: [selectedLayer.y + selectedLayer.height / 2],
    })
    setTool('split')
  }

  const addSplitGuide = (axis: 'vertical' | 'horizontal', position?: number) => {
    if (!selectedLayer || !splitGuides) return
    const current = splitGuides[axis]
    if (current.length >= 7) return showToast('单个方向最多添加 7 条分割线')
    const start = axis === 'vertical' ? selectedLayer.x : selectedLayer.y
    const length = axis === 'vertical' ? selectedLayer.width : selectedLayer.height
    const next = position ?? start + length * ((current.length + 1) / (current.length + 2))
    setSplitGuides({ ...splitGuides, [axis]: [...current, Math.max(start + 8, Math.min(start + length - 8, next))].sort((a, b) => a - b) })
  }

  const moveSplitGuide = (axis: 'vertical' | 'horizontal', index: number, value: number) => {
    if (!selectedLayer || !splitGuides) return
    const start = axis === 'vertical' ? selectedLayer.x : selectedLayer.y
    const length = axis === 'vertical' ? selectedLayer.width : selectedLayer.height
    const values = [...splitGuides[axis]]
    values[index] = Math.max(start + 8, Math.min(start + length - 8, value))
    setSplitGuides({ ...splitGuides, [axis]: values })
  }

  const applySplit = async () => {
    if (!selectedLayer || !splitGuides) return
    const columns = [selectedLayer.x, ...splitGuides.vertical.slice().sort((a, b) => a - b), selectedLayer.x + selectedLayer.width]
    const rows = [selectedLayer.y, ...splitGuides.horizontal.slice().sort((a, b) => a - b), selectedLayer.y + selectedLayer.height]
    setBusy('正在创建拆分图层…')
    try {
      const pieces: CanvasLayer[] = []
      let part = 1
      for (let row = 0; row < rows.length - 1; row += 1) {
        for (let column = 0; column < columns.length - 1; column += 1) {
          const rect = { x: columns[column], y: rows[row], width: columns[column + 1] - columns[column], height: rows[row + 1] - rows[row] }
          const crop = await cropLayer(selectedLayer, rect)
          pieces.push({
            id: makeId('split'), name: `${selectedLayer.name} · Part ${part}`, kind: 'image', src: crop.src,
            x: crop.x, y: crop.y, width: crop.width, height: crop.height,
            visible: true, locked: false, opacity: selectedLayer.opacity, createdAt: Date.now() + part,
          })
          part += 1
        }
      }
      replaceLayerWithLayers(selectedLayer.id, pieces)
      setTool('select')
      showToast(`已拆分为 ${pieces.length} 个独立图层`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : '手动拆分失败')
    } finally {
      setBusy(null)
    }
  }

  const performAiExtract = async (kind: 'background' | 'ui', layer = selectedLayer) => {
    if (!layer) return showToast('请先选择一张图片')
    if (!activeSceneId || !projectId) return
    const originSceneId = activeSceneId
    const originProjectId = projectId
    const config = loadAiConfig()
    if (!config.apiKey) return showToast('请先在右侧 AI 设置中填写并保存 API Key')
    const label = kind === 'background' ? 'AI 提取背景' : 'AI 提取 UI 元素'
    const jobId = makeId(`${kind}-extract-job`)
    setMenuOpen(false)
    setSplitMenuOpen(false)
    setBackgroundJobs((jobs) => [...jobs, {
      id: jobId,
      layerId: layer.id,
      label,
      status: 'working',
      detail: kind === 'background' ? '正在重建干净背景' : '正在识别并拆分 UI 元素',
      sceneId: originSceneId,
    }])
    setTool('select')
    showToast(`${label}已转入后台，可继续操作画布`)
    try {
      const prompt = kind === 'background'
        ? 'Reconstruct only the clean background of this image. Remove every foreground character, object, text, button, icon and UI overlay. Preserve the original canvas size, perspective, lighting and visual style. Return one complete background image without borders.'
        : 'Extract all visible interface elements, buttons, icons, labels, cards and decorative UI graphics from this screenshot. Keep their original appearance and original positions. Remove the background completely and return a PNG with true transparent background. Do not redraw or invent elements.'
      const result = await runImageEdit({ image: await sourceToBlob(layer.src), prompt, model: config.model, apiKey: config.apiKey, endpoint: getEndpointForModel(config, config.model) })
      const source = await normalizeSource(result)
      if (kind === 'background') {
        await deliverBackgroundLayer(originProjectId, originSceneId, { ...layer, id: makeId('background'), name: `${layer.name} · 背景`, src: source, locked: false, createdAt: Date.now() })
        setBackgroundJobs((jobs) => jobs.map((job) => job.id === jobId ? { ...job, status: 'complete', detail: '背景已作为独立图层加入画布' } : job))
        showToast('提取背景完成')
      } else {
        const resultImage = await loadImage(source)
        const pieces = await splitTransparentComponents(source)
        const ratioX = layer.width / resultImage.naturalWidth
        const ratioY = layer.height / resultImage.naturalHeight
        await Promise.all(pieces.map((piece, index) => deliverBackgroundLayer(originProjectId, originSceneId, {
          id: makeId('ui'), name: `${layer.name} · UI ${index + 1}`, kind: 'image', src: piece.src,
          x: layer.x + piece.offsetX * ratioX, y: layer.y + piece.offsetY * ratioY,
          width: piece.width * ratioX, height: piece.height * ratioY,
          visible: true, locked: false, opacity: 1, createdAt: Date.now() + index,
        })))
        const detail = pieces.length > 1 ? `已生成 ${pieces.length} 个 UI 图层` : '已生成 1 个 UI 图层'
        setBackgroundJobs((jobs) => jobs.map((job) => job.id === jobId ? { ...job, status: 'complete', detail } : job))
        showToast(detail)
      }
      window.setTimeout(() => setBackgroundJobs((jobs) => jobs.filter((job) => job.id !== jobId)), 4200)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI 处理失败'
      setBackgroundJobs((jobs) => jobs.map((job) => job.id === jobId ? { ...job, status: 'failed', detail: message } : job))
      showToast(message)
    }
  }

  const beginFreeExtract = () => {
    if (!selectedLayer) return showToast('请先选择一张图片')
    setMenuOpen(false)
    setSplitMenuOpen(false)
    setSelection(null)
    setDragStart(null)
    setFreeRegions([])
    setSelectedFreeRegionIds([])
    setActiveFreeRegionId(null)
    setTool('free-extract')
    showToast('在图片上拖动框选区域，最多可添加 8 个')
  }

  const toggleFreeRegion = (id: number) => {
    setSelectedFreeRegionIds((ids) => ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id])
  }

  const removeFreeRegion = (id: number) => {
    setFreeRegions((regions) => regions.filter((region) => region.id !== id))
    setSelectedFreeRegionIds((ids) => ids.filter((value) => value !== id))
    setActiveFreeRegionId((active) => active === id ? null : active)
  }

  const addFreeRegion = (rect: SelectionRect) => {
    if (!selectedLayer) return
    if (freeRegions.length >= FREE_EXTRACT_COLORS.length) return showToast('自由提取最多添加 8 个区域')
    const clamped = clampRect(rect, selectedLayer)
    if (clamped.width < 8 || clamped.height < 8) return
    const usedIds = new Set(freeRegions.map((region) => region.id))
    const id = FREE_EXTRACT_COLORS.findIndex((_, index) => !usedIds.has(index + 1)) + 1
    const region = { id, color: FREE_EXTRACT_COLORS[id - 1], rect: clamped }
    setFreeRegions((regions) => [...regions, region])
    setSelectedFreeRegionIds((ids) => [...ids, id])
    setActiveFreeRegionId(id)
  }

  const runFreeExtraction = async (options: { ids: number[]; model: string; outputSize: number; quality: 'low' | 'medium' | 'high'; notes: string }) => {
    if (!selectedLayer) return
    if (!activeSceneId || !projectId) return
    const originSceneId = activeSceneId
    const originProjectId = projectId
    const targets = freeRegions.filter((region) => options.ids.includes(region.id))
    if (!targets.length) return showToast('请至少框选一个提取区域')
    const config = loadAiConfig()
    if (!config.apiKey) return showToast('请先在右侧 AI 设置中填写并保存 API Key')

    const sourceLayer = selectedLayer
    const jobId = makeId('free-extract-job')
    setBackgroundJobs((jobs) => [...jobs, { id: jobId, layerId: sourceLayer.id, label: 'AI 自由提取', status: 'working', detail: `正在识别 ${targets.length} 个区域`, sceneId: originSceneId }])
    setTool('select')
    showToast('自由提取已转入后台，可继续操作画布')
    try {
      const sourceImage = await loadImage(sourceLayer.src)
      const scaleX = sourceImage.naturalWidth / sourceLayer.width
      const scaleY = sourceImage.naturalHeight / sourceLayer.height
      const boxes = targets.map((region) => {
        const x = Math.max(0, Math.round((region.rect.x - sourceLayer.x) * scaleX))
        const y = Math.max(0, Math.round((region.rect.y - sourceLayer.y) * scaleY))
        const width = Math.min(sourceImage.naturalWidth - x, Math.round(region.rect.width * scaleX))
        const height = Math.min(sourceImage.naturalHeight - y, Math.round(region.rect.height * scaleY))
        const centerX = Math.round((x + width / 2) / sourceImage.naturalWidth * 1000) / 10
        const centerY = Math.round((y + height / 2) / sourceImage.naturalHeight * 1000) / 10
        return `#${region.id}: x=${x}, y=${y}, width=${width}, height=${height}; center=${centerX}% from left, ${centerY}% from top`
      })
      const prompt = [
        'Perform semantic object extraction on the FULL source image. The selection boxes below are location hints only, not crop boundaries.',
        'For every box, identify the complete meaningful object that intersects or is pointed to by that box. Recover and keep the whole object even when the box covers only a small fragment. Inspect pixels outside every box to complete heads, limbs, decorations, text, shadows and connected parts.',
        'If several boxes point to parts of the same object, include that object only once. Preserve original pixels, proportions, colors, sharp text and anti-aliased edges. Never stretch, redesign or truncate an object at a box edge.',
        `Return ONE PNG with true transparency, exactly ${sourceImage.naturalWidth}x${sourceImage.naturalHeight} and the same aspect ratio as the source. Keep all extracted objects together on this single transparent canvas at their original positions. Everything else must be fully transparent. Do not draw selection boxes, labels, guides or new content.`,
        `Selection boxes in source pixel coordinates:\n${boxes.join('\n')}`,
        options.notes.trim() ? `Additional user notes: ${options.notes.trim()}` : '',
        `Requested processing quality: ${options.quality}. Preferred long edge: ${options.outputSize}px, but preserving the source aspect ratio and complete objects is more important.`,
      ].filter(Boolean).join('\n\n')
      const result = await runImageEdit({
        image: await sourceToBlob(sourceLayer.src),
        prompt,
        model: options.model,
        apiKey: config.apiKey,
        endpoint: getEndpointForModel(config, options.model),
      })
      const src = await normalizeSource(result)
      const resultImage = await loadImage(src)
      const sourceAspect = sourceLayer.width / sourceLayer.height
      const resultAspect = resultImage.naturalWidth / resultImage.naturalHeight
      const aspectMismatch = Math.abs(sourceAspect - resultAspect) / sourceAspect > .05
      const width = aspectMismatch && resultAspect < sourceAspect ? sourceLayer.height * resultAspect : sourceLayer.width
      const height = aspectMismatch && resultAspect > sourceAspect ? sourceLayer.width / resultAspect : sourceLayer.height
      await deliverBackgroundLayer(originProjectId, originSceneId, {
        id: makeId('extract'), name: `${sourceLayer.name} · 自由提取 (${targets.length})`, kind: 'image', src,
        x: sourceLayer.x + (sourceLayer.width - width) / 2,
        y: sourceLayer.y + (sourceLayer.height - height) / 2,
        width, height,
        visible: true, locked: false, opacity: 1, createdAt: Date.now(),
      })
      setBackgroundJobs((jobs) => jobs.map((job) => job.id === jobId ? { ...job, status: 'complete', detail: `已生成 1 张透明图，包含 ${targets.length} 个选区` } : job))
      showToast('自由提取完成：已合成为一个透明图层')
      window.setTimeout(() => setBackgroundJobs((jobs) => jobs.filter((job) => job.id !== jobId)), 4200)
    } catch (error) {
      const message = error instanceof Error ? error.message : '自由提取失败'
      setBackgroundJobs((jobs) => jobs.map((job) => job.id === jobId ? { ...job, status: 'failed', detail: message } : job))
      showToast(message)
    }
  }

  const finishRegion = async (rect: SelectionRect) => {
    if (!selectedLayer) return
    try {
      const crop = await cropLayer(selectedLayer, rect)
      addLayer({
        id: makeId('manual'), name: `${selectedLayer.name} · 手动图层`, kind: 'image', src: crop.src,
        x: crop.x, y: crop.y, width: crop.width, height: crop.height,
        visible: true, locked: false, opacity: 1, createdAt: Date.now(),
      })
      showToast('选区已创建为独立图层')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '选区处理失败')
    } finally {
      setBusy(null)
      setTool('select')
      setSelection(null)
      setDragStart(null)
    }
  }

  const quickbarStyle = selectedLayer ? {
    left: Math.max(8, selectedLayer.x * camera.scale + camera.x),
    top: Math.max(8, selectedLayer.y * camera.scale + camera.y - 48),
  } : undefined

  return (
    <div
      ref={hostRef}
      className={`stage-host tool-${tool} ${dragActive ? 'is-dragging-file' : ''}`}
      onDragEnter={(event) => { event.preventDefault(); dragDepth.current += 1; if (Array.from(event.dataTransfer.types).includes('Files')) setDragActive(true) }}
      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }}
      onDragLeave={(event) => { event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragActive(false) }}
      onDrop={(event) => {
        event.preventDefault()
        dragDepth.current = 0
        setDragActive(false)
        void importDroppedFiles(Array.from(event.dataTransfer.files), event.clientX, event.clientY)
      }}
    >
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        x={camera.x}
        y={camera.y}
        scaleX={camera.scale}
        scaleY={camera.scale}
        draggable={tool === 'pan'}
        onDragEnd={(event) => {
          if (event.target === event.target.getStage()) {
            setCamera({ ...camera, x: event.target.x(), y: event.target.y() })
            setTool('select')
          }
        }}
        onWheel={(event) => {
          event.evt.preventDefault()
          const pointer = stageRef.current?.getPointerPosition()
          if (!pointer) return
          const oldScale = camera.scale
          const point = { x: (pointer.x - camera.x) / oldScale, y: (pointer.y - camera.y) / oldScale }
          const next = Math.max(0.08, Math.min(4, event.evt.deltaY > 0 ? oldScale / 1.08 : oldScale * 1.08))
          setCamera({ scale: next, x: pointer.x - point.x * next, y: pointer.y - point.y * next })
        }}
        onMouseDown={(event) => {
          if (tool === 'free-extract' || tool === 'manual-layer') {
            const point = pointerInWorld()
            if (point && selectedLayer && point.x >= selectedLayer.x && point.x <= selectedLayer.x + selectedLayer.width && point.y >= selectedLayer.y && point.y <= selectedLayer.y + selectedLayer.height) {
              if (tool === 'free-extract' && freeRegions.length >= FREE_EXTRACT_COLORS.length) return showToast('自由提取最多添加 8 个区域')
              setActiveFreeRegionId(null)
              setDragStart(point)
              setSelection({ ...point, width: 0, height: 0 })
            }
            return
          }
          if (event.target === event.target.getStage() && tool === 'select') selectLayer(null)
        }}
        onMouseMove={() => {
          const point = pointerInWorld()
          if (referenceLinkDrag) {
            if (point) setReferenceLinkDrag((current) => current ? { ...current, current: point } : null)
            return
          }
          if (!dragStart || (tool !== 'free-extract' && tool !== 'manual-layer')) return
          if (point && selectedLayer) setSelection(clampRect(normalizeRect(dragStart, point), selectedLayer))
        }}
        onMouseUp={() => {
          if (referenceLinkDrag) {
            void finishReferenceLink()
            return
          }
          if (!dragStart || !selection) return
          const rect = selection
          setDragStart(null)
          setSelection(null)
          if (rect.width <= 4 || rect.height <= 4) return
          if (tool === 'free-extract') addFreeRegion(rect)
          else void finishRegion(rect)
        }}
        onDblClick={(event) => {
          if (tool !== 'split' || !selectedLayer) return
          const point = pointerInWorld()
          if (!point || point.x < selectedLayer.x || point.x > selectedLayer.x + selectedLayer.width || point.y < selectedLayer.y || point.y > selectedLayer.y + selectedLayer.height) return
          addSplitGuide(event.evt.shiftKey ? 'horizontal' : 'vertical', event.evt.shiftKey ? point.y : point.x)
        }}
      >
        <Layer>
          {layers.map((layer) => <CanvasImage key={layer.id} layer={layer} selected={layer.id === selectedId} interactive={tool === 'select' || tool === 'ai-paint'} onSelect={() => {
            selectLayer(layer.id)
            if (tool === 'ai-paint') {
              setTool('select')
              setAiPanelOpen(false)
            }
          }} />)}
          {generators.flatMap((generator) => {
            const referenceLayersForGenerator = generator.references.flatMap((reference) => {
              if (!reference.layerId) return []
              const layer = layers.find((item) => item.id === reference.layerId)
              return layer ? [layer] : []
            })
            return referenceLayersForGenerator.map((referenceLayer, index) => {
              const ports = referencePorts(referenceLayer, generator.frame)
              const target = {
                x: ports.target.x,
                y: ports.target.y + (index - (referenceLayersForGenerator.length - 1) / 2) * 14 / camera.scale,
              }
              return (
                <Group key={`reference-link-${generator.id}-${referenceLayer.id}`} listening={false}>
                  <Line points={curvedLinkPoints(ports.source, target)} bezier stroke="#8cf000" strokeWidth={2 / camera.scale} shadowColor="#8cf000" shadowBlur={5 / camera.scale} shadowOpacity={.35} />
                  <Circle x={ports.source.x} y={ports.source.y} radius={5 / camera.scale} fill="#8cf000" stroke="#071000" strokeWidth={1 / camera.scale} />
                  <Circle x={target.x} y={target.y} radius={5 / camera.scale} fill="#8cf000" stroke="#071000" strokeWidth={1 / camera.scale} />
                </Group>
              )
            })
          })}
          {referenceLinkDrag && (
            <Line points={curvedLinkPoints(referenceLinkDrag.start, referenceLinkDrag.current)} bezier stroke="#a5ff20" strokeWidth={2 / camera.scale} dash={[7 / camera.scale, 5 / camera.scale]} listening={false} />
          )}
          {activeGenerator && aiFrame && selectedLayer && tool === 'select' && (() => {
            const edge = referencePorts(selectedLayer, aiFrame).source
            const direction = edge.x === selectedLayer.x ? -1 : 1
            const port = { x: edge.x + direction * 20 / camera.scale, y: edge.y }
            const connected = aiReferences.some((reference) => reference.layerId === selectedLayer.id)
            return (
              <Group>
                <Line points={[edge.x, edge.y, port.x, port.y]} stroke="#8cf000" strokeWidth={2 / camera.scale} listening={false} />
                <Circle
                  x={port.x}
                  y={port.y}
                  radius={8 / camera.scale}
                  fill={connected ? '#8cf000' : '#111315'}
                  stroke="#8cf000"
                  strokeWidth={2 / camera.scale}
                  shadowColor="#000"
                  shadowBlur={7 / camera.scale}
                  shadowOpacity={.5}
                  onMouseDown={(event) => {
                    event.cancelBubble = true
                    setReferenceLinkDrag({ layerId: selectedLayer.id, start: port, current: port })
                  }}
                  onTouchStart={(event) => {
                    event.cancelBubble = true
                    setReferenceLinkDrag({ layerId: selectedLayer.id, start: port, current: port })
                  }}
                  onMouseEnter={(event) => { event.target.getStage()!.container().style.cursor = 'crosshair' }}
                  onMouseLeave={(event) => { event.target.getStage()!.container().style.cursor = '' }}
                />
                <Text x={port.x - 46 / camera.scale} y={port.y + 13 / camera.scale} width={92 / camera.scale} text={connected ? '已连接参考图' : '拖到生成器'} align="center" fontSize={9 / camera.scale} fill={connected ? '#8cf000' : '#b8b8bd'} listening={false} />
              </Group>
            )
          })()}
          {generators.map((generator) => {
            const frame = generator.frame
            const selected = generator.id === selectedGeneratorId
            const generatedOutput = [...layers].reverse().find((layer) => layer.aiGeneratorId === generator.id)
            const hasGeneratedOutput = Boolean(generatedOutput)
            const contentScale = Math.min(frame.width, frame.height) / 360
            return (
            <Group key={generator.id}>
              <Text
                x={frame.x}
                y={frame.y - 25 / camera.scale}
                text={`▧  图片生成器   ${Math.round(frame.width)} × ${Math.round(frame.height)}`}
                fontSize={11 / camera.scale}
                fontStyle="bold"
                fill={selected ? '#b5ff3e' : '#648c22'}
                onClick={(event) => { event.cancelBubble = true; selectGenerator(generator.id); selectLayer(null); setTool('ai-paint'); setAiPanelOpen(true) }}
                onTap={(event) => { event.cancelBubble = true; selectGenerator(generator.id); selectLayer(null); setTool('ai-paint'); setAiPanelOpen(true) }}
              />
              <Rect
                {...frame}
                fill={hasGeneratedOutput ? 'rgba(140,240,0,0)' : 'rgba(140,240,0,.035)'}
                stroke={selected ? '#8cf000' : '#648c22'}
                strokeWidth={1.4}
                strokeScaleEnabled={false}
                cornerRadius={8 / camera.scale}
                listening={false}
              />
              <Rect
                id={`generator-${generator.id}`}
                {...frame}
                fill="rgba(0,0,0,.001)"
                fillEnabled
                stroke={selected ? '#8cf000' : '#648c22'}
                strokeWidth={1.4}
                strokeScaleEnabled={false}
                hitStrokeWidth={14 / camera.scale}
                cornerRadius={8 / camera.scale}
                draggable
                onMouseDown={(event) => { event.cancelBubble = true; selectGenerator(generator.id); selectLayer(null); setTool('ai-paint') }}
                onTouchStart={(event) => { event.cancelBubble = true; selectGenerator(generator.id); selectLayer(null); setTool('ai-paint') }}
                onClick={(event) => {
                  event.cancelBubble = true
                  if (generatedOutput) {
                    selectLayer(generatedOutput.id)
                    setTool('select')
                    setAiPanelOpen(false)
                  } else {
                    selectGenerator(generator.id)
                    selectLayer(null)
                    setTool('ai-paint')
                    setAiPanelOpen(true)
                  }
                }}
                onTap={(event) => {
                  event.cancelBubble = true
                  if (generatedOutput) {
                    selectLayer(generatedOutput.id)
                    setTool('select')
                    setAiPanelOpen(false)
                  } else {
                    selectGenerator(generator.id)
                    selectLayer(null)
                    setTool('ai-paint')
                    setAiPanelOpen(true)
                  }
                }}
                onDragMove={(event) => transformGenerator(generator.id, { ...frame, x: event.target.x(), y: event.target.y() })}
                onTransform={(event) => {
                  const node = event.target
                  transformGenerator(generator.id, {
                    x: node.x(),
                    y: node.y(),
                    width: Math.max(120, node.width() * node.scaleX()),
                    height: Math.max(120, node.height() * node.scaleY()),
                  })
                  node.scaleX(1)
                  node.scaleY(1)
                }}
                onTransformEnd={(event) => {
                  const node = event.target
                  transformGenerator(generator.id, {
                    x: node.x(),
                    y: node.y(),
                    width: Math.max(120, node.width() * node.scaleX()),
                    height: Math.max(120, node.height() * node.scaleY()),
                  })
                  node.scaleX(1)
                  node.scaleY(1)
                }}
              />
              {!hasGeneratedOutput && <Group
                x={frame.x + frame.width / 2}
                y={frame.y + frame.height / 2}
                scaleX={contentScale}
                scaleY={contentScale}
                opacity={selected ? .72 : .45}
                listening={false}
              >
                <Rect x={-38} y={-42} width={76} height={62} cornerRadius={9} stroke="#648c22" strokeWidth={2.5} />
                <Circle x={-17} y={-22} radius={7} stroke="#648c22" strokeWidth={2} />
                <Line points={[-32, 11, -5, -14, 31, 18]} stroke="#648c22" strokeWidth={2.5} lineJoin="round" />
                <Text x={-65} y={34} width={130} text="AI 图像" align="center" fontSize={19} fontStyle="bold" fill="#648c22" />
              </Group>}
            </Group>
            )
          })}
          {activeGenerator && tool === 'ai-paint' && (
            <Transformer
              ref={aiFrameTransformerRef}
              rotateEnabled={false}
              flipEnabled={false}
              keepRatio={false}
              anchorFill="#8cf000"
              anchorStroke="#071000"
              anchorStrokeWidth={1}
              anchorSize={7}
              anchorCornerRadius={1}
              borderStroke="#8cf000"
              borderStrokeWidth={1}
              boundBoxFunc={(oldBox, newBox) => newBox.width < 120 || newBox.height < 120 ? oldBox : newBox}
            />
          )}
          {tool === 'free-extract' && selectedLayer && <Rect x={selectedLayer.x} y={selectedLayer.y} width={selectedLayer.width} height={selectedLayer.height} fill="rgba(0,0,0,.34)" listening={false} />}
          {tool === 'free-extract' && selectedLayer && freeRegions.map((region) => (
            <FreeRegionBox
              key={region.id}
              region={region}
              bounds={selectedLayer}
              active={activeFreeRegionId === region.id}
              chosen={selectedFreeRegionIds.includes(region.id)}
              cameraScale={camera.scale}
              onActivate={() => setActiveFreeRegionId(region.id)}
              onChange={(rect) => setFreeRegions((regions) => regions.map((item) => item.id === region.id ? { ...item, rect } : item))}
              onToggle={() => toggleFreeRegion(region.id)}
              onRemove={() => removeFreeRegion(region.id)}
            />
          ))}
          {selection && <Rect {...selection} fill="rgba(140,240,0,.12)" stroke={tool === 'free-extract' ? FREE_EXTRACT_COLORS[freeRegions.length] : '#8cf000'} strokeWidth={1 / camera.scale} dash={[6 / camera.scale, 4 / camera.scale]} listening={false} />}
          {tool === 'crop' && selectedLayer && cropRect && (
            <>
              <Rect x={selectedLayer.x} y={selectedLayer.y} width={selectedLayer.width} height={Math.max(0, cropRect.y - selectedLayer.y)} fill="rgba(0,0,0,.62)" listening={false} />
              <Rect x={selectedLayer.x} y={cropRect.y + cropRect.height} width={selectedLayer.width} height={Math.max(0, selectedLayer.y + selectedLayer.height - cropRect.y - cropRect.height)} fill="rgba(0,0,0,.62)" listening={false} />
              <Rect x={selectedLayer.x} y={cropRect.y} width={Math.max(0, cropRect.x - selectedLayer.x)} height={cropRect.height} fill="rgba(0,0,0,.62)" listening={false} />
              <Rect x={cropRect.x + cropRect.width} y={cropRect.y} width={Math.max(0, selectedLayer.x + selectedLayer.width - cropRect.x - cropRect.width)} height={cropRect.height} fill="rgba(0,0,0,.62)" listening={false} />
              <Rect
                ref={cropRef}
                {...cropRect}
                fill="rgba(140,240,0,.01)"
                stroke="#8cf000"
                strokeWidth={1}
                strokeScaleEnabled={false}
                draggable
                dragBoundFunc={(position) => {
                  const next = clampRect({ ...cropRect, x: position.x, y: position.y }, selectedLayer)
                  return { x: next.x, y: next.y }
                }}
                onDragMove={(event) => setCropRect(clampRect({ ...cropRect, x: event.target.x(), y: event.target.y() }, selectedLayer))}
                onTransformEnd={(event) => {
                  const node = event.target
                  const next = clampRect({ x: node.x(), y: node.y(), width: node.width() * node.scaleX(), height: node.height() * node.scaleY() }, selectedLayer)
                  node.scaleX(1); node.scaleY(1)
                  setCropRect(next)
                }}
              />
              <Transformer
                ref={cropTransformerRef}
                rotateEnabled={false}
                flipEnabled={false}
                keepRatio={false}
                anchorFill="#8cf000"
                anchorStroke="#071000"
                anchorSize={9}
                anchorCornerRadius={1}
                borderStroke="#8cf000"
                borderStrokeWidth={1}
                boundBoxFunc={(oldBox, newBox) => {
                  if (newBox.width < 8 || newBox.height < 8) return oldBox
                  return { ...clampRect(newBox, selectedLayer), rotation: newBox.rotation }
                }}
              />
            </>
          )}
          {tool === 'split' && selectedLayer && splitGuides && (
            <>
              {splitGuides.vertical.map((x, index) => (
                <Line
                  key={`v-${index}`}
                  x={x}
                  points={[0, selectedLayer.y, 0, selectedLayer.y + selectedLayer.height]}
                  stroke={activeGuide?.axis === 'vertical' && activeGuide.index === index ? '#ffffff' : '#8cf000'}
                  strokeWidth={1}
                  strokeScaleEnabled={false}
                  hitStrokeWidth={14}
                  draggable
                  dragBoundFunc={(position) => ({ x: Math.max(selectedLayer.x + 8, Math.min(selectedLayer.x + selectedLayer.width - 8, position.x)), y: 0 })}
                  onDragMove={(event) => moveSplitGuide('vertical', index, event.target.x())}
                  onMouseDown={(event) => { event.cancelBubble = true; setActiveGuide({ axis: 'vertical', index }) }}
                  onMouseEnter={(event) => { event.target.getStage()!.container().style.cursor = 'ew-resize' }}
                  onMouseLeave={(event) => { event.target.getStage()!.container().style.cursor = '' }}
                />
              ))}
              {splitGuides.horizontal.map((y, index) => (
                <Line
                  key={`h-${index}`}
                  y={y}
                  points={[selectedLayer.x, 0, selectedLayer.x + selectedLayer.width, 0]}
                  stroke={activeGuide?.axis === 'horizontal' && activeGuide.index === index ? '#ffffff' : '#8cf000'}
                  strokeWidth={1}
                  strokeScaleEnabled={false}
                  hitStrokeWidth={14}
                  draggable
                  dragBoundFunc={(position) => ({ x: 0, y: Math.max(selectedLayer.y + 8, Math.min(selectedLayer.y + selectedLayer.height - 8, position.y)) })}
                  onDragMove={(event) => moveSplitGuide('horizontal', index, event.target.y())}
                  onMouseDown={(event) => { event.cancelBubble = true; setActiveGuide({ axis: 'horizontal', index }) }}
                  onMouseEnter={(event) => { event.target.getStage()!.container().style.cursor = 'ns-resize' }}
                  onMouseLeave={(event) => { event.target.getStage()!.container().style.cursor = '' }}
                />
              ))}
            </>
          )}
          <Transformer
            ref={transformerRef}
            rotateEnabled
            keepRatio={false}
            anchorFill="#8cf000"
            anchorStroke="#081000"
            anchorSize={9}
            anchorCornerRadius={1}
            borderStroke="#8cf000"
            borderStrokeWidth={1}
            boundBoxFunc={(oldBox, newBox) => newBox.width < 20 || newBox.height < 20 ? oldBox : newBox}
          />
        </Layer>
      </Stage>

      {selectedLayer && tool === 'select' && (
        <div className="selection-quickbar" style={quickbarStyle}>
          <button data-tooltip="裁切" onClick={beginCrop}><Scissors size={15} /></button>
          <div className="extract-menu-wrap">
            <button data-tooltip="拆分" onClick={() => { setMenuOpen(false); setSplitMenuOpen((value) => !value) }}><Grid2X2 size={15} /></button>
            {splitMenuOpen && <div className="split-entry-menu"><button onClick={beginManualSplit}><Grid2X2 size={15} /><span>手动拆分</span><small>本机</small></button></div>}
          </div>
          <button data-tooltip="免费抠图" onClick={() => { setMenuOpen(false); setSplitMenuOpen(false); openCutout(selectedLayer.id) }}><WandSparkles size={15} /></button>
          <span className="quick-rule" />
          <div className="extract-menu-wrap">
            <button className="quick-ai" data-tooltip="AI 工具" onClick={() => { setSplitMenuOpen(false); setMenuOpen((value) => !value) }}><Sparkles size={14} />AI</button>
            {menuOpen && (
              <div className="extract-menu">
                <button onClick={() => void performAiExtract('background')}><ImageMinus size={16} /><span>提取背景</span><small>AI</small></button>
                <button onClick={() => void performAiExtract('ui')}><Grid2X2 size={16} /><span>提取 UI 元素</span><small>AI</small></button>
                <button onClick={beginFreeExtract}><BoxSelect size={16} /><span>自由提取</span><small>AI</small></button>
                <button onClick={() => { setMenuOpen(false); setTool('manual-layer'); showToast('在图片上拖出新图层区域') }}><Layers2 size={16} /><span>手动分层</span><small>本机</small></button>
              </div>
            )}
          </div>
        </div>
      )}
      {selectedLayer && tool === 'crop' && cropRect && (
        <div className="canvas-mode-actions" style={{ left: cropRect.x * camera.scale + camera.x + cropRect.width * camera.scale / 2, top: (cropRect.y + cropRect.height) * camera.scale + camera.y + 14 }}>
          <span>W&nbsp; {Math.round(cropRect.width)} &nbsp;×&nbsp; H&nbsp; {Math.round(cropRect.height)}</span>
          <button onClick={() => setTool('select')}>取消</button>
          <button className="confirm" onClick={() => void applyCrop()}>应用裁剪</button>
        </div>
      )}
      {selectedLayer && tool === 'split' && splitGuides && (
        <div className="canvas-mode-actions split-actions" style={{ left: (selectedLayer.x + selectedLayer.width / 2) * camera.scale + camera.x, top: (selectedLayer.y + selectedLayer.height) * camera.scale + camera.y + 14 }}>
          <button onClick={() => addSplitGuide('vertical')}>＋ 竖列线</button>
          <button onClick={() => addSplitGuide('horizontal')}>＋ 横切线</button>
          <span>{(splitGuides.vertical.length + 1) * (splitGuides.horizontal.length + 1)} cells</span>
          <button onClick={() => setTool('select')}>取消</button>
          <button className="confirm" onClick={() => void applySplit()}>分割图片 ({(splitGuides.vertical.length + 1) * (splitGuides.horizontal.length + 1)})</button>
        </div>
      )}
      {tool === 'free-extract' && selectedLayer && (
        <FreeExtractPanel
          regions={freeRegions.map(({ id, color }) => ({ id, color }))}
          selectedIds={selectedFreeRegionIds}
          aspectRatio={freeAspectRatio}
          onToggleRegion={toggleFreeRegion}
          onClear={() => { setFreeRegions([]); setSelectedFreeRegionIds([]); setActiveFreeRegionId(null) }}
          onCancel={() => setTool('select')}
          onStart={(options) => void runFreeExtraction(options)}
        />
      )}
      {tool === 'manual-layer' && <div className="mode-tip"><MousePointer2 size={14} />在所选图片上拖动画出区域 · Esc 取消</div>}
      {tool === 'split' && <div className="mode-tip"><Grid2X2 size={14} />拖动分割线调整 · 双击加竖线 · Shift + 双击加横线 · 选中线后 Delete 删除</div>}
      {backgroundJobs.filter((job) => job.status === 'working' && (!job.sceneId || job.sceneId === activeSceneId)).map((job) => {
        const layer = job.layerId ? layers.find((item) => item.id === job.layerId) : null
        const anchor = layer ?? job.anchor
        if (!anchor) return null
        return (
          <div
            key={`badge-${job.id}`}
            className="canvas-job-loading"
            role="status"
            aria-live="polite"
            style={{
              left: (anchor.x + anchor.width / 2) * camera.scale + camera.x,
              top: anchor.y * camera.scale + camera.y + 14,
            }}
          >
            <LoaderCircle className="spin" size={14} />
            <span>{job.label}处理中</span>
          </div>
        )
      })}
      {backgroundJobs.length > 0 && (
        <div className="background-jobs" aria-live="polite">
          {backgroundJobs.map((job) => (
            <button key={job.id} className={`background-job ${job.status}`} onClick={() => { if (job.status !== 'working') setBackgroundJobs((jobs) => jobs.filter((item) => item.id !== job.id)) }}>
              {job.status === 'working' ? <LoaderCircle className="spin" size={15} /> : job.status === 'complete' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
              <span><strong>{job.label}</strong><small>{job.detail}</small></span>
            </button>
          ))}
        </div>
      )}
      {dragActive && <div className="canvas-drop-overlay"><div><UploadCloud size={34} /><strong>松开加入画布</strong><span>图片会放在当前鼠标位置</span></div></div>}
    </div>
  )
}
