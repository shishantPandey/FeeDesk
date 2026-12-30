import { accrue, batchOf } from '../fees/ledger.js';
import { summary } from '../reports/overview.js';

// One cache is shared by the dashboard, fees and reports. Only the protected
// request queue calls prepare(), so each request sees the same calendar day.
export function createSchoolData({ students, teachers, batches }, { initializeRolls }) {
  let cache = null,
    syncedDay;

  async function batchMap() {
    return new Map((await batches.find().sort({ name: 1 }).toArray()).map((b) => [String(b._id), b]));
  }

  async function synchronize(day) {
    if (!syncedDay) await initializeRolls();
    const map = await batchMap();
    const pending = students.find({ nextDue: { $lte: day } });
    let writes = [];
    for await (const s of pending) {
      accrue(s, batchOf(s, map), day);
      const { ledger, nextDue } = s;
      writes.push({
        updateOne: {
          filter: { _id: s._id, rev: s.rev },
          update: { $set: { ledger, nextDue }, $inc: { rev: 1 } },
        },
      });
      if (writes.length === 100) {
        await students.bulkWrite(writes);
        writes = [];
      }
    }
    if (writes.length) await students.bulkWrite(writes);
    cache = null;
    syncedDay = day;
  }

  async function snapshot(day) {
    if (!cache || Date.now() - cache.time > 60000) {
      const [list, batchList, teacherList] = await Promise.all([
        students
          .find({}, { projection: { requests: 0, admissionHash: 0 } })
          .sort({ name: 1 })
          .toArray(),
        batchMap(),
        teachers
          .find(
            {},
            {
              projection: {
                name: 1,
                username: 1,
                permissions: 1, examSubjects:1, examBatches:1,
                enabled: 1,
                subject: 1,
                email: 1,
                phone: 1,
              },
            },
          )
          .sort({ name: 1 })
          .toArray(),
      ]);
      cache = { ...summary(list, batchList, teacherList, day), time: Date.now(), list };
    }
    return cache;
  }

  async function prepare(day, writing) {
    if (day !== syncedDay) await synchronize(day);
    if (writing) cache = null;
  }

  return { batchMap, snapshot, prepare };
}
