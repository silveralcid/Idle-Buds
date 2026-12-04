import { FOOD_DURATION, SPECIES, UPGRADES, ZONES } from '../data/catalog.ts'
import { getBud, moveQueued, pauseActivity, queueActivity, removeQueued, resumeActivity, startActivity, stopActivity, travel } from './activities.ts'
import { attemptChallenge } from './challenges.ts'
import { activityAssigned, hatchEgg, isBudCommitted, startBreeding } from './breeding.ts'
import { requireRule, TENDER_ID } from './limits.ts'
import { canReceiveGear, spendCoins, takeItems, upgradeRequirement } from './progression.ts'
import { applyPreset, authorPreset, clearPreset, renamePreset, savePreset } from './presets.ts'
import { applyProductionPlan, authorProductionPlan, clearProductionPlan, queueProductionPlan, renameProductionPlan, saveProductionPlan } from './production-plans.ts'
import { applyProductionSetup, authorProductionSetup, clearProductionSetup, queueProductionSetup, renameProductionSetup, saveProductionSetup } from './production-setups.ts'
import { queueReplenishment, replenishProduction } from './production-replenishment.ts'
import { setProductionReserve } from './production-reserves.ts'
import { applyProductionChain, queueProductionChain } from './production-chains.ts'
import { editQueuedProductionCount } from './queued-production.ts'
import { limitContinuousProduction } from './continuous-production.ts'
import { extendFiniteProduction } from './finite-production.ts'
import { assertQueueActionUnchanged } from './queue-actions.ts'
import { BATTLE_IDLE_MESSAGE, equipRequirements, requireMet, techniqueRequirements, UNEQUIP_STORAGE_MESSAGE, unlockEligibleZones, upgradeRequirements } from './requirements.ts'
import type { GameCommand, GameState, ZoneId } from './types.ts'

export function unlockZone(state: GameState, zoneId: ZoneId, at: number): void {
  unlockEligibleZones(state, at)
  requireRule(state.unlockedZones.includes(zoneId), 'Meet this portal’s combat or production requirement first.')
}

function ensureBattleIdle(state: GameState): void {
  const activity = state.activities[TENDER_ID]
  requireRule(activity?.order.kind !== 'battle' || !activityAssigned(activity), BATTLE_IDLE_MESSAGE)
}

export function executeCommand(state: GameState, command: GameCommand, now: number): string {
  switch (command.type) {
    case 'startActivity': return startActivity(state, command.workerId ?? TENDER_ID, command.order, now)
    case 'queueActivity': return queueActivity(state, command.workerId ?? TENDER_ID, command.order)
    case 'removeQueued': {
      const workerId = command.workerId ?? TENDER_ID
      assertQueueActionUnchanged(state, workerId, command, command.expected)
      return removeQueued(state, workerId, command.index)
    }
    case 'moveQueued': {
      const workerId = command.workerId ?? TENDER_ID
      assertQueueActionUnchanged(state, workerId, command, command.expected)
      return moveQueued(state, workerId, command.index, command.to)
    }
    case 'editQueuedProductionCount': return editQueuedProductionCount(state, command.workerId, command.index, command.count, command.expected)
    case 'limitContinuousProduction': return limitContinuousProduction(state, command.workerId, command.count, command.expected)
    case 'extendFiniteProduction': return extendFiniteProduction(state, command.workerId, command.additionalCount, command.expected)
    case 'pauseActivity': return pauseActivity(state, command.workerId ?? TENDER_ID, now)
    case 'resumeActivity': return resumeActivity(state, command.workerId ?? TENDER_ID, now)
    case 'stopActivity': return stopActivity(state, command.workerId ?? TENDER_ID)
    case 'travel':
      travel(state, command.zoneId)
      return `Traveled to ${ZONES[command.zoneId].name}.`
    case 'unlockZone':
      unlockZone(state, command.zoneId, now)
      return `${ZONES[command.zoneId].name} unlocked.`
    case 'buyUpgrade': {
      requireRule(command.upgrade !== 'remote', 'Remote access is automatic. No relay is needed.')
      const upgrade = UPGRADES[command.upgrade]
      requireMet(upgradeRequirements(state, command.upgrade))
      const need = upgradeRequirement(upgrade, state.upgrades[command.upgrade])
      spendCoins(state, need.coins)
      takeItems(state, need.items)
      state.upgrades[command.upgrade] += 1
      return `${upgrade.name} upgraded.`
    }
    case 'setFormation': {
      ensureBattleIdle(state)
      requireRule(new Set(command.budIds).size === command.budIds.length, 'Formation Buds must be unique.')
      for (const id of command.budIds) {
        const bud = getBud(state, id)
        requireRule(state.formation.includes(bud.id) || !isBudCommitted(state, bud.id), 'A selected Bud is committed to work or breeding.')
      }
      state.formation = command.budIds
      return 'Formation saved.'
    }
    case 'equip': {
      ensureBattleIdle(state)
      if (command.gearId === null) {
        requireRule(!state.loadout[command.slot] || canReceiveGear(state), UNEQUIP_STORAGE_MESSAGE)
        delete state.loadout[command.slot]
        return 'Gear unequipped.'
      }
      const gear = state.equipment.find((entry) => entry.id === command.gearId && entry.slot === command.slot)
      requireRule(gear, 'This gear is unavailable for the selected slot.')
      requireMet(equipRequirements(state, gear))
      state.loadout[command.slot] = gear.id
      return 'Gear equipped.'
    }
    case 'setCaptureFilters':
      state.captureFilters = command.filters
      return 'Capture filters saved in priority order.'
    case 'protectBud':
      getBud(state, command.budId).protected = command.protected
      return command.protected ? 'Bud protected.' : 'Bud protection removed.'
    case 'releaseBud': {
      const bud = getBud(state, command.budId)
      requireRule(!bud.protected && !isBudCommitted(state, bud.id), 'Unprotect this Bud and remove it from activities before release.')
      state.buds = state.buds.filter((entry) => entry.id !== bud.id)
      delete state.activities[bud.id]
      return 'Bud released.'
    }
    case 'condenseBud': {
      const bud = getBud(state, command.budId)
      const donor = getBud(state, command.donorId)
      requireRule(bud.id !== donor.id && bud.speciesId === donor.speciesId, 'Choose a different donor of the same species.')
      requireRule(!donor.protected && !isBudCommitted(state, donor.id) && !isBudCommitted(state, bud.id), 'Both Buds must be unassigned and the donor unprotected.')
      requireRule(bud.bond < 3, 'This Bud has reached its bond limit.')
      state.buds = state.buds.filter((entry) => entry.id !== donor.id)
      delete state.activities[donor.id]
      bud.bond += 1
      return 'Donor consumed. The recipient’s work efficiency improved.'
    }
    case 'teachBud': {
      ensureBattleIdle(state)
      const bud = getBud(state, command.budId)
      requireMet(techniqueRequirements(state, bud))
      requireRule(SPECIES[bud.speciesId].techniques.includes(command.technique), 'This species cannot learn that technique.')
      requireRule(!isBudCommitted(state, bud.id) || state.formation.includes(bud.id), 'This Bud is currently working or breeding.')
      bud.technique = command.technique
      return `${command.technique} learned and equipped.`
    }
    case 'breed':
      startBreeding(state, command.primaryId, command.secondaryId, command.enhanced === true, now)
      return 'Breeding started.'
    case 'hatch':
      hatchEgg(state, command.eggId, now)
      return 'Egg hatched.'
    case 'setMealPlan':
      if (command.itemId === null) delete state.mealPlan
      else state.mealPlan = { itemId: command.itemId, reserve: command.reserve ?? 0 }
      return command.itemId === null ? 'Meal plan off.' : 'Meal plan set.'
    case 'savePreset': return savePreset(state, command.slot, command.name)
    case 'authorPreset': return authorPreset(state, command.slot, command.preset, command.expected)
    case 'renamePreset': return renamePreset(state, command.slot, command.name)
    case 'applyPreset': return applyPreset(state, command.slot, command.expected)
    case 'clearPreset': return clearPreset(state, command.slot, command.expected)
    case 'saveProductionPlan': return saveProductionPlan(state, command.slot, command.name, command.workerId ?? TENDER_ID)
    case 'authorProductionPlan': return authorProductionPlan(state, command.slot, command.plan, command.expected)
    case 'renameProductionPlan': return renameProductionPlan(state, command.slot, command.name)
    case 'clearProductionPlan': return clearProductionPlan(state, command.slot, command.expected)
    case 'setProductionReserve': return setProductionReserve(state, command.itemId, command.floor)
    case 'applyProductionPlan': return applyProductionPlan(state, command.slot, command.workerId ?? TENDER_ID, now, command.expected)
    case 'queueProductionPlan': return queueProductionPlan(state, command.slot, command.workerId, command.expected)
    case 'applyProductionChain': return applyProductionChain(state, command.root, command.workerId, command.choices, command.expected, now)
    case 'queueProductionChain': return queueProductionChain(state, command.root, command.workerId, command.choices, command.expected)
    case 'saveProductionSetup': return saveProductionSetup(state, command.slot, command.name, command.workerIds)
    case 'authorProductionSetup': return authorProductionSetup(state, command.slot, command.setup, command.expected)
    case 'renameProductionSetup': return renameProductionSetup(state, command.slot, command.name)
    case 'clearProductionSetup': return clearProductionSetup(state, command.slot, command.expected)
    case 'applyProductionSetup': return applyProductionSetup(state, command.slot, command.workerIds, now, command.expected)
    case 'queueProductionSetup': return queueProductionSetup(state, command.slot, command.workerIds, command.expected)
    case 'replenishProduction': return replenishProduction(state, command, now)
    case 'queueReplenishment': return queueReplenishment(state, command)
    case 'attemptChallenge': return attemptChallenge(state, command.challengeId)
    case 'eat':
      requireRule(state.foodUntil <= now, 'A food bonus is already active.')
      takeItems(state, { [command.itemId]: 1 })
      state.foodUntil = now + FOOD_DURATION[command.itemId]
      return 'Gathering food bonus activated.'
  }
}
