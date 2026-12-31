import { PprcDirectory } from '../features/ratings/PprcDirectory.jsx';

export default function Pprc() {
  return (
    <section className="page players-screen">
      <header className="page-head">
        <p className="eyebrow">PPRC · one rating across every club</p>
        <h1>
          PPRC <em>players.</em>
        </h1>
        <p>
          One list of players for KOC, Triace and every PPRC tournament. Open a player to see every match they have
          played.
        </p>
      </header>
      <PprcDirectory />
    </section>
  );
}
export { usePprcProfile } from '../features/ratings/usePprcProfile.js';
export { PprcHistory } from '../features/ratings/PprcHistory.jsx';
export { PprcPlayer } from '../features/ratings/PprcPlayer.jsx';
export { PprcDirectory } from '../features/ratings/PprcDirectory.jsx';
