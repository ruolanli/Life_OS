import { useClock } from '../hooks/useClock'

export default function Clock() {
  const { dateStr, timeStr } = useClock()

  return (
    <div className="px-2 py-1">
      <div className="text-[11px] text-app-textMuted">{dateStr}</div>
      <div className="mt-1 text-[28px] font-mono font-semibold tracking-tight text-app-text tabular-nums">
        {timeStr}
      </div>
    </div>
  )
}
