import { Bot, Check, ChevronLeft, Copy, Eye, EyeOff, History, KeyRound, LoaderCircle, MessageSquarePlus, RotateCcw, Settings2, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { clearAiConfig, DEFAULT_ENDPOINTS, loadAiConfig, MODEL_OPTIONS, runImageEdit, saveAiConfig } from '../lib/api'
import { createBlankImage } from '../lib/images'
import { useEditorStore } from '../store'

function ApiSettings() {
  const initial = useMemo(() => loadAiConfig(), [])
  const [apiKey, setApiKey] = useState(initial.apiKey)
  const [endpoints, setEndpoints] = useState(initial.endpoints)
  const [model, setModel] = useState(initial.model)
  const [showKey, setShowKey] = useState(false)
  const [saved, setSaved] = useState(Boolean(initial.apiKey))
  const [testing, setTesting] = useState(false)
  const showToast = useEditorStore((state) => state.showToast)
  const endpoint = endpoints[model] ?? DEFAULT_ENDPOINTS[model]

  const save = () => {
    if (!apiKey.trim()) return showToast('请填写 API Key')
    try { new URL(endpoint) } catch { return showToast('接口地址格式不正确') }
    saveAiConfig({ apiKey: apiKey.trim(), endpoints: { ...endpoints, [model]: endpoint.trim() }, model })
    setSaved(true)
    showToast('AI 配置已保存在当前浏览器，24 小时后失效')
  }

  const clear = () => {
    if (!window.confirm('确认清除当前浏览器保存的 API Key 和模型设置吗？')) return
    clearAiConfig()
    setApiKey('')
    setEndpoints({ ...DEFAULT_ENDPOINTS })
    setModel(MODEL_OPTIONS[0].id)
    setSaved(false)
    showToast('AI 配置已清除')
  }

  const test = async () => {
    if (!apiKey.trim()) return showToast('请先填写 API Key')
    if (!window.confirm('测试会实际调用一次图片模型，可能产生费用。确认继续吗？')) return
    setTesting(true)
    try {
      await runImageEdit({
        image: await createBlankImage(256, 256),
        prompt: 'Keep the image unchanged and add one tiny lime green dot in the center. This is an API connectivity test.',
        model, apiKey: apiKey.trim(), endpoint: endpoint.trim(),
      })
      saveAiConfig({ apiKey: apiKey.trim(), endpoints: { ...endpoints, [model]: endpoint.trim() }, model })
      setSaved(true)
      showToast('接口测试成功，当前模型可以返回图片')
    } catch (error) {
      showToast(error instanceof Error ? error.message : '接口测试失败')
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="api-settings">
      <div className="settings-heading"><div><small>AI MODEL SETTINGS</small><h2>一键配置 API</h2></div><KeyRound size={21} /></div>
      <p className="security-note">API Key 仅保存在当前浏览器会话中，24 小时后自动失效。不要把 Key 发到聊天、截图或代码仓库。</p>
      <div className="model-tabs">
        {MODEL_OPTIONS.map((option) => <button key={option.id} className={model === option.id ? 'selected' : ''} onClick={() => { setModel(option.id); setSaved(false) }}>{option.label}</button>)}
      </div>
      <label className="field-label">模型名称<input value={model} readOnly /></label>
      <label className="field-label">API Key<div className="password-field"><input type={showKey ? 'text' : 'password'} value={apiKey} onChange={(e) => { setApiKey(e.target.value); setSaved(false) }} placeholder="在这里填写，不要发到聊天" /><button onClick={() => setShowKey(!showKey)} aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}>{showKey ? <EyeOff size={15} /> : <Eye size={15} />}</button></div></label>
      <label className="field-label">接口地址<input value={endpoint} onChange={(e) => { setEndpoints((current) => ({ ...current, [model]: e.target.value })); setSaved(false) }} /></label>
      <div className="settings-actions">
        <button className="clear-button" onClick={clear}>清除</button>
        <button className="test-button" onClick={() => void test()} disabled={testing}>{testing ? <LoaderCircle className="spin" size={14} /> : <RotateCcw size={14} />}付费测试</button>
        <button className="save-button" onClick={save}>{saved ? <Check size={14} /> : <KeyRound size={14} />}{saved ? '已保存' : '保存模型'}</button>
      </div>
    </div>
  )
}

function DesignPanel() {
  const selectedId = useEditorStore((state) => state.selectedId)
  const layer = useEditorStore((state) => state.layers.find((item) => item.id === selectedId))
  const updateLayer = useEditorStore((state) => state.updateLayer)
  if (!layer) return <div className="tab-empty"><SlidersHorizontal size={28} /><h3>选择一个图层</h3><p>这里会显示位置、尺寸和透明度。</p></div>
  return (
    <div className="design-panel">
      <div className="property-title"><strong>{layer.name}</strong><span>图像</span></div>
      <div className="property-grid">
        <label>X<input type="number" value={Math.round(layer.x)} onChange={(e) => updateLayer(layer.id, { x: Number(e.target.value) })} /></label>
        <label>Y<input type="number" value={Math.round(layer.y)} onChange={(e) => updateLayer(layer.id, { y: Number(e.target.value) })} /></label>
        <label>W<input type="number" value={Math.round(layer.width)} onChange={(e) => updateLayer(layer.id, { width: Math.max(1, Number(e.target.value)) })} /></label>
        <label>H<input type="number" value={Math.round(layer.height)} onChange={(e) => updateLayer(layer.id, { height: Math.max(1, Number(e.target.value)) })} /></label>
      </div>
      <label className="range-field"><span>不透明度<b>{Math.round(layer.opacity * 100)}%</b></span><input type="range" min="0" max="1" step="0.01" value={layer.opacity} onChange={(e) => updateLayer(layer.id, { opacity: Number(e.target.value) })} /></label>
    </div>
  )
}

function NotesPanel() {
  const notes = useEditorStore((state) => state.projectNotes)
  const setNotes = useEditorStore((state) => state.setProjectNotes)
  const selectedId = useEditorStore((state) => state.selectedId)
  const layer = useEditorStore((state) => state.layers.find((item) => item.id === selectedId))
  const showToast = useEditorStore((state) => state.showToast)
  const copyPrompt = async () => {
    if (!layer?.aiPrompt) return
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard-unavailable')
      await navigator.clipboard.writeText(layer.aiPrompt)
      showToast('提示词已复制')
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = layer.aiPrompt
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const copied = document.execCommand('copy')
      textarea.remove()
      showToast(copied ? '提示词已复制' : '复制失败，请手动选择提示词')
    }
  }
  return (
    <div className="notes-panel">
      {layer?.aiPrompt && (
        <section className="generated-prompt-card" aria-label="AI 生成提示词">
          <header><div><small>AI GENERATION PROMPT</small><strong>生成提示词</strong></div><button onClick={() => void copyPrompt()} aria-label="复制生成提示词"><Copy size={14} />复制</button></header>
          <p>{layer.aiPrompt}</p>
          <footer><span>{layer.aiModel ?? 'AI 图片模型'}</span><span>{Math.round(layer.width)} × {Math.round(layer.height)}</span></footer>
        </section>
      )}
      <h3>项目笔记</h3>
      <p>记录提示词、修改意见或待办。</p>
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="写下设计说明…" />
    </div>
  )
}

export function RightPanel() {
  const tab = useEditorStore((state) => state.rightTab)
  const setTab = useEditorStore((state) => state.setRightTab)
  const toggleRight = useEditorStore((state) => state.toggleRight)
  return (
    <aside className="right-panel panel-surface">
      <div className="right-tabs" role="tablist">
        <button className={tab === 'design' ? 'active' : ''} onClick={() => setTab('design')}>设计</button>
        <button className={tab === 'notes' ? 'active' : ''} onClick={() => setTab('notes')}>笔记</button>
        <button className={tab === 'ai' ? 'active ai-tab' : 'ai-tab'} onClick={() => setTab('ai')}>AI</button>
        <button className="close-panel" onClick={toggleRight} aria-label="关闭右侧面板"><X size={14} /></button>
      </div>
      {tab === 'design' && <DesignPanel />}
      {tab === 'notes' && <NotesPanel />}
      {tab === 'ai' && (
        <div className="ai-panel">
          <div className="chat-head"><div className="chat-icon"><Sparkles size={17} /></div><div><strong>新对话</strong><small>用 AI 绘画和拆分设计图层</small></div><button title="历史"><History size={16} /></button><button title="新建"><MessageSquarePlus size={16} /></button></div>
          <div className="ai-setting-pill"><Settings2 size={13} />AI 设置</div>
          <div className="panel-rule" />
          <div className="settings-back"><ChevronLeft size={14} />返回聊天 <span /><Settings2 size={15} /><b>AI 设置</b></div>
          <ApiSettings />
          <div className="ai-capabilities"><Bot size={16} /><p><strong>第一期能力</strong><span>AI 绘画、提取背景、提取 UI 元素、自由提取、手动分层。</span></p></div>
        </div>
      )}
    </aside>
  )
}
