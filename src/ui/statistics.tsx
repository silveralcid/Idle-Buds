import { useState } from 'react'
import { CHALLENGES } from '../data/index.ts'
import type { PlayerView } from '../game/types.ts'
import { clearedChallenges, completionLog, lifetimeTotals, MASTERY_CAP_LEVEL, skillRows, totalLevel } from './statistics-model.ts'
import { number } from './view-model.ts'
import { objectiveMilestones, type Milestone } from './objectives-model.ts'
import { PinButton, type PinControls } from './pins.tsx'
import { MAX_PINS } from './pins-model.ts'

function MilestoneCard({ objective, ...controls }: { objective: Milestone } & PinControls) {
  return <article className="surface stack" aria-label={objective.title}>
    <div className="spread"><h3>{objective.title}</h3><span className={objective.complete ? 'tag live' : 'tag'}>{objective.complete ? 'Complete' : 'In progress'}</span></div>
    <strong>Progress: {objective.done} / {objective.total}</strong>
    <p className="muted">{objective.detail}</p>
    {objective.missing.length > 0 && <div className="stack tight"><strong>Still needed</strong><ul className="clean-list">{objective.missing.map(target => <li key={target.id}><a href={target.href}>{target.label}</a></li>)}</ul></div>}
    {objective.requirements.length > 0 && <p className="shortfall">Preparation needed: {objective.requirements.join('; ')}.</p>}
    <a href={objective.action.href}>{objective.action.label}</a>
    <PinButton id={`objective:${objective.id}`} title={objective.title} {...controls} />
  </article>
}

function MasteryMilestones({ milestones, ...controls }: { milestones: Milestone[] } & PinControls) {
  const [group, setGroup] = useState('progression')
  const [status, setStatus] = useState('all')
  const visible = milestones.filter(objective => objective.masteryGroup === group
    && (status === 'all' || objective.complete === (status === 'complete')))
  return <details className="stack" aria-label="Mastery milestones">
    <summary>Mastery milestones · {milestones.filter(objective => objective.complete).length}/{milestones.length} complete</summary>
    <p className="muted">Choose a skill goal to track. These fixed level targets recognize earned progress and add no rewards or bonuses.</p>
    <div className="row">
      <label>Mastery group<select value={group} onChange={event => setGroup(event.target.value)}>
        <option value="progression">Progression milestones</option><option value="production">Production level 99</option><option value="combat">Combat level 99</option>
      </select></label>
      <label>Mastery status<select value={status} onChange={event => setStatus(event.target.value)}>
        <option value="all">All</option><option value="incomplete">In progress</option><option value="complete">Complete</option>
      </select></label>
    </div>
    {visible.length ? <div className="grid">{visible.map(objective => <MilestoneCard key={objective.id} objective={objective} {...controls} />)}</div>
      : <p>No mastery milestones match these filters.</p>}
  </details>
}

export function StatisticsPanel({ state, ...controls }: { state: PlayerView } & PinControls) {
  const log = completionLog(state)
  const titles = clearedChallenges(state).map((id) => CHALLENGES[id].title)
  const milestones = objectiveMilestones(state)
  return <div className="stack">
    <header className="section-heading"><h1 tabIndex={-1}>Statistics</h1><p>Lifetime totals and a completion log. Everything here is read from your save; nothing is scored or ranked.</p></header>
    <section className="stack" aria-labelledby="completion-heading">
      <h2 id="completion-heading">Completion log · {log.overall}%</h2>
      <p className="muted">Overall is the plain average of the category percentages below, rounded down.</p>
      <table className="compare-table stat-table"><thead><tr><th scope="col">Category</th><th scope="col" className="num">Done</th><th scope="col" className="num">Percent</th></tr></thead><tbody>
        {log.categories.map((entry) => <tr key={entry.id}>
          <th scope="row">{entry.label}<br /><small className="muted">{entry.basis}</small></th>
          <td className="num">{number(entry.done)} / {number(entry.total)}</td><td className="num">{entry.percent}%</td>
        </tr>)}
      </tbody></table>
      <p>Titles earned: {titles.length ? titles.join(', ') : 'none yet'}</p>
    </section>
    <section className="stack" aria-labelledby="milestones-heading">
      <h2 id="milestones-heading">Milestones</h2>
      <p className="muted">Optional collection, challenge and skill goals. Recorded discoveries stay counted after a Bud leaves your collection. Discoveries missing from older saves are unknown; currently owned species still count.</p>
      <p className="muted">Pin up to {MAX_PINS} goals or milestones to your Outpost. {controls.pins.length}/{MAX_PINS} pinned for this account in this browser.{controls.pins.length >= MAX_PINS && <> Unpin one to choose another.</>}</p>
      <div className="grid">{milestones.filter(objective => !objective.masteryGroup).map(objective => <MilestoneCard key={objective.id} objective={objective} {...controls} />)}</div>
      <MasteryMilestones milestones={milestones.filter(objective => objective.masteryGroup)} {...controls} />
      <p className="muted">Milestones recognize known progress. They add no separate rewards or claims; challenge rewards are earned through the challenge itself.</p>
    </section>
    <section className="stack" aria-labelledby="skills-heading">
      <h2 id="skills-heading">Skills · total level {number(totalLevel(state))}</h2>
      <p className="muted">Total level is a plain sum for reference. Content cap is the highest level this release’s content asks of the skill; levels continue to 99.</p>
      <table className="compare-table stat-table"><thead><tr><th scope="col">Skill</th><th scope="col" className="num">Level</th><th scope="col" className="num">Content cap</th><th scope="col" className="num">Progress</th></tr></thead><tbody>
        {skillRows(state).map((row) => <tr key={row.skill}>
          <th scope="row">{row.skill}{row.skill === 'Crafting' && <><br /><small className="muted">Gear roll mastery is at its cap from level {MASTERY_CAP_LEVEL}.</small></>}</th><td className="num">{row.level}</td>
          <td className="num">{row.cap ?? 'None'}</td><td className="num">{row.percent === null ? 'n/a' : `${row.percent}%`}</td>
        </tr>)}
      </tbody></table>
    </section>
    <section className="stack" aria-labelledby="lifetime-heading">
      <h2 id="lifetime-heading">Lifetime totals</h2>
      <dl className="stat-list">
        {lifetimeTotals(state).map((total) => <div key={total.label}><dt>{total.label}</dt><dd>{number(total.value)}</dd></div>)}
      </dl>
    </section>
  </div>
}
