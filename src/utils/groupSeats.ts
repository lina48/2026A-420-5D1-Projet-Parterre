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

  const rows = [...new Set(seats.map((seat) => seat.rangee))].sort();
  const positionedSeats = seats.filter((seat) => seat.position_x != null && seat.position_y != null);
  const xs = positionedSeats.map((seat) => Number(seat.position_x));
  const ys = positionedSeats.map((seat) => Number(seat.position_y));
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 100;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxY = ys.length ? Math.max(...ys) : 100;
  const xRange = Math.max(1, maxX - minX);
  const yRange = Math.max(1, maxY - minY);
  const candidates: Array<{ seats: Seat[]; score: number }> = [];

  for (const row of rows) {
    const rowSeats = availableSeats
      .filter((seat) => seat.rangee === row)
      .sort((a, b) => a.numero - b.numero);

    for (let start = 0; start <= rowSeats.length - groupSize; start += 1) {
      const group = rowSeats.slice(start, start + groupSize);
      if (group.some((seat, index) => {
        if (index === 0) return false;
        const previous = group[index - 1];
        if (seat.numero !== previous.numero + 1) return true;
        if (seat.position_x != null && seat.position_y != null && previous.position_x != null && previous.position_y != null) {
          const distance = Math.hypot(
            Number(seat.position_x) - Number(previous.position_x),
            Number(seat.position_y) - Number(previous.position_y)
          );
          if (!Number.isFinite(distance) || distance > 8 || Math.abs(Number(seat.position_y) - Number(previous.position_y)) > 2) return true;
        }
        return false;
      })) continue;

      const centerX = positionedSeats.length
        ? group.reduce((sum, seat) => sum + (
          seat.position_x != null ? (Number(seat.position_x) - minX) / xRange : 0.5
        ), 0) / groupSize
        : 0.5;
      const centerY = positionedSeats.length
        ? group.reduce((sum, seat) => sum + (
          seat.position_y != null ? (Number(seat.position_y) - minY) / yRange : 0.5
        ), 0) / groupSize
        : 0.5;
      const score = Math.hypot(centerX - 0.5, centerY - 0.5);
      candidates.push({ seats: group, score });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates[0]?.seats ?? [];
}