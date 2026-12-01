// Match a photographed kilometer to the strongest gradient change inside it.
// Keep the kilometer midpoint only when the profile has no such boundary.
export function breakPlacesFor(data, sector, way, even, profiles = []) {
  const direction = even ? 'even' : 'odd';
  const sections = profiles.filter(item => Number(item.sector) === sector).sort((a, b) => a.start - b.start);
  return (data?.routes || [])
    .filter(route => route.sector === sector && route.way === way && route.direction === direction)
    .flatMap(route => route.kilometers.map((kilometer,index) => {
      const start = (kilometer - 1) * 1000;
      const candidates = [];
      for (let index = 1; index < sections.length; index++) {
        const next = sections[index], previous = sections[index - 1];
        if (next.start < start || next.start >= start + 1000) continue;
        if (next.start !== previous.start + previous.length) continue;
        const change = Math.abs(Number(next.gradient) - Number(previous.gradient));
        if (change > 0) candidates.push({coordinate: next.start, change});
      }
      candidates.sort((a, b) => b.change - a.change);
      const mapped=Number(route.profileBreakMeters?.[kilometer]);
      const located=Number.isFinite(mapped)&&mapped>=start&&mapped<start+1000;
      return {
        kilometer,
        coordinate: located?mapped:(candidates[0]?.coordinate ?? start + 500),
        located: located||candidates.length > 0,
        from: route.from,
        to: route.to,
        way: route.way,
        direction: route.direction,
        _editId: route._editIds?.[index]
      };
    }));
}
