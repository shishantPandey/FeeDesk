import { examCollections } from '../exams/storage.js';
import { databaseName, mongoUri } from '../config.js';
import { MongoClient } from 'mongodb';

export function createClient() {
  return new MongoClient(mongoUri, { serverSelectionTimeoutMS: 6000 });
}

export async function connectDatabase() {
  const client = createClient();
  try {
    await client.connect();
  } catch (err) {
    console.error(
      'Could not connect to MongoDB. Start the MongoDB service or check MONGODB_URI in .env.',
    );
    process.exit(1);
  }

  const db = client.db(databaseName);
  const admin = db.collection('admins'),
    sessions = db.collection('sessions'),
    students = db.collection('students'),
    studentAccounts = db.collection('student_accounts'),
    teachers = db.collection('teachers'),
    batches = db.collection('batches');
  await Promise.all([
    teachers.createIndex(
      { username: 1 },
      { unique: true, partialFilterExpression: { username: { $type: 'string' } } },
    ),
    sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    students.createIndex({ studentCode: 1 }, { unique: true }),
    students.createIndex({ batchId: 1 }),
    students.createIndex({ nextDue: 1 }),
    students.createIndex(
      { batchId: 1, rollNumber: 1 },
      { unique: true, partialFilterExpression: { rollNumber: { $type: 'number' } } },
    ),
    students.createIndex({ admissionId: 1 }, { unique: true, sparse: true }),
    batches.createIndex({ nameLower: 1 }, { unique: true }),
  ]);
  return {
    ...await examCollections(db),
    admin,
    sessions,
    students,
    studentAccounts,
    teachers,
    batches,
  };
}
