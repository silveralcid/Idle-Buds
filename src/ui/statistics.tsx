import { CHALLENGES } from '../data/index.ts'
import type { PlayerView } from '../game/types.ts'
import { clearedChallenges, completionLog, lifetimeTotals, MASTERY_CAP_LEVEL, skillRows, totalLevel } from './statistics-model.ts'
import { number } from './view-model.ts'

export function StatisticsPanel({ state }: { state: PlayerView }) {
  const log = completionLog(state)
  const titles = clearedChallenges(state).map((id) => CHALLENGES[id].title)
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
