import { credentials } from './passwords.js';
import { passwordPolicy } from '../config.js';

export async function prepareStudentAccount(studentCode, password) {
  const initialPassword = password || studentCode;

  const login = await credentials(initialPassword, passwordPolicy.student);

  return {
    ...login,
    enabled: true,
    mustChangePassword: false,
    createdAt: new Date(),
  };
}

export async function saveStudentAccount(studentAccounts, studentId, account) {
  await studentAccounts.updateOne(
    { _id: studentId },
    {
      $setOnInsert: account,
    },
    {
      upsert: true,
    },
  );
}

export async function createStudentAccount(studentAccounts, student, password) {
  const account = await prepareStudentAccount(student.studentCode, password);

  await saveStudentAccount(studentAccounts, student._id, account);
}
