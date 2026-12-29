import { createClient } from '../server/db/connection.js';
import { databaseName, passwordPolicy } from '../server/config.js';
import { createStudentAccount } from '../server/auth/student-accounts.js';
async function createExistingAccounts() {
  const client = createClient();

  try {
    await client.connect();

    const db = client.db(databaseName);

    const students = db.collection('students');

    const studentAccounts = db.collection('student_accounts');

    console.log('Connected to database:', databaseName);

    let created = 0;
    let skipped = 0;
    let needsPassword = 0;

    const studentList = students.find(
      { archivedAt: null },
      {
        projection: {
          _id: 1,
          studentCode: 1,
        },
      },
    );

    for await (const student of studentList) {
      const existingAccount = await studentAccounts.findOne(
        { _id: student._id },
        { projection: { _id: 1 } },
      );

      if (existingAccount) {
        skipped++;
        continue;
      }

      if (
        !student.studentCode ||
        student.studentCode.trim().length < passwordPolicy.student ||
        student.studentCode.length > 128
      ) {
        needsPassword++;
        continue;
      }

      await createStudentAccount(studentAccounts, student);

      created++;
    }

    console.log('Accounts created:', created);
    console.log('Existing accounts skipped:', skipped);
    console.log('Require a custom password in Manage login:', needsPassword);
  } finally {
    await client.close();
  }
}

createExistingAccounts().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
