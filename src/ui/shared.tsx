import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { SPECIES } from '../data/index.ts'
import type { PlayerView } from '../game/types.ts'
import { itemName, number } from './view-model.ts'
import type { RunCommand } from './api.ts'
import { BattlePortrait } from './battle-replay.tsx'

export interface GamePanelProps {
  state: PlayerView
  now: number
  disabled: boolean
  run: RunCommand
  onEditQueuedProduction: (workerId: string, index: number) => void
  onLimitContinuousProduction: (workerId: string) => void
  onExtendFiniteProduction: (workerId: string) => void
}

export function Amounts({ items, inventory }: { items: Record<string, number>; inventory?: Record<string, number> }) {
  return <ul className="amounts">{Object.entries(items).map(([id, amount]) => {
    const owned = inventory?.[id] ?? 0
    return <li className={inventory && owned < amount ? 'shortfall' : ''} key={id}>
      <span>{itemName(id)}</span><strong>{number(amount)}</strong>{inventory && <small>{number(owned)} owned</small>}
    </li>
  })}</ul>
}

export function BudMark({ speciesId, large = false }: { speciesId: string; large?: boolean }) {
  const species = SPECIES[speciesId]
  return <div className={`bud-mark ${large ? 'bud-mark-large' : ''}`} data-affinity={species.affinity} aria-hidden="true">
    <BattlePortrait unit={{ id: speciesId, name: species.name, attack: species.attack, health: species.health, affinity: species.affinity, speciesId }} />
  </div>
}

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  // The dialog unmounts on close, so return focus to the control that opened it ourselves.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog.current?.showModal()
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }) }
  }, [])
  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={close} onClose={close}>
    <h2 id={titleId}>{title}</h2>
    {children}
  </dialog>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}
