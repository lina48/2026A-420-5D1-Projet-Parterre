import type { Seat } from '../types';

type SeatPosition = {
  rangee: string;
  numero: number;
  position_x?: number | string | null;
  position_y?: number | string | null;
};

export function areSeatsAdjacent(group: SeatPosition[], layout: SeatPosition[] = group): boolean {
  const orderedGroup = [...group].sort((a, b) =>
    a.rangee.localeCompare(b.rangee) || a.numero - b.numero
  );
  if (orderedGroup.some((seat, index) =>
    index > 0 &&
    (seat.rangee !== orderedGroup[index - 1].rangee || seat.numero !== orderedGroup[index - 1].numero + 1)
  )) return false;

  for (const row of new Set(orderedGroup.map((seat) => seat.rangee))) {
    const rowSeats = layout
      .filter((seat) => seat.rangee === row && seat.position_x != null && seat.position_y != null)
      .sort((a, b) => a.numero - b.numero);
    const spacings = rowSeats.slice(1).flatMap((seat, index) => {
      const previous = rowSeats[index];
      if (seat.numero !== previous.numero + 1) return [];
      const distance = Math.hypot(
        Number(seat.position_x) - Number(previous.position_x),
        Number(seat.position_y) - Number(previous.position_y)
      );
      return Number.isFinite(distance) && distance > 0 ? [distance] : [];
    }).sort((a, b) => a - b);
    const typicalSpacing = spacings.length ? spacings[Math.floor((spacings.length - 1) / 2)] : null;

    if (typicalSpacing === null) continue;
    const selectedRow = orderedGroup.filter((seat) => seat.rangee === row);
    for (let index = 1; index < selectedRow.length; index += 1) {
      const previous = selectedRow[index - 1];
      const seat = selectedRow[index];
      if (previous.position_x == null || previous.position_y == null || seat.position_x == null || seat.position_y == null) continue;
      const distance = Math.hypot(
        Number(seat.position_x) - Number(previous.position_x),
        Number(seat.position_y) - Number(previous.position_y)
      );
      if (!Number.isFinite(distance) || distance > typicalSpacing * 1.8) return false;
    }
  }

  return true;
}

/**
 * Choose the most centered consecutive group of available seats.
 * Grid layouts encode aisles in seat numbers; free layouts also compare
 * neighboring seat spacing to detect aisle-sized gaps.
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
      if (!areSeatsAdjacent(group, seats)) continue;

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