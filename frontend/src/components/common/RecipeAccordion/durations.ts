export interface Duration {
  /** The matched text, e.g. "1 hour 30 minutes" */
  label: string;
  /** For ranges ("10-15 minutes") this is the lower bound, so you check early. */
  seconds: number;
}

const NUMBER = String.raw`(?:\d+\s+and\s+a\s+half|\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[½¼¾])?|[½¼¾]|half(?:\s+an?)?|an?)`;
const UNIT = String.raw`(hours?|hrs?|minutes?|mins?|seconds?|secs?)`;
const PATTERN = String.raw`(?<![\w./])(${NUMBER})(?:\s*(?:-|–|—|to|or)\s*${NUMBER})?[\s-]*${UNIT}\b(\s+and\s+a\s+half\b)?`;

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };

const toNumber = (text: string): number => {
  const t = text.toLowerCase().trim();
  if (t === 'a' || t === 'an') return 1;
  if (t.startsWith('half')) return 0.5;
  if (t.endsWith('a half')) return parseInt(t, 10) + 0.5;
  const symbol = /[½¼¾]/.exec(t);
  if (symbol) return (parseFloat(t) || 0) + FRACTIONS[symbol[0]];
  if (t.includes('/')) {
    const parts = t.split(/\s+/);
    const [top, bottom] = parts[parts.length - 1].split('/').map(Number);
    return (parts.length > 1 ? Number(parts[0]) : 0) + top / bottom;
  }
  return Number(t);
};

const unitSeconds = (unit: string) => (unit[0] === 'h' ? 3600 : unit[0] === 'm' ? 60 : 1);

export const parseDurations = (text: string): Duration[] => {
  const found: Array<Duration & { start: number; end: number; unit: number }> = [];

  for (const match of text.matchAll(new RegExp(PATTERN, 'gi'))) {
    const [whole, amount, rawUnit, andHalf] = match;
    const unit = unitSeconds(rawUnit.toLowerCase());
    // "a second batch" is not a timer
    if (unit === 1 && /^an?$/i.test(amount)) continue;
    const seconds = Math.round((toNumber(amount) + (andHalf ? 0.5 : 0)) * unit);
    if (!Number.isFinite(seconds) || seconds <= 0) continue;

    const start = match.index;
    const end = start + whole.length;
    const previous = found[found.length - 1];
    // "1 hour and 30 minutes" is one timer
    if (previous && unit < previous.unit && /^\s*(?:,|and)?\s*$/i.test(text.slice(previous.end, start))) {
      previous.seconds += seconds;
      previous.end = end;
      previous.unit = unit;
      previous.label = text.slice(previous.start, end);
    } else {
      found.push({ label: whole, seconds, start, end, unit });
    }
  }

  return found.map(({ label, seconds }) => ({ label, seconds }));
};

export const formatClock = (totalSeconds: number): string => {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
};
