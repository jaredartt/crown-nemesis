/** A friend's challenge, and short news about friends, on top of whatever screen you are on. */
import { useEffect } from 'react';
import { send, useNet } from '../net/client';
import { CHALLENGE_MS } from '../net/social';
import { useApp } from '../store/app';
import { Answer } from './Social';
import { tr, heard } from '../lang';

export function Notices() {
  const screen = useApp((s) => s.screen);
  const social = useNet((s) => s.social);
  const said = useNet((s) => s.said);
  const waiting = `${social?.challenging} ${social?.challenges.map((c) => c.name).join()}`;

  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => useNet.setState({ said: '' }), 4000);
    return () => clearTimeout(timer);
  }, [said]);

  // a challenge nobody answered runs out
  useEffect(() => {
    if (!waiting.trim()) return;
    const timer = setTimeout(() => send({ t: 'social' }), CHALLENGE_MS + 1000);
    return () => clearTimeout(timer);
  }, [waiting]);

  // nothing is put in front of a match
  if (screen === 'battle' || screen === 'loading') return null;
  const challenge = screen === 'social' ? undefined : social?.challenges[0];
  if (!said && !challenge) return null;
  return (
    <div className="notices" role="status">
      {said && <p>{heard(said)}</p>}
      {challenge && (
        <div>
          <p>
            <b>{challenge.name}</b>{' '}{tr('challenges you')}
          </p>
          <Answer name={challenge.name} />
        </div>
      )}
    </div>
  );
}
