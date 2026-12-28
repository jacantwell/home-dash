import { formatScore, SCORE_MAX } from "@/lib/pubs";

const BASE = 24;
const FULL = 19;

// A pint that's as full as the pub is good.
export function PintScore({ score }: { score: number | null }) {
  const level = score === null ? 0 : Math.round((score / SCORE_MAX) * FULL);
  const top = BASE - level;
  return (
    <div className="pubs-pint">
      <svg viewBox="0 0 22 26" shapeRendering="crispEdges" aria-hidden>
        <rect x="2" y="2" width="14" height="22" fill="#d5ecf5" opacity="0.35" />
        {score !== null && (
          <g className="pubs-pint-fill">
            <rect x="2" y={top} width="14" height={level} fill="#e09a1a" />
            <rect x="3" y={top} width="1" height={level} fill="#f7d46b" />
            <rect x="13" y={top + 3} width="1" height="1" fill="#f7d46b" />
            <rect x="2" y={top - 2} width="14" height="3" fill="#fff" />
            <rect x="4" y={top - 3} width="4" height="1" fill="#fff" />
            <rect x="10" y={top - 3} width="3" height="1" fill="#fff" />
          </g>
        )}
        <path fill="#1f1f1f" d="M1 1h1v24h-1zM16 1h1v24h-1zM2 24h14v1h-14z" />
        <path fill="#1f1f1f" d="M17 6h4v1h-4zM21 7h1v10h-1zM17 17h4v1h-4zM17 9h2v6h-2z" />
        <path fill="#d5ecf5" d="M17 7h4v2h-4zM19 9h2v6h-2zM17 15h4v2h-4z" />
      </svg>
      <span className="pubs-pint-score" data-testid="pub-score">
        {formatScore(score)}
      </span>
    </div>
  );
}
