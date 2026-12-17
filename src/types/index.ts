import type { MessageMetadata } from '../lib/companion'

export interface Profile {
  height: number | null
  weight: number | null
  bust: number | null
  waist: number | null
  hip: number | null
  avatar: string
  notes: string
  updated_at?: string
}

export interface Message {
  id: number
  dbId?: number
  role: 'user' | 'assistant' | 'tool'
  content: string
  metadata?: MessageMetadata
  animateParts?: boolean
  created_at: string
}

export interface ChatSession {
  id: number
  title: string
  personality: Personality
  persona_name?: string | null
  persona_prompt?: string | null
  created_at: string
}

// --- Dynamic Profile Sections ---
export interface ProfileSection {
  id: number
  name: string
  icon: string
  created_at: string
}

export interface ProfileField {
  id: number
  section_id: number
  key: string
  value: string
  updated_at: string
}

export interface ProfileHistoryEntry {
  id: number
  section_id: number
  content: string
  created_at: string
}

// --- Finance ---
export interface Ledger {
  id: number
  name: string
  description: string
  created_at: string
}

export interface Transaction {
  id: number
  ledger_id: number
  type: 'income' | 'expense'
  amount: number
  category: string
  description: string
  date: string
  created_at: string
}

export interface FinanceSummary {
  totalIncome: number
  totalExpense: number
  balance: number
  byCategory: { category: string; amount: number }[]
}

// --- Pomodoro ---
export interface PomodoroSession {
  id: number
  task_name: string
  duration_minutes: number
  status: 'completed' | 'interrupted'
  started_at: string
  ended_at: string
  notes: string
}

// --- Projects ---
export interface Project {
  id: number
  name: string
  description: string
  created_at: string
}

export interface Task {
  id: number
  project_id: number
  title: string
  description: string
  status: 'todo' | 'in_progress' | 'done'
  progress: number
  priority: 'low' | 'medium' | 'high'
  due_date: string | null
  created_at: string
  updated_at: string
}

export interface TaskLog {
  id: number
  task_id: number
  content: string
  progress_before: number
  progress_after: number
  created_at: string
}

// --- Diary ---
export interface DiaryEntry {
  id: number
  title: string
  content: string
  mood: string
  entry_date: string
  created_at: string
  updated_at: string
}

export type NavPage = 'profile' | 'chat' | 'finance' | 'pomodoro' | 'projects' | 'diary'

export type Personality = 'default' | 'golden_retriever' | 'butler'
