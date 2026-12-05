import type { Seat } from '../types';

/**
 * Choose the most centered consecutive group of available seats.
 * Seat numbers encode aisle gaps, so a sequence is only consecutive when
 * the numbers differ by one on the same row.
 */
export function chooseGroupSeats(seats: Seat[], groupSize: number): Seat[] {
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > 8) return [];

  const availableSeats = seats.filter((seat) =>
    seat.etat === 'libre' ||
    (seat.etat === 'retenue' && seat.retenue_active === false)
  );
  if (availableSeats.length < groupSize) return [];

  const rows = [...new Set(availableSeats.map((seat) => seat.rangee))].sort();
  const rowPositions = new Map(rows.map((row, index) => [row, rows.length > 1 ? index / (rows.length - 1) : 0.5]));
  const columns = seats.map((seat) => seat.numero);
  const minColumn = Math.min(...columns);
  const maxColumn = Math.max(...columns);
  const columnRange = Math.max(1, maxColumn - minColumn);
  const candidates: Array<{ seats: Seat[]; score: number }> = [];

  for (const row of rows) {
    const rowSeats = availableSeats
      .filter((seat) => seat.rangee === row)
      .sort((a, b) => a.numero - b.numero);

    for (let start = 0; start <= rowSeats.length - groupSize; start += 1) {
      const group = rowSeats.slice(start, start + groupSize);
      if (group.some((seat, index) => index > 0 && seat.numero !== group[index - 1].numero + 1)) continue;

      const centerColumn = group.reduce((sum, seat) => sum + (seat.numero - minColumn) / columnRange, 0) / groupSize;
      const centerRow = rowPositions.get(row) ?? 0.5;
      const score = Math.hypot(centerColumn - 0.5, centerRow - 0.5);
      candidates.push({ seats: group, score });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates[0]?.seats ?? [];
}