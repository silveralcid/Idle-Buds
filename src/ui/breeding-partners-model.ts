import { compareBuds } from '../game/compare.ts'
import type { BudComparison } from '../game/compare.ts'
import { itemCount } from '../game/progression.ts'
import type { Bud, PlayerView } from '../game/types.ts'

export type PartnerFilter = 'compatible' | 'available' | 'all'
export const TONIC_REQUIRED = 'A Brood Tonic is required to enhance breeding.'

export interface BreedingPartner {
  bud: Bud
  comparison: BudComparison
  /** Compatibility is distinct from temporary commitments, egg capacity and requested enhancement. */
  compatible: boolean
  available: boolean
  reason: string | null
}

/** A bounded view of the owned roster, using the existing comparison and canonical breeding rules. */
export function breedingPartners(state: PlayerView, primaryId: string, enhanced = false, filter: PartnerFilter = 'compatible') {
  const primary = state.buds.find(bud => bud.id === primaryId)
  if (!primary) return { primary: null, compatible: 0, available: 0, total: 0, partners: [] as BreedingPartner[] }
  const all = state.buds.filter(bud => bud.id !== primaryId).map(bud => {
    const comparison = compareBuds(state, primaryId, bud.id)!
    const compatible = comparison.pair.offspringSpeciesId !== null
    const reason = comparison.pair.reason ?? (enhanced && itemCount(state, 'brood-tonic') < 1 ? TONIC_REQUIRED : null)
    return { bud, comparison, compatible, available: compatible && reason === null, reason }
  })
  return {
    primary, compatible: all.filter(partner => partner.compatible).length,
    available: all.filter(partner => partner.available).length, total: all.length,
    partners: all.filter(partner => filter === 'all' || (filter === 'available' ? partner.available : partner.compatible))
      .sort((left, right) => Number(right.available) - Number(left.available) || Number(right.compatible) - Number(left.compatible)),
  }
}
