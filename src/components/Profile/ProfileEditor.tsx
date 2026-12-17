import { useRef, useState } from 'react'
import type { Profile } from '../../types'

interface Props {
  profile: Profile
  onSave: (updates: Partial<Profile>) => Promise<boolean>
  error: string | null
  onCancel: () => void
}

interface Field {
  key: string
  label: string
  unit: string
  value: number | null
}

export default function ProfileEditor({ profile, onSave, onCancel, error }: Props) {
  const [fields, setFields] = useState<Field[]>([
    { key: 'height', label: '身高', unit: 'cm', value: profile.height },
    { key: 'weight', label: '体重', unit: 'kg', value: profile.weight },
    { key: 'bust', label: '胸围', unit: 'cm', value: profile.bust },
    { key: 'waist', label: '腰围', unit: 'cm', value: profile.waist },
    { key: 'hip', label: '臀围', unit: 'cm', value: profile.hip },
  ])
  const [notes, setNotes] = useState(profile.notes)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [formError, setFormError] = useState<string | null>(null)

  const updateField = (key: string, raw: string) => {
    setFields((prev) =>
      prev.map((f) => {
        if (f.key !== key) return f
        if (raw === '') return { ...f, value: null }
        const num = parseFloat(raw)
        return { ...f, value: isNaN(num) ? f.value : num }
      }),
    )
  }

  const handleSave = async () => {
    if (savingRef.current) return
    if (fields.some((field) => field.value !== null && (!Number.isFinite(field.value) || field.value <= 0 || field.value > 1000))) { setFormError('请填写 0 到 1000 之间的数值，或留空。'); return }
    savingRef.current = true; setSaving(true); setFormError(null)
    const updates: Partial<Profile> = { notes }
    for (const f of fields) {
      ;(updates as Record<string, unknown>)[f.key] = f.value
    }
    try { await onSave(updates) } catch { setFormError('保存失败，请重试。') }
    finally { savingRef.current = false; setSaving(false) }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-lg mx-auto py-8 px-6">
        <h2 className="text-xl font-bold text-app-text mb-6">编辑个人信息</h2>

        {(formError || error) && <p role="alert" className="text-sm text-red-700 mb-4">{formError || error}</p>}
        <div className="bg-app-surface rounded-xl border border-app-border p-5 space-y-4">
          {fields.map((f) => (
            <div key={f.key}>
              <label htmlFor={`profile-${f.key}`} className="block text-sm text-app-textDim mb-1">{f.label}</label>
              <div className="flex items-center gap-2">
                <input
                  id={`profile-${f.key}`} min="0.1" max="1000" disabled={saving} type="number"
                  value={f.value ?? ''}
                  onChange={(e) => updateField(f.key, e.target.value)}
                  step="0.1"
                  className="flex-1 bg-app-bg border border-app-border rounded-lg px-3 py-2 text-app-text text-sm focus:outline-none focus:border-app-accent"
                  placeholder={`输入${f.label}`}
                />
                <span className="text-app-textMuted text-sm w-8">{f.unit}</span>
              </div>
            </div>
          ))}

          <div>
            <label htmlFor="profile-notes" className="block text-sm text-app-textDim mb-1">备注</label>
            <textarea disabled={saving} id="profile-notes" maxLength={10000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full bg-app-bg border border-app-border rounded-lg px-3 py-2 text-app-text text-sm focus:outline-none focus:border-app-accent resize-none"
              placeholder="输入备注..."
            />
          </div>
        </div>

        <div className="flex gap-3 mt-6">
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 bg-app-accent hover:bg-app-accentHover disabled:opacity-50 text-white py-2.5 rounded-lg text-sm font-medium transition-colors"
          >
            {saving ? '保存中...' : '保存'}
          </button>
          <button
            disabled={saving} onClick={onCancel}
            className="flex-1 bg-app-surfaceAlt hover:opacity-80 text-app-text py-2.5 rounded-lg text-sm transition-colors"
          >
            取消
          </button>
        </div>
      </div>
    </div>
  )
}
