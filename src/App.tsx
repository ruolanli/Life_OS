import { ThemeProvider } from './context/ThemeContext'
import Layout from './components/Layout'
import AuthGate from './components/AuthGate'
import ErrorBoundary from './components/ErrorBoundary'
import { desktop } from './lib/desktop'

export default function App() {
  return (
    <ErrorBoundary><ThemeProvider>{desktop ? <Layout /> : <AuthGate><Layout /></AuthGate>}</ThemeProvider></ErrorBoundary>
  )
}
