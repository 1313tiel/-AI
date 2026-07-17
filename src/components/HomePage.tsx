import { Clock3, Folder, Grid2X2, Layers3, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createLocalProject, ensureProjectIndex } from '../lib/persistence'
import type { ProjectSummary } from '../types'
import { BrandLogo } from './BrandLogo'

interface HomePageProps {
  notice?: string
  onOpenProject: (projectId: string) => void
}

function relativeTime(timestamp: number): string {
  const seconds = Math.max(1, Math.floor((Date.now() - timestamp) / 1000))
  if (seconds < 60) return '刚刚'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} 天前`
  return new Date(timestamp).toLocaleDateString('zh-CN')
}

function ProjectCard({ project, onOpen }: { project: ProjectSummary; onOpen: () => void }) {
  return (
    <button className="project-card" onClick={onOpen} aria-label={`打开项目 ${project.name}`}>
      <div className="project-cover">
        {project.thumbnail
          ? <img src={project.thumbnail} alt={`${project.name} 的画布缩略图`} />
          : <div className="project-cover-placeholder"><Layers3 size={28} /><span>{project.sceneCount} 个画布</span></div>}
        <span className="local-badge"><Folder size={11} />本地</span>
      </div>
      <div className="project-card-meta">
        <strong>{project.name}</strong>
        <span><Clock3 size={12} />{relativeTime(project.lastOpenedAt)}</span>
      </div>
    </button>
  )
}

export function HomePage({ notice, onOpenProject }: HomePageProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [section, setSection] = useState<'recent' | 'local'>('recent')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    ensureProjectIndex()
      .then((items) => { if (active) setProjects(items) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!dialogOpen) return
    inputRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDialogOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dialogOpen])

  const visibleProjects = useMemo(() => section === 'recent' ? projects.slice(0, 8) : projects, [projects, section])

  const openCreate = () => {
    setName('')
    setDialogOpen(true)
  }

  const create = async () => {
    if (!name.trim() || creating) return
    setCreating(true)
    try {
      const project = await createLocalProject(name)
      onOpenProject(project.id)
    } finally {
      setCreating(false)
    }
  }

  return (
    <main className="home-shell">
      <div className="home-dot-canvas" aria-hidden="true" />
      <aside className="home-sidebar">
        <div className="home-brand" aria-label="拾灵AI">
          <BrandLogo className="home-brand-logo" />
          <span className="home-version-badge" aria-label="当前版本 V0.1.0.1352033">V0.1.0.1352033</span>
        </div>
        <nav aria-label="项目导航">
          <span className="home-nav-label">项目</span>
          <button className={section === 'recent' ? 'active' : ''} onClick={() => setSection('recent')}><Clock3 size={17} />最近项目</button>
          <button className={section === 'local' ? 'active' : ''} onClick={() => setSection('local')}><Folder size={17} />本地项目<b>{projects.length}</b></button>
        </nav>
        <div className="home-sidebar-foot"><span className="avatar">Y</span><div><strong>本地工作区</strong><small>数据仅保存在当前浏览器</small></div></div>
      </aside>

      <section className="home-main">
        {notice && <div className="home-notice" role="status">{notice}</div>}
        <header className="home-heading">
          <div><span className="eyebrow">LOCAL PROJECTS</span><h1>{section === 'recent' ? '最近项目' : '本地项目'}</h1><p>{section === 'recent' ? '继续最近的设计，或者开始一个全新的画布。' : '当前浏览器中保存的全部项目。'}</p></div>
          <button className="new-project-button" onClick={openCreate}><Plus size={17} />新建项目</button>
        </header>
        <div className="home-rule" />
        {loading ? (
          <div className="project-empty"><Grid2X2 className="spin" size={30} /><strong>正在读取本地项目</strong></div>
        ) : visibleProjects.length ? (
          <div className="project-grid">
            {visibleProjects.map((project) => <ProjectCard key={project.id} project={project} onOpen={() => onOpenProject(project.id)} />)}
          </div>
        ) : (
          <div className="project-empty"><Layers3 size={34} /><strong>还没有项目</strong><p>新建项目后，会自动创建一个空白的 Page 1。</p><button onClick={openCreate}><Plus size={16} />新建第一个项目</button></div>
        )}
      </section>

      {dialogOpen && (
        <div className="project-dialog-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialogOpen(false) }}>
          <form className="project-dialog" role="dialog" aria-modal="true" aria-labelledby="new-project-title" onSubmit={(event) => { event.preventDefault(); void create() }}>
            <button type="button" className="project-dialog-close" onClick={() => setDialogOpen(false)} aria-label="关闭"><X size={17} /></button>
            <span className="eyebrow">NEW LOCAL PROJECT</span>
            <h2 id="new-project-title">新建项目</h2>
            <p>项目会保存在当前浏览器，并自动创建 Page 1。</p>
            <label>项目名称<input ref={inputRef} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="例如：游戏活动页设计" /></label>
            <div className="project-dialog-actions"><button type="button" onClick={() => setDialogOpen(false)}>取消</button><button type="submit" className="primary" disabled={!name.trim() || creating}>{creating ? '创建中…' : '创建并进入'}</button></div>
          </form>
        </div>
      )}
    </main>
  )
}
