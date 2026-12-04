export type Affinity = 'Core' | 'Surge' | 'Bloom' | 'Echo'

export type ProductionSkill = 'Mining' | 'Woodcutting' | 'Fishing' | 'Farming' | 'Crafting' | 'Cooking' | 'Synthesis'
export type CombatSkill = 'Melee' | 'Ranged' | 'Resonance' | 'Vitality'
export type Skill = ProductionSkill | CombatSkill
export type ZoneId = 'earth' | 'glassreach' | 'hollowtide'
export type Tier = 1 | 2 | 3
export type IVs = Record<'attack' | 'health' | 'gather' | 'craft', number>
export type Trait = 'Stalwart' | 'Keen' | 'Diligent' | 'Precise'
export type Technique = 'Guard' | 'Strike' | 'Mend'
/** Triggered signature abilities, one per species (battle rules version 2). */
export type AbilityId = 'rally' | 'bulwark' | 'pierce' | 'second-wind' | 'avenge' | 'last-gift'
export type AbilityName = 'Rally' | 'Bulwark' | 'Pierce' | 'Second Wind' | 'Avenge' | 'Last Gift'
export type AbilityTrigger = 'battle start' | 'enters the frontline' | 'first attack' | 'survives a hit at half health or less' | 'an ally Bud is defeated' | 'this Bud is defeated'
/** Battle ability effects: techniques, the version-2 Command aura and the signature abilities. */
export type BattleEffect = Technique | 'Command' | AbilityName
export type Sex = 'Female' | 'Male' | 'Asexual'
export type Upgrade = 'tool' | 'worker' | 'storage' | 'remote'
export type GearSlot = 'weapon' | 'armor'
export type Rarity = 'Common' | 'Uncommon' | 'Rare'

export interface Species {
  id: string
  name: string
  affinity: Affinity
  tier: Tier
  rarity: Rarity
  attack: number
  health: number
  aptitudes: readonly ProductionSkill[]
  ability: Technique
  /** Triggered battle ability. Separate from the technique `ability`. */
  signature: AbilityId
  techniques: readonly Technique[]
  breedingGroup: string
  asexual?: boolean
  capturePenalty: number
}

export interface Bud {
  id: string
  speciesId: string
  sex: Sex
  ivs: IVs
  trait: Trait
  xp: number
  protected: boolean
  technique?: Technique
  bond: number
}

export interface Gear {
  id: string
  definitionId: string
  slot: GearSlot
  bonus: number
  technique?: Technique
  maker?: string
}

export interface Egg {
  id: string
  speciesId: string
  readyAt: number
  source: 'wild' | 'bred'
}

export interface EggGenetics {
  ivs: IVs
  trait: Trait
  sex: Sex
}

export interface CaptureFilter {
  condition: 'new' | 'undiscovered' | 'rarity' | 'species' | 'affinity' | 'any'
  value?: string
  itemId: string | 'skip'
}

export type ActivityOrder =
  | { kind: 'gather'; nodeId: string; count?: number }
  | { kind: 'craft'; recipeId: string; count?: number | null; markMaker?: boolean }
  | { kind: 'battle'; zoneId: ZoneId; count?: number }

/** Saved production intent uses the same orders as the live scheduler, without battle or worker state. */
export type ProductionOrder = Exclude<ActivityOrder, { kind: 'battle' }>
export type FiniteCraftOrder = Extract<ProductionOrder, { kind: 'craft' }> & { count: number }
export interface ProductionPlan {
  name: string
  orders: ProductionOrder[]
}

/** Named production intent with explicit default workers; application may explicitly remap every entry. */
export interface ProductionSetup {
  name: string
  workers: { workerId: string; orders: ProductionOrder[] }[]
}

export interface Activity {
  workerId: string
  status: 'running' | 'paused' | 'blocked' | 'complete'
  order: ActivityOrder
  durationMs: number
  nextAt: number | null
  remainingMs: number
  remainingCount: number | null
  queue: ActivityOrder[]
  stopReason?: string
  /** A craft cycle earned its time but could not consume inputs above a production floor. */
  reserveHeld?: boolean
}

export interface BattleUnit {
  id: string
  name: string
  speciesId?: string
  attack: number
  health: number
  affinity?: Affinity
  ability?: Technique
  technique?: Technique
  /** Triggered signature ability of a Bud; the Tender has none. */
  signature?: AbilityId
}

export interface BattleTeam {
  buds: BattleUnit[]
  commander: BattleUnit
}

export interface BattleEvent {
  type: 'enter' | 'hit' | 'ability' | 'defeat' | 'end'
  round: number
  actor?: string
  target?: string
  amount?: number
  /** Authoritative resulting target HP for hits and healing. */
  health?: number
  effect?: BattleEffect
  text: string
}

export interface BattleResult {
  version: number
  winner: 'left' | 'right' | 'draw'
  rounds: number
  events: BattleEvent[]
  /** Absent only on saved battles created before visual playback. */
  initial?: { left: BattleTeam; right: BattleTeam }
}

export interface EncounterResult {
  id?: string
  completedAt?: number
  zoneId: ZoneId
  speciesId: string
  battle: BattleResult
  capture: { outcome: 'caught' | 'failed' | 'skipped' | 'unavailable'; reason: string; itemId?: string; chance?: number }
}

export interface Breeding {
  primaryId: string
  secondaryId: string
  speciesId: string
  readyAt: number
  enhanced: boolean
}

export interface GameStats {
  catches: number
  battles: number
  wins: number
  zoneWins: Record<ZoneId, number>
  gathered: number
  crafted: number
  hatched: number
  coinsEarned: number
  coinsSpent: number
}

export interface PendingReward {
  items: Record<string, number>
  gear: Gear[]
}

export type StorageReservation = { kind: 'item'; itemId: string } | { kind: 'gear' } | { kind: 'bud' }

/** A saved formation and Tender loadout. Gear ids reference owned equipment; presets never reserve or move assets. */
export interface FormationPreset {
  name: string
  budIds: string[]
  weapon: string | null
  armor: string | null
}

/** What a species has ever brought the player. Never decremented: selling or releasing keeps the discovery. */
export interface SpeciesRecord {
  caught: number
  hatched: number
  received: number
  firstAt: number
  /** Seeded by the v3 to v4 migration: earlier history is unknown. */
  migrated?: true
}

/** One challenge's record: attempts and clears, the first clear time, and the last attempt's per-wave battles. */
export interface ChallengeRecord {
  attempts: number
  clears: number
  firstClearAt?: number
  lastAt: number
  last: { won: boolean; waves: BattleResult[] }
}

/** A notable fact, stamped with simulated game time. `n` counts up forever so clients can tell what is new. */
export type JournalEntry = { n: number; at: number } & (
  | { kind: 'skill'; skill: Skill; level: number }
  | { kind: 'bud-level'; budId: string; speciesId: string; level: number }
  | { kind: 'zone'; zoneId: ZoneId }
  | { kind: 'species'; speciesId: string }
  | { kind: 'hatch'; speciesId: string }
  | { kind: 'challenge'; challengeId: string }
  | { kind: 'gear-max'; gearId: string; bonus: number }
)
export type JournalFact = JournalEntry extends infer E ? E extends JournalEntry ? Omit<E, 'n'> : never : never

export interface PlayerView {
  version: number
  name: string
  lastAt: number
  zoneId: ZoneId
  unlockedZones: ZoneId[]
  discoveries: string[]
  inventory: Record<string, number>
  pendingRewards: Record<string, PendingReward>
  storageReservations: Record<string, StorageReservation>
  pendingRefundCoins?: number
  coins: number
  xp: Record<Skill, number>
  buds: Bud[]
  equipment: Gear[]
  eggs: Egg[]
  formation: string[]
  loadout: Partial<Record<GearSlot, string>>
  activities: Record<string, Activity>
  upgrades: Record<Upgrade, number>
  captureFilters: CaptureFilter[]
  breeding: Breeding | null
  lastEncounter: EncounterResult | null
  stats: GameStats
  /** Discovery log by species id; a species is discovered once it has a record. */
  speciesLog: Record<string, SpeciesRecord>
  foodUntil: number
  /** Optional keep-fed plan: a Tender gather completion eats one meal above the reserve once the bonus has ended. */
  mealPlan?: { itemId: string; reserve: number }
  /** Up to three saved formation presets by slot; absent means none. */
  presets?: (FormationPreset | null)[]
  /** Up to three reusable per-worker production configurations; absent means none. */
  productionPlans?: (ProductionPlan | null)[]
  /** Up to three reusable multi-worker configurations; absent means none. */
  productionSetups?: (ProductionSetup | null)[]
  /** Ordinary recipe-input floors only; missing means no floors. Retired inputs are inert. */
  productionReserves?: Record<string, number>
  /** Challenge ladder records by challenge id; absent until the first attempt. */
  challenges?: Record<string, ChallengeRecord>
  /** Newest-last event journal, capped; absent means empty. */
  journal?: JournalEntry[]
}

export interface GameState extends PlayerView {
  seed: string
  rngCounter: number
  nextId: number
  eggGenetics: Record<string, EggGenetics>
}

export interface AdvanceSummary {
  from: number
  to: number
  simulatedMs: number
  discardedMs: number
  cycles: number
  items: Record<string, number>
  xp: Partial<Record<Skill, number>>
  budXp: Record<string, number>
  coins: number
  catches: number
  eggs: number
  stopped: { workerId: string; reason: string }[]
}

export type GameCommand =
  | { type: 'startActivity'; order: ActivityOrder; workerId?: string }
  | { type: 'queueActivity'; order: ActivityOrder; workerId?: string }
  // A missing confirmation decodes for historical receipt replay, but cannot execute a new action.
  | { type: 'removeQueued'; workerId?: string; index: number; expected?: string }
  | { type: 'moveQueued'; workerId?: string; index: number; to: number; expected?: string }
  | { type: 'editQueuedProductionCount'; workerId: string; index: number; count: number; expected: string }
  | { type: 'limitContinuousProduction'; workerId: string; count: number; expected: string }
  | { type: 'extendFiniteProduction'; workerId: string; additionalCount: number; expected: string }
  | { type: 'pauseActivity' | 'resumeActivity' | 'stopActivity'; workerId?: string }
  | { type: 'travel' | 'unlockZone'; zoneId: ZoneId }
  | { type: 'buyUpgrade'; upgrade: Upgrade }
  | { type: 'setFormation'; budIds: string[] }
  | { type: 'equip'; slot: GearSlot; gearId: string | null }
  | { type: 'setCaptureFilters'; filters: CaptureFilter[] }
  | { type: 'protectBud'; budId: string; protected: boolean }
  | { type: 'releaseBud'; budId: string; confirm: true }
  | { type: 'condenseBud'; budId: string; donorId: string; confirm: true }
  | { type: 'teachBud'; budId: string; technique: Technique }
  | { type: 'breed'; primaryId: string; secondaryId: string; enhanced?: boolean }
  | { type: 'hatch'; eggId: string }
  | { type: 'eat'; itemId: string }
  | { type: 'setMealPlan'; itemId: string | null; reserve?: number }
  | { type: 'savePreset' | 'renamePreset'; slot: number; name: string }
  | { type: 'authorPreset'; slot: number; preset: FormationPreset; expected: string }
  // Confirmation is optional only so historical exact-payload receipts remain decodable.
  | { type: 'applyPreset'; slot: number; expected?: string }
  | { type: 'clearPreset'; slot: number; expected?: string }
  | { type: 'saveProductionPlan'; slot: number; name: string; workerId?: string }
  | { type: 'authorProductionPlan'; slot: number; plan: ProductionPlan; expected: string }
  | { type: 'renameProductionPlan'; slot: number; name: string }
  | { type: 'applyProductionPlan'; slot: number; workerId?: string; expected?: string }
  | { type: 'queueProductionPlan'; slot: number; workerId: string; expected: string }
  | { type: 'applyProductionChain'; workerId: string; root: FiniteCraftOrder; choices: Readonly<Record<string, string | null>>; expected: string }
  | { type: 'queueProductionChain'; workerId: string; root: FiniteCraftOrder; choices: Readonly<Record<string, string | null>>; expected: string }
  | { type: 'clearProductionPlan'; slot: number; expected?: string }
  | { type: 'setProductionReserve'; itemId: string; floor: number }
  | { type: 'saveProductionSetup'; slot: number; name: string; workerIds: string[] }
  | { type: 'authorProductionSetup'; slot: number; setup: ProductionSetup; expected: string }
  | { type: 'renameProductionSetup'; slot: number; name: string }
  | { type: 'applyProductionSetup'; slot: number; workerIds: string[]; expected?: string }
  | { type: 'queueProductionSetup'; slot: number; workerIds: string[]; expected: string }
  | { type: 'clearProductionSetup'; slot: number; expected?: string }
  | { type: 'replenishProduction'; recipeId: string; workerId: string; desiredStock: number; expectedCycles: number; expectedWork: string }
  | { type: 'queueReplenishment'; recipeId: string; workerId: string; desiredStock: number; expectedCycles: number; expectedWork: string }
  | { type: 'attemptChallenge'; challengeId: string }
