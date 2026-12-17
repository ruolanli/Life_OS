import { useRef } from 'react'
import { giftLabels, type Mood, type ReplyDecoration } from '../../lib/companion'

const moodNames: Record<Mood, string> = { calm: '平静', happy: '开心', sad: '难过', angry: '生气' }

export function MoodFace({ mood }: { mood: Mood }) {
  return <span className={`chat-mood chat-mood-${mood}`} role="img" aria-label={moodNames[mood]} title={moodNames[mood]}>
    <span className="chat-mood-eye" /><span className="chat-mood-eye" /><span className="chat-mood-mouth" />
  </span>
}

export function GiftEnvelope({ gift }: { gift: NonNullable<ReplyDecoration['gift']> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const result = giftLabels[gift.kind]
  return <>
    <button type="button" className="chat-envelope" onClick={() => dialog.current?.showModal()}>
      <span className="chat-envelope-icon" aria-hidden="true">✉</span><span>拆开礼物</span>
    </button>
    <dialog ref={dialog} className="board-review gift-dialog" aria-label="收到的礼物">
      <div className="board-review-inner gift-reveal">
        <button type="button" className="board-pill is-quiet gift-close" aria-label="合上礼物" onClick={() => dialog.current?.close()}>×</button>
        <div className={`gift-illustration gift-${gift.kind}`} aria-hidden="true"><span>{gift.kind === 'flower' ? '✿' : gift.kind === 'star' ? '✦' : ''}</span></div>
        <h2>{result}</h2>
        {gift.note && <p>{gift.note}</p>}
      </div>
    </dialog>
  </>
}
