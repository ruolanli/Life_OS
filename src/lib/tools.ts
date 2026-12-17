import { supabase } from './supabase'
import { financeTools, executeFinanceTool } from './finance-tools'
import type { Profile, PomodoroSession, Project, Task, TaskLog, DiaryEntry, ProfileSection, ProfileField, ProfileHistoryEntry } from '../types'

// ============================================================
// All tool definitions
// ============================================================
export const tools = [
  // --- Personal ---
  {
    type: 'function' as const,
    function: {
      name: 'get_personal_info',
      description: '读取用户的个人信息（身高、体重、维度等）',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_personal_info',
      description: '更新个人信息',
      parameters: {
        type: 'object',
        properties: {
          height: { type: 'number', description: '身高(cm)' },
          weight: { type: 'number', description: '体重(kg)' },
          bust: { type: 'number', description: '胸围(cm)' },
          waist: { type: 'number', description: '腰围(cm)' },
          hip: { type: 'number', description: '臀围(cm)' },
          notes: { type: 'string', description: '备注' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_current_time',
      description: '获取当前日期和时间',
      parameters: { type: 'object', properties: {} },
    },
  },

  // --- Finance ---
  ...financeTools,

  // --- Pomodoro ---
  {
    type: 'function' as const,
    function: {
      name: 'get_pomodoro_history',
      description: '获取番茄钟历史记录。可指定日期范围。当用户询问"我今天做了几个番茄钟"、"这周专注了多久"时调用。',
      parameters: {
        type: 'object',
        properties: {
          start_date: { type: 'string', description: '开始日期 YYYY-MM-DD（可选）' },
          end_date: { type: 'string', description: '结束日期 YYYY-MM-DD（可选）' },
          limit: { type: 'number', description: '返回条数，默认 20' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'add_pomodoro',
      description: '记录一个番茄钟。当用户说"我刚完成了一个番茄钟"、"我专注了25分钟做XX"时调用。',
      parameters: {
        type: 'object',
        properties: {
          task_name: { type: 'string', description: '任务名称，如"写代码"、"看书"' },
          duration_minutes: { type: 'number', description: '时长（分钟），默认 25' },
          notes: { type: 'string', description: '备注（可选）' },
        },
        required: ['task_name'],
      },
    },
  },

  // --- Projects & Tasks ---
  {
    type: 'function' as const,
    function: {
      name: 'get_projects',
      description: '获取所有项目列表',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_project',
      description: '创建新项目',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '项目名称' },
          description: { type: 'string', description: '项目描述（可选）' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_tasks',
      description: '获取任务列表，可按项目、状态筛选。当用户询问进度时调用。',
      parameters: {
        type: 'object',
        properties: {
          project_id: { type: 'number', description: '项目 ID（可选）' },
          status: { type: 'string', enum: ['todo', 'in_progress', 'done'], description: '状态筛选（可选）' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_task',
      description: '创建新任务',
      parameters: {
        type: 'object',
        properties: {
          project_id: { type: 'number', description: '所属项目 ID' },
          title: { type: 'string', description: '任务标题' },
          description: { type: 'string', description: '任务描述（可选）' },
          priority: { type: 'string', enum: ['low', 'medium', 'high'], description: '优先级（可选）' },
          due_date: { type: 'string', description: '截止日期 YYYY-MM-DD（可选）' },
        },
        required: ['project_id', 'title'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_task_progress',
      description: `更新任务进度。这是最重要的工具——当用户在对话中提到任何与任务相关的事情时，你需要自己判断：
- 用户说"做完了XX" → status: done, progress: 100
- 用户说"开始做XX" → status: in_progress, progress: 10-20
- 用户说"XX做了一半" → progress: 50
- 用户说"XX做了70%" → progress: 70
- 用户说"XX遇到困难" → 可以降低进度或添加日志
请根据对话上下文推理出合适的进度和状态。`,
      parameters: {
        type: 'object',
        properties: {
          task_id: { type: 'number', description: '任务 ID' },
          status: { type: 'string', enum: ['todo', 'in_progress', 'done'], description: '新状态（可选）' },
          progress: { type: 'number', description: '进度 0-100（可选）' },
          log: { type: 'string', description: '进度变更说明/日志（可选）' },
        },
        required: ['task_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'delete_task',
      description: '仅在用户明确要求删除时，按任务 ID 删除一项任务及其进度日志。先用 get_tasks 核对目标，无法确定时问用户。应用会显示任务并要求确认；用户取消后不要再次尝试。',
      parameters: {
        type: 'object',
        properties: {
          task_id: { type: 'integer', minimum: 1, description: '用 get_tasks 核对过的任务 ID' },
        },
        required: ['task_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_task_logs',
      description: '获取某个任务的进度变更日志',
      parameters: {
        type: 'object',
        properties: {
          task_id: { type: 'number', description: '任务 ID' },
          limit: { type: 'number', description: '返回条数，默认 20' },
        },
        required: ['task_id'],
      },
    },
  },

  // --- Diary ---
  {
    type: 'function' as const,
    function: {
      name: 'get_diary_entries',
      description: '获取日记列表。可按日期范围筛选。',
      parameters: {
        type: 'object',
        properties: {
          start_date: { type: 'string', description: '开始日期 YYYY-MM-DD（可选）' },
          end_date: { type: 'string', description: '结束日期 YYYY-MM-DD（可选）' },
          limit: { type: 'number', description: '返回条数，默认 20' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'save_diary',
      description: '创建或更新日记。如果指定 entry_id 则更新，否则创建新日记。当用户说"帮我把今天的事写进日记"或"今天心情很好"时调用。',
      parameters: {
        type: 'object',
        properties: {
          entry_id: { type: 'number', description: '日记 ID（更新时传入）' },
          title: { type: 'string', description: '标题（可选）' },
          content: { type: 'string', description: '日记内容' },
          mood: { type: 'string', description: '心情，如"开心"、"难过"、"平静"等（可选）' },
          entry_date: { type: 'string', description: '日期 YYYY-MM-DD（可选，默认今天）' },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'delete_diary',
      description: '删除日记条目',
      parameters: {
        type: 'object',
        properties: {
          entry_id: { type: 'number', description: '日记 ID' },
        },
        required: ['entry_id'],
      },
    },
  },

  // --- Profile Sections (动态板块) ---
  {
    type: 'function' as const,
    function: {
      name: 'get_profile_sections',
      description: '获取所有个人档案板块列表。当需要查找合适的板块来记录信息时，先调用此工具。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'create_profile_section',
      description: `创建一个新的个人档案板块。当没有现成板块可以记录信息时调用。
例如：用户说喜欢吃辣，没有"口味偏好"板块，就创建一个。命名要简洁准确（2-4个字）。`,
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '板块名称，2-4个字，如"口味偏好"、"健康状况"、"生活习惯"' },
          icon: { type: 'string', description: '板块图标 emoji，如🍜、❤️、🌙' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_section_fields',
      description: '获取某个板块的所有字段。先看看板块里有什么字段，再决定是否需要新增字段或修改现有字段。',
      parameters: {
        type: 'object',
        properties: {
          section_id: { type: 'number', description: '板块 ID' },
        },
        required: ['section_id'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_section_field',
      description: `更新或创建板块中的字段。如果字段不存在则创建，存在则更新。同时会自动记录一条历史。
例如：用户说"我长胖了两斤"，找到"身材数据"板块，更新 weight 字段；用户说"我喜欢吃辣"，找到"口味偏好"板块，更新"辣度"字段为"喜欢"。`,
      parameters: {
        type: 'object',
        properties: {
          section_id: { type: 'number', description: '板块 ID' },
          key: { type: 'string', description: '字段名，如"weight"、"辣度"、"就寝时间"' },
          value: { type: 'string', description: '字段值' },
          history_note: { type: 'string', description: '历史记录备注，如"用户说今天体重70kg"（可选）' },
        },
        required: ['section_id', 'key', 'value'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'get_section_history',
      description: '获取某个板块的历史变更记录。',
      parameters: {
        type: 'object',
        properties: {
          section_id: { type: 'number', description: '板块 ID' },
          limit: { type: 'number', description: '返回条数，默认 20' },
        },
        required: ['section_id'],
      },
    },
  },
]

// ============================================================
// Tool execution
// ============================================================
export async function executeTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
  // Finance tools
  if (['get_ledgers', 'create_ledger', 'get_finance_summary', 'get_transactions', 'add_transaction', 'delete_transaction'].includes(name)) {
    return executeFinanceTool(name, args)
  }

  switch (name) {
    // --- Personal ---
    case 'get_personal_info': {
      const { data, error } = await supabase.from('personal_info').select('*').single()
      if (error) return `获取个人信息失败: ${error.message}`
      if (!data) return '暂无个人信息记录'
      const p = data as Profile
      return [
        `身高: ${p.height ?? '未记录'} cm`,
        `体重: ${p.weight ?? '未记录'} kg`,
        `胸围: ${p.bust ?? '未记录'} cm`,
        `腰围: ${p.waist ?? '未记录'} cm`,
        `臀围: ${p.hip ?? '未记录'} cm`,
        `备注: ${p.notes || '无'}`,
        `最后更新: ${p.updated_at || '未知'}`,
      ].join('\n')
    }
    case 'update_personal_info': {
      const updates: Record<string, unknown> = {}
      const fields = ['height', 'weight', 'bust', 'waist', 'hip', 'notes']
      for (const f of fields) {
        if (args[f] !== undefined) updates[f] = args[f]
      }
      if (Object.keys(updates).length === 0) return '没有需要更新的字段'
      const { error } = await supabase
        .from('personal_info').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', 1)
      if (error) return `更新失败: ${error.message}`
      return `个人信息已更新: ${Object.entries(updates).map(([k, v]) => `${k}=${v}`).join(', ')}`
    }
    case 'get_current_time': {
      const now = new Date()
      return `当前时间: ${now.toLocaleString('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'long',
      })}`
    }

    // --- Pomodoro ---
    case 'get_pomodoro_history': {
      let query = supabase.from('pomodoro_sessions').select('*').order('ended_at', { ascending: false })
      if (args.start_date) query = query.gte('started_at', args.start_date)
      if (args.end_date) query = query.lte('started_at', args.end_date)
      query = query.limit((args.limit as number) || 20)
      const { data, error } = await query
      if (error) return `获取番茄钟记录失败: ${error.message}`
      if (!data?.length) return '暂无番茄钟记录'
      const sessions = data as PomodoroSession[]
      const totalMin = sessions.reduce((s, p) => s + p.duration_minutes, 0)
      const summary = `共 ${sessions.length} 个番茄钟，总专注 ${totalMin} 分钟`
      const list = sessions.map((p) =>
        `🍅 ${p.task_name} | ${p.duration_minutes}分钟 | ${new Date(p.ended_at).toLocaleString('zh-CN')}${p.notes ? ` | ${p.notes}` : ''}`
      ).join('\n')
      return `${summary}\n\n${list}`
    }
    case 'add_pomodoro': {
      const taskName = args.task_name as string
      const duration = (args.duration_minutes as number) || 25
      const notes = (args.notes as string) || ''
      const now = new Date().toISOString()
      const startedAt = new Date(Date.now() - duration * 60000).toISOString()
      const { error } = await supabase.from('pomodoro_sessions').insert({
        task_name: taskName, duration_minutes: duration, notes,
        started_at: startedAt, ended_at: now,
      })
      if (error) return `记录番茄钟失败: ${error.message}`
      return `已记录番茄钟: ${taskName} | ${duration}分钟 🍅`
    }

    // --- Projects & Tasks ---
    case 'get_projects': {
      const { data, error } = await supabase.from('projects').select('*').order('created_at', { ascending: false })
      if (error) return `获取项目失败: ${error.message}`
      if (!data?.length) return '暂无项目'
      return (data as Project[]).map((p) => `[${p.id}] ${p.name}${p.description ? ` - ${p.description}` : ''}`).join('\n')
    }
    case 'create_project': {
      const name = args.name as string
      const desc = (args.description as string) || ''
      const { data, error } = await supabase.from('projects').insert({ name, description: desc }).select('id').single()
      if (error) return `创建项目失败: ${error.message}`
      return `项目"${name}"已创建，ID: ${data.id}`
    }
    case 'get_tasks': {
      let query = supabase.from('tasks').select('*').order('created_at', { ascending: true })
      if (args.project_id) query = query.eq('project_id', args.project_id)
      if (args.status) query = query.eq('status', args.status)
      const { data, error } = await query
      if (error) return `获取任务失败: ${error.message}`
      if (!data?.length) return '暂无任务'
      const statusLabel: Record<string, string> = { todo: '📋', in_progress: '🔄', done: '✅' }
      return (data as Task[]).map((t) =>
        `${statusLabel[t.status] || ''} [${t.id}] ${t.title} | 进度:${t.progress}% | 状态:${t.status} | 优先级:${t.priority}${t.due_date ? ` | 截止:${t.due_date}` : ''}`
      ).join('\n')
    }
    case 'create_task': {
      const { data, error } = await supabase.from('tasks').insert({
        project_id: args.project_id,
        title: args.title as string,
        description: (args.description as string) || '',
        priority: (args.priority as string) || 'medium',
        due_date: args.due_date || null,
      }).select('id').single()
      if (error) return `创建任务失败: ${error.message}`
      return `任务"${args.title}"已创建，ID: ${data.id}`
    }
    case 'update_task_progress': {
      const taskId = args.task_id as number
      // Get current task state
      const { data: current } = await supabase.from('tasks').select('*').eq('id', taskId).single()
      if (!current) return `任务 ID:${taskId} 不存在`
      const task = current as Task
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
      if (args.status !== undefined) updates.status = args.status
      if (args.progress !== undefined) updates.progress = args.progress
      if (args.status === 'done' && args.progress === undefined) updates.progress = 100
      const { error } = await supabase.from('tasks').update(updates).eq('id', taskId)
      if (error) return `更新任务失败: ${error.message}`

      // Add log
      if (args.log) {
        await supabase.from('task_logs').insert({
          task_id: taskId,
          content: args.log as string,
          progress_before: task.progress,
          progress_after: (args.progress as number) ?? task.progress,
        })
      }

      const newProgress = (args.progress as number) ?? task.progress
      const newStatus = (args.status as string) ?? task.status
      return `任务"${task.title}"已更新: 进度 ${task.progress}% → ${newProgress}%, 状态: ${newStatus}`
    }
    case 'delete_task': {
      const taskId = args.task_id
      if (typeof taskId !== 'number' || !Number.isSafeInteger(taskId) || taskId < 1) {
        return '删除失败：请提供有效的任务 ID。'
      }

      const { data: task, error: lookupError } = await supabase
        .from('tasks').select('id, title, projects(name)').eq('id', taskId).maybeSingle()
      signal?.throwIfAborted()
      if (lookupError) return '无法读取任务，未执行删除。'
      if (!task) return `找不到任务 #${taskId}，未执行删除。`

      const project = task.projects as { name?: string } | null
      const projectLine = project?.name ? `\n所属计划：${project.name}` : ''
      if (!window.confirm(`AI 请求删除任务 #${task.id}「${task.title}」。${projectLine}\n\n进度日志也会删除，此操作无法撤销。`)) {
        return '用户取消了删除，任务没有修改。不要再次尝试。'
      }

      const { data: deleted, error: deleteError } = await supabase
        .from('tasks').delete().eq('id', taskId).eq('title', task.title).select('id').maybeSingle()
      if (deleteError) return '删除请求失败，请刷新任务列表确认结果。'
      if (!deleted) return `任务 #${taskId} 已变更或不可访问，本次未删除。请重新读取任务列表。`
      window.dispatchEvent(new Event('lifeos:data-changed'))
      return `已删除任务 #${taskId}「${task.title}」及其进度日志。`
    }
    case 'get_task_logs': {
      const { data, error } = await supabase
        .from('task_logs').select('*').eq('task_id', args.task_id)
        .order('created_at', { ascending: false }).limit((args.limit as number) || 20)
      if (error) return `获取日志失败: ${error.message}`
      if (!data?.length) return '暂无进度日志'
      return (data as TaskLog[]).map((l) =>
        `[${new Date(l.created_at).toLocaleString('zh-CN')}] ${l.content} (进度: ${l.progress_before}% → ${l.progress_after}%)`
      ).join('\n')
    }

    // --- Diary ---
    case 'get_diary_entries': {
      let query = supabase.from('diary_entries').select('*').order('entry_date', { ascending: false })
      if (args.start_date) query = query.gte('entry_date', args.start_date)
      if (args.end_date) query = query.lte('entry_date', args.end_date)
      query = query.limit((args.limit as number) || 20)
      const { data, error } = await query
      if (error) return `获取日记失败: ${error.message}`
      if (!data?.length) return '暂无日记'
      return (data as DiaryEntry[]).map((e) =>
        `[${e.id}] ${e.entry_date} | ${e.title || '无标题'} | 心情:${e.mood || '未标注'}\n${e.content.slice(0, 200)}${e.content.length > 200 ? '...' : ''}`
      ).join('\n\n')
    }
    case 'save_diary': {
      const entryDate = (args.entry_date as string) || new Date().toISOString().slice(0, 10)
      const payload = {
        title: (args.title as string) || '',
        content: args.content as string,
        mood: (args.mood as string) || '',
        entry_date: entryDate,
        updated_at: new Date().toISOString(),
      }
      if (args.entry_id) {
        const { error } = await supabase.from('diary_entries').update(payload).eq('id', args.entry_id)
        if (error) return `更新日记失败: ${error.message}`
        return `日记 [ID:${args.entry_id}] 已更新`
      } else {
        const { data, error } = await supabase.from('diary_entries').insert(payload).select('id').single()
        if (error) return `保存日记失败: ${error.message}`
        return `日记已保存，ID: ${data.id}`
      }
    }
    case 'delete_diary': {
      const { error } = await supabase.from('diary_entries').delete().eq('id', args.entry_id)
      if (error) return `删除失败: ${error.message}`
      return `日记 ID:${args.entry_id} 已删除`
    }

    // --- Profile Sections ---
    case 'get_profile_sections': {
      const { data, error } = await supabase.from('profile_sections').select('*').order('created_at', { ascending: true })
      if (error) return `获取板块失败: ${error.message}`
      if (!data?.length) return '暂无板块，需要创建第一个板块。'
      return (data as ProfileSection[]).map((s) => `[${s.id}] ${s.icon} ${s.name}`).join('\n')
    }
    case 'create_profile_section': {
      const name = args.name as string
      const icon = (args.icon as string) || '📋'
      const { data, error } = await supabase.from('profile_sections').insert({ name, icon }).select('id').single()
      if (error) return `创建板块失败: ${error.message}`
      return `板块"${icon} ${name}"已创建，ID: ${data.id}`
    }
    case 'get_section_fields': {
      const { data, error } = await supabase.from('profile_fields').select('*').eq('section_id', args.section_id)
      if (error) return `获取字段失败: ${error.message}`
      if (!data?.length) return '该板块暂无字段'
      return (data as ProfileField[]).map((f) => `${f.key}: ${f.value} [ID:${f.id}]`).join('\n')
    }
    case 'update_section_field': {
      const sectionId = args.section_id as number
      const key = args.key as string
      const value = args.value as string
      // Upsert field
      const { data: existing } = await supabase.from('profile_fields').select('id').eq('section_id', sectionId).eq('key', key).maybeSingle()
      if (existing) {
        await supabase.from('profile_fields').update({ value, updated_at: new Date().toISOString() }).eq('id', existing.id)
      } else {
        await supabase.from('profile_fields').insert({ section_id: sectionId, key, value })
      }
      // Add history
      const historyNote = (args.history_note as string) || `${key} 更新为 ${value}`
      await supabase.from('profile_history').insert({ section_id: sectionId, content: historyNote })
      return `板块字段已更新: ${key} = ${value}`
    }
    case 'get_section_history': {
      const { data, error } = await supabase
        .from('profile_history').select('*').eq('section_id', args.section_id)
        .order('created_at', { ascending: false }).limit((args.limit as number) || 20)
      if (error) return `获取历史失败: ${error.message}`
      if (!data?.length) return '暂无历史记录'
      return (data as ProfileHistoryEntry[]).map((h) => `[${new Date(h.created_at).toLocaleString('zh-CN')}] ${h.content}`).join('\n')
    }

    default:
      return `未知工具: ${name}`
  }
}
