import { useTheme } from '../context/ThemeContext'
const themes = [
  { key: 'blue' as const, label: '奶油莓果', color: '#c78f9d' },
  { key: 'pink' as const, label: '草莓牛奶', color: '#e9a4ba' },
  { key: 'green' as const, label: '抹茶拿铁', color: '#8fae93' },
]
export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  return <div className="theme-row"><span>今日色调</span><div className="theme-swatches">{themes.map(({ key, label, color }) => <button key={key} aria-label={label} title={label} aria-pressed={theme === key} onClick={() => setTheme(key)} className={theme === key ? 'selected' : ''} style={{ background: color }} />)}</div></div>
}
