import { challengeScouting } from './challenge-scout-model.ts'

/** Shared by Combat and the Encyclopedia; inspecting or following links never attempts a challenge. */
export function ChallengeScout({ challengeId }: { challengeId: string }) {
  const scouting = challengeScouting(challengeId)
  if (!scouting) return <p className="muted">Challenge opponent information is unavailable.</p>
  return <details>
    <summary>Inspect challenge opponents</summary>
    <section className="stack" aria-label={`${scouting.name} opponent scouting`}>
      <p className="muted">Attack and Health are fixed values before combat effects. Challenge foes have no assigned level. These numbers do not predict a win.</p>
      <p className="muted">Opponents enter in the order shown, with their commander last. Each wave has fresh foes; your surviving units carry their remaining health.</p>
      {scouting.waves.map(wave => <section className="stack tight" aria-label={`Wave ${wave.number} opponents`} key={wave.number}>
        <h4>Wave {wave.number}</h4>
        <ol className="list">{wave.opponents.map(opponent => <li key={opponent.key}>
          <article className="stack tight" aria-label={`Position ${opponent.position}: ${opponent.name}`}>
            <div><strong>{opponent.role === 'commander' ? 'Commander' : `Frontline ${opponent.position}`}</strong> · <a href={`#encyclopedia/species/${opponent.speciesId}`}>{opponent.name}</a></div>
            <small>Attack {opponent.attack} · Health {opponent.health} · <a href={`#encyclopedia/affinity/${opponent.affinity}`}>{opponent.affinity}</a> · Technique: {opponent.technique}</small>
            <small><a href={`#encyclopedia/ability/${opponent.signature.id}`}>{opponent.signature.name}</a> · {opponent.signature.description}</small>
          </article>
        </li>)}</ol>
      </section>)}
      <a href="#formation">Review formation</a>
    </section>
  </details>
}
