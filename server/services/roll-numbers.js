export function createRollNumbers(students) {
  // The route queue serializes admissions and transfers. Rebuild the high-water
  // marks once on startup, including archived students and past enrolments.
  const lastRoll = new Map();

  function rememberRoll(batchId, number) {
    const key = String(batchId);
    if (Number.isInteger(number)) lastRoll.set(key, Math.max(number, lastRoll.get(key) || 0));
  }

  const nextRoll = (batchId) => (lastRoll.get(String(batchId)) || 0) + 1;

  async function initializeRolls() {
    const unnumbered = [];
    const cursor = students
      .find({}, { projection: { batchId: 1, rollNumber: 1, transfers: 1 } })
      .sort({ joiningDate: 1, createdAt: 1, _id: 1 });
    for await (const s of cursor) {
      rememberRoll(s.batchId, s.rollNumber);
      for (const t of s.transfers || []) rememberRoll(t.fromId, t.fromRollNumber);
      if (!s.rollNumber) unnumbered.push(s);
    }
    const writes = [];
    for (const s of unnumbered) {
      const assigned = new Map();
      function numberFor(batchId) {
        const key = String(batchId);
        if (!assigned.has(key)) {
          const number = nextRoll(batchId);
          assigned.set(key, number);
          rememberRoll(batchId, number);
        }
        return assigned.get(key);
      }
      const fields = { rollNumber: numberFor(s.batchId) };
      // Old transfers predate roll numbers. Give the same student one stable
      // identity in every batch, including when they transfer back.
      for (const [i, t] of (s.transfers || []).entries())
        fields['transfers.' + i + '.fromRollNumber'] = numberFor(t.fromId);
      writes.push({ updateOne: { filter: { _id: s._id, rollNumber: null }, update: { $set: fields } } });
    }
    if (writes.length) await students.bulkWrite(writes);
  }

  return { rememberRoll, nextRoll, initializeRolls };
}
