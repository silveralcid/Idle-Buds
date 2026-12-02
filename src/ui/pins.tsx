import { MAX_PINS, togglePin } from './pins-model.ts'

export interface PinControls {
  pins: string[]
  setPins: (pins: string[]) => void
}

export function PinButton({ id, title, pins, setPins }: PinControls & { id: string; title: string }) {
  const selected = pins.includes(id)
  return <button className="small quiet" aria-label={`${selected ? 'Unpin' : 'Pin'} ${title}`} aria-pressed={selected}
    disabled={!selected && pins.length >= MAX_PINS} onClick={() => setPins(togglePin(pins, id))}>
    {selected ? 'Unpin' : 'Pin to Outpost'}
  </button>
}
