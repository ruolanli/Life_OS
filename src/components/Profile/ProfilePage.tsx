import { useState, useRef } from 'react'
import { useProfile } from '../../hooks/useProfile'
import { useProfileSections } from '../../hooks/useProfileSections'
import ProfileEditor from './ProfileEditor'
import { localDate } from '../../lib/finance-utils'
import type { ProfileField, ProfileHistoryEntry } from '../../types'

export default function ProfilePage() {
  const { profile, loading: profileLoading, error, updateProfile, saving: profileSaving, refresh: refreshProfile } = useProfile()
  const { sections, fields, history, loading: sectionsLoading, saving, error: sectionsError, loadHistory, updateField, deleteSection, deleteField, createSection, refresh } = useProfileSections()

  const [editing, setEditing] = useState(false)
  const [expandedSection, setExpandedSection] = useState<number | null>(null)
  const [showNewSection, setShowNewSection] = useState(false)
  const [newSectionName, setNewSectionName] = useState('')
  const [newSectionIcon, setNewSectionIcon] = useState('📋')
  const [editingField, setEditingField] = useState<{ sectionId: number; fieldId?: number; key: string; value: string } | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || uploading || profileSaving) return
    setUploadError(null)
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setUploadError('请选择 PNG、JPEG 或 WebP 图片。'); return }
    if (file.size > 2 * 1024 * 1024) { setUploadError('头像不能超过 2 MB。'); return }
    setUploading(true)
    const reader = new FileReader()
    reader.onerror = () => { setUploadError('图片读取失败，请重试。'); setUploading(false) }
    reader.onload = async () => {
      try { await updateProfile({ avatar: reader.result as string }) }
      finally { setUploading(false) }
    }
    reader.readAsDataURL(file)
  }
  const handleCreateSection = async () => {
    if (!newSectionName.trim() || saving) return
    const section = await createSection(newSectionName.trim(), newSectionIcon)
    if (section) { setNewSectionName(''); setNewSectionIcon('📋'); setShowNewSection(false); setExpandedSection(section.id) }
  }
  const saveField = async () => {
    if (!editingField) return
    if (await updateField(editingField.sectionId, editingField.key, editingField.value, editingField.fieldId)) setEditingField(null)
  }

  const toggleExpand = (sectionId: number) => {
    if (expandedSection === sectionId) {
      setExpandedSection(null)
    } else {
      setExpandedSection(sectionId)
      loadHistory(sectionId)
    }
  }

  const today = localDate()
  const todayHistories = Object.values(history).flat().filter((h: ProfileHistoryEntry) => localDate(new Date(h.created_at)) === today)

  if (profileLoading || sectionsLoading) {
    return <div className="h-full flex items-center justify-center"><p className="text-app-textDim">加载中...</p></div>
  }

  if (editing) {
    return <ProfileEditor profile={profile} error={error} onSave={async (updates) => { const ok = await updateProfile(updates); if (ok) setEditing(false); return ok }} onCancel={() => setEditing(false)} />
  }

  return (
    <div className="page-enter h-full flex flex-col">
      <div className="px-4 py-3 border-b border-app-border bg-app-surface flex items-center justify-between">
        <h2 className="text-sm font-medium text-app-text">个人档案</h2>
        <button disabled={saving} onClick={() => setShowNewSection(!showNewSection)}
          className="text-xs bg-app-accent hover:bg-app-accentHover text-white px-2.5 py-1 rounded-lg transition-colors">
          + 新板块
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-lg mx-auto py-6 px-4 space-y-6">
          <div><p className="text-xs tracking-widest text-app-accent mb-2">A LITTLE MORE ABOUT YOU</p><h1 className="text-2xl font-semibold">认识更完整的自己</h1><p className="text-sm text-app-textDim mt-2">你的偏好、近况和小小变化，都可以在这里慢慢整理。</p></div>
          {/* Avatar */}
          <div className="flex justify-center">
            <div className="relative group"><button aria-label="更换头像" disabled={uploading || profileSaving} onClick={() => fileRef.current?.click()} className="relative rounded-full">
              {profile.avatar ? (
                <img src={profile.avatar} alt="我的头像" className="w-16 h-16 rounded-full object-cover border-2 border-app-border" />
              ) : (
                <div className="w-16 h-16 rounded-full bg-app-surfaceAlt border-2 border-app-border flex items-center justify-center text-2xl">👤</div>
              )}
              <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                <span className="text-white text-[10px]">更换</span>
              </div>
              </button><input aria-label="头像文件" ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarUpload} className="hidden" />
            </div>
          </div>

          {(error || sectionsError || uploadError) && <div role="alert" className="bg-red-500/10 text-red-700 px-4 py-3 rounded-xl text-sm">{uploadError || error || sectionsError}<button className="ml-3 underline" onClick={() => { void refresh(); void refreshProfile(); setUploadError(null) }}>重新加载</button></div>}
          {uploading && <p role="status" className="text-center text-sm text-app-textDim">正在保存头像…</p>}
          <div className="rounded-2xl bg-app-surface p-5 space-y-3">
            <div className="flex items-center justify-between"><h3 className="text-sm font-medium">基本信息</h3><button onClick={() => setEditing(true)} className="text-sm text-app-accent">编辑资料</button></div>
            <div className="grid grid-cols-2 gap-3 text-sm text-app-textDim"><span>身高：{profile.height ? `${profile.height} cm` : '未填写'}</span><span>体重：{profile.weight ? `${profile.weight} kg` : '未填写'}</span></div>
            {profile.notes && <p className="text-sm text-app-textDim whitespace-pre-wrap break-words">{profile.notes}</p>}
          </div>

          {/* New section form */}
          {showNewSection && (
            <div className="bg-app-surface border border-app-border rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-medium text-app-text">新建板块</h3>
              <div className="flex gap-2">
                <input disabled={saving} aria-label="板块图标" value={newSectionIcon} onChange={(e) => setNewSectionIcon(e.target.value)}
                  className="w-14 bg-app-bg border border-app-border rounded-lg px-2 py-2 text-center text-lg focus:outline-none"
                  maxLength={16} />
                <input disabled={saving} aria-label="板块名称" maxLength={80} value={newSectionName} onChange={(e) => setNewSectionName(e.target.value)}
                  placeholder="板块名称，如：口味偏好" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void handleCreateSection() }}
                  className="min-w-0 flex-1 bg-app-bg border border-app-border rounded-lg px-3 py-2 text-sm text-app-text focus:outline-none focus:border-app-accent" />
              </div>
              <div className="flex gap-2 justify-end">
                <button disabled={saving} onClick={() => setShowNewSection(false)} className="px-3 py-1.5 text-xs text-app-textDim">取消</button>
                <button disabled={saving || !newSectionName.trim()} onClick={handleCreateSection} className="px-4 py-1.5 text-xs bg-app-accent text-white rounded-lg">创建</button>
              </div>
            </div>
          )}

          {/* Sections */}
          {sections.length > 0 ? (
            <div className="space-y-3">
              {sections.map((section) => {
                const sectionFields = fields[section.id] || []
                const sectionHistory = history[section.id] || []
                const isExpanded = expandedSection === section.id

                return (
                  <div key={section.id} className="bg-app-surface border border-app-border rounded-xl overflow-hidden">
                    <div className="flex items-center px-4 py-3 gap-2">
                      <button aria-expanded={isExpanded} aria-controls={`section-${section.id}`} onClick={() => toggleExpand(section.id)} className="flex-1 min-w-0 flex items-center gap-2 text-left">
                        <span className="text-lg">{section.icon}</span><span className="text-sm font-medium text-app-text break-words">{section.name}</span><span className="text-xs text-app-textMuted">{sectionFields.length} 项</span><span className="ml-auto text-xs">{isExpanded ? '−' : '+'}</span>
                      </button>
                      <button aria-label={`删除${section.name}板块`} disabled={saving} onClick={() => { if (window.confirm(`删除“${section.name}”及其全部字段和记录？此操作无法恢复。`)) void deleteSection(section.id) }} className="text-xs text-app-textMuted px-2 py-1">删除</button>
                    </div>

                    {/* Section content */}
                    {isExpanded && (
                      <div id={`section-${section.id}`} className="border-t border-app-border px-4 py-3 space-y-2">
                        {/* Fields */}
                        {sectionFields.map((f: ProfileField) => (
                          editingField && editingField.fieldId === f.id ? (
                            <div key={f.id} className="flex items-center gap-2">
                              <input disabled={saving} aria-label="字段名称" maxLength={80} value={editingField.key} onChange={(e) => setEditingField({ ...editingField, key: e.target.value })}
                                className="w-20 shrink-0 bg-app-bg border border-app-border rounded px-2 py-1 text-xs text-app-text focus:outline-none" />
                              <input disabled={saving} aria-label="字段内容" maxLength={4000} value={editingField.value} onChange={(e) => setEditingField({ ...editingField, value: e.target.value })}
                                className="min-w-0 flex-1 bg-app-bg border border-app-border rounded px-2 py-1 text-xs text-app-text focus:outline-none" autoFocus />
                              <button aria-label="保存字段" disabled={saving || !editingField.key.trim()} onClick={saveField}
                                className="text-xs text-app-accent px-1">✓</button>
                              <button aria-label="取消编辑" disabled={saving} onClick={() => setEditingField(null)} className="text-xs text-app-textMuted px-1">✕</button>
                            </div>
                          ) : (
                            <div key={f.id} className="flex items-center justify-between group">
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <span className="text-xs text-app-textMuted shrink-0">{f.key}</span>
                                <span className="text-sm text-app-text truncate">{f.value}</span>
                              </div>
                              <div className="flex items-center gap-0.5 transition-opacity">
                                <button disabled={saving} aria-label={`编辑${f.key}`} onClick={() => setEditingField({ sectionId: section.id, fieldId: f.id, key: f.key, value: f.value })}
                                  className="text-xs text-app-textMuted hover:text-app-text px-1">✏️</button>
                                <button aria-label={`删除${f.key}`} disabled={saving} onClick={() => { if (window.confirm(`删除“${f.key}”？`)) void deleteField(f.id) }} className="text-xs text-app-textMuted hover:text-red-400 px-1">×</button>
                              </div>
                            </div>
                          )
                        ))}

                        {/* Add field */}
                        {editingField && editingField.sectionId === section.id && editingField.fieldId === undefined ? (
                          <div className="flex items-center gap-2 pt-1 border-t border-app-border">
                            <input disabled={saving} aria-label="字段名称" maxLength={80} value={editingField.key} onChange={(e) => setEditingField({ ...editingField, key: e.target.value })}
                              placeholder="字段名" className="w-20 shrink-0 bg-app-bg border border-app-border rounded px-2 py-1 text-xs text-app-text focus:outline-none" />
                            <input disabled={saving} aria-label="字段内容" maxLength={4000} value={editingField.value} onChange={(e) => setEditingField({ ...editingField, value: e.target.value })}
                              placeholder="值" className="min-w-0 flex-1 bg-app-bg border border-app-border rounded px-2 py-1 text-xs text-app-text focus:outline-none" autoFocus />
                            <button aria-label="保存字段" disabled={saving || !editingField.key.trim()} onClick={saveField}
                              className="text-xs text-app-accent px-1">✓</button>
                            <button aria-label="取消编辑" disabled={saving} onClick={() => setEditingField(null)} className="text-xs text-app-textMuted px-1">✕</button>
                          </div>
                        ) : (
                          <button disabled={saving} onClick={() => setEditingField({ sectionId: section.id, key: '', value: '' })}
                            className="text-[10px] text-app-textMuted hover:text-app-text pt-1">
                            + 添加字段
                          </button>
                        )}

                        {/* History */}
                        <div className="pt-2 border-t border-app-border">
                          <p className="text-[10px] text-app-textMuted mb-1">变更记录</p>
                          {sectionHistory.length > 0 ? (
                            <div className="space-y-1 max-h-32 overflow-y-auto">
                              {sectionHistory.map((h: ProfileHistoryEntry) => (
                                <div key={h.id} className="text-[10px] text-app-textMuted flex gap-2">
                                  <span className="shrink-0 text-app-textMuted/60">{new Date(h.created_at).toLocaleString('zh-CN')}</span>
                                  <span>{h.content}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[10px] text-app-textMuted/60">暂无记录</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="text-center py-8 text-app-textMuted text-sm">
              <p className="text-2xl mb-2">📋</p>
              <p>还没有个人档案板块</p>
              <p className="text-xs mt-1">点击"+ 新板块"创建，或让 AI 在聊天中帮你建立</p>
            </div>
          )}

          {/* Today's changes summary */}
          {todayHistories.length > 0 && (
            <div className="bg-app-surface border border-app-border rounded-xl p-4">
              <h3 className="text-sm font-medium text-app-text mb-2">📝 今日查看的档案变更</h3>
              <div className="space-y-1">
                {todayHistories.map((h: ProfileHistoryEntry) => (
                  <div key={h.id} className="text-xs text-app-textDim">
                    <span className="text-app-textMuted">{new Date(h.created_at).toLocaleTimeString('zh-CN')}</span> {h.content}
                  </div>
                ))}
              </div>
            </div>
          )}

          {profile.updated_at && (
            <p className="text-[10px] text-app-textMuted text-center">
              最后更新: {new Date(profile.updated_at).toLocaleString('zh-CN')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
