export async function examCollections(db) {
  const subjects = db.collection('subjects'),
    chapters = db.collection('chapters'),
    questions = db.collection('questions'),
    versions = db.collection('question_versions'),
    images = db.collection('question_images');
  const papers = db.collection('exam_papers'),
    attempts = db.collection('exam_attempts');
  await Promise.all([
    papers.createIndex({ batchIds: 1, startAt: -1 }),
    papers.createIndex({ updatedAt: -1 }),
    attempts.createIndex({ paperId: 1, studentId: 1 }, { unique: true }),
    attempts.createIndex({ studentId: 1, startedAt: -1 }),
    subjects.createIndex({ classNo: 1, key: 1 }, { unique: true }),
    chapters.createIndex({ subjectId: 1, key: 1 }, { unique: true }),
    questions.createIndex({ status: 1, subjectId: 1, type: 1, batchId: 1 }),
    questions.createIndex({ code: 1 }, { unique: true }),
    questions.createIndex({ subjectId: 1, batchId: 1, status: 1, updatedAt: -1 }),
    questions.createIndex({ updatedAt: -1, _id: -1 }),
    questions.createIndex({ batchId: 1, updatedAt: -1 }),
    questions.createIndex({ authorId: 1, updatedAt: -1 }),
    versions.createIndex({ questionId: 1, createdAt: -1 }),
  ]);
  return { papers, attempts, subjects, chapters, questions, versions, images };
}
