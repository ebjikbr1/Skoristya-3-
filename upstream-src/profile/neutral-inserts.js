export function neutralInsertsFor(data, sector, way, even) {
  return (data?.records || [])
    .filter(record => record.sector === sector && record.way === way)
    .map(record => ({
      kilometer: record.km, picket: record.picket,
      coordinate: record.km * 1000 + record.picket * 100,
      from: record.from, to: record.to, way, direction: record.direction, _editId:record._editId
    }));
}
