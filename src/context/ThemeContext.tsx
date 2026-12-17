import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'

type Theme = 'blue' | 'pink' | 'green'

interface ThemeContextValue {
  theme: Theme
  setTheme: (t: Theme) => void
  themeLabel: string
}

const labels: Record<Theme, string> = { blue: '奶油莓果', pink: '草莓牛奶', green: '抹茶拿铁' }

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'blue',
  setTheme: () => {},
  themeLabel: '奶油莓果',
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const stored = localStorage.getItem('lifeos-theme')
      return (stored === 'blue' || stored === 'pink' || stored === 'green') ? stored : 'blue'
    } catch { return 'blue' }
  })

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try { localStorage.setItem('lifeos-theme', theme) } catch { /* Storage can be blocked. */ }
  }, [theme])

  return (
    <ThemeContext.Provider value={{ theme, setTheme: setThemeState, themeLabel: labels[theme] }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
