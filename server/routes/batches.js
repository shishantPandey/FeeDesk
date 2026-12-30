import { lookup, objectId } from '../db/records.js';
import { toPaise } from '../fees/money.js';
import { check, clean } from '../validation/fields.js';

function batchFields(body) {
  const name = clean(body.name, 80),
    batchClass = clean(body.batchClass, 20).replace(/(?:st|nd|rd|th)$/i, '');
  const monthlyFeePaise = toPaise(body.monthlyFee);
  check(name && /^(?:[1-9]|1[0-2])$/.test(batchClass), 'Enter a batch name and class from 1 to 12.');
  check(monthlyFeePaise, 'Enter a positive monthly fee.');
  return { name, nameLower: name.toLowerCase(), batchClass, monthlyFeePaise };
}

export function registerBatches(route, { batches, students, questions, papers }, { snapshot }) {
  route('get', '/batches', async (req, res, day) =>
    res.json({ batches: (await snapshot(day)).data.batches }),
  );

  route('post', '/batches', async (req, res) => {
    const fields = batchFields(req.body);
    const result = await batches.insertOne({
      ...fields,
      feeHistory: [{ monthlyFeePaise: fields.monthlyFeePaise, effectiveAt: '1900-01-01' }],
      createdAt: new Date(),
    });
    res.status(201).json({ id: result.insertedId });
  });

  route('patch', '/batches/:id', async (req, res, day) => {
    const batch = await lookup(batches, req.params.id),
      fields = batchFields(req.body);
    if (batch.batchClass !== fields.batchClass) {
      check(
        !(await papers.findOne({ batchIds: String(batch._id) }, { projection: { _id: 1 } })) &&
          !(await questions.findOne({ batchId: String(batch._id) }, { projection: { _id: 1 } })),
        'This batch is linked to examinations. Keep its class unchanged.',
        409,
      );
    }
    if (batch.monthlyFeePaise !== fields.monthlyFeePaise) {
      fields.feeHistory = batch.feeHistory?.length
        ? batch.feeHistory
        : [{ monthlyFeePaise: batch.monthlyFeePaise, effectiveAt: '1900-01-01' }];
      fields.feeHistory.push({ monthlyFeePaise: fields.monthlyFeePaise, effectiveAt: day });
    }
    await batches.updateOne({ _id: batch._id }, { $set: fields });
    res.json({ ok: true });
  });

  route('delete', '/batches/:id', async (req, res) => {
    const batchId = objectId(req.params.id);
    const used = await students.findOne(
      { $or: [{ batchId }, { 'transfers.fromId': batchId }, { 'ledger.batchId': batchId }] },
      { projection: { _id: 1 } },
    );
    check(!used, 'This batch has current or historical enrolments and must be kept.', 409);
    check(
      !(await papers.findOne({ batchIds: String(batchId) }, { projection: { _id: 1 } })) &&
        !(await questions.findOne({ batchId: String(batchId) }, { projection: { _id: 1 } })),
      'This batch is linked to examinations and must be kept.',
      409,
    );
    const result = await batches.deleteOne({ _id: batchId });
    check(result.deletedCount, 'Batch not found.', 404);
    res.json({ ok: true });
  });
}
