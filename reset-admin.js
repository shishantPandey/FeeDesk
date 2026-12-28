// Run from the local terminal with FeeDesk stopped. No reset endpoint is exposed.
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { passwordPolicy } from './password-policy.js';
import { MongoClient } from 'mongodb';

async function reset() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('Use an interactive terminal.');
  const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/feedesk1', {
    serverSelectionTimeoutMS: 6000,
  });
  const db = client.db(process.env.MONGODB_DB || 'feedesk1');
  let hidden = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!hidden) process.stdout.write(chunk);
      callback();
    },
  });
  const terminal = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  async function password(label) {
    process.stdout.write(label);
    hidden = true;
    try {
      return await terminal.question('');
    } finally {
      hidden = false;
      process.stdout.write('\n');
    }
  }
  try {
    const account = await db
      .collection('admins')
      .findOne({ _id: 'admin' }, { projection: { username: 1 } });
    if (!account) throw Error('No administrator exists. Use first-time setup.');
    console.log('Stop the FeeDesk server before continuing. A reset ends all sessions.');
    const answer = await terminal.question(
      'Type RESET to change the password for ' + account.username + ' in ' + db.databaseName + ': ',
    );
    if (answer !== 'RESET') return;
    const value = await password('New password (' + passwordPolicy.admin + '–128 characters): ');
    if (
      value.trim().length < passwordPolicy.admin ||
      value.length > 128 ||
      value !== (await password('Confirm new password: '))
    )
      throw Error('Passwords must match and have ' + passwordPolicy.admin + '–128 characters.');
    const salt = randomBytes(16).toString('hex');
    const passwordHash = (await promisify(scrypt)(value, salt, 64)).toString('hex');
    await db.collection('sessions').deleteMany({});
    await db
      .collection('admins')
      .updateOne(
        { _id: 'admin' },
        { $set: { salt, passwordHash, version: randomBytes(16).toString('hex') } },
      );
    console.log('Password updated. Restart FeeDesk and sign in.');
  } finally {
    terminal.close();
    await client.close();
  }
}
reset().catch((error) => {
  console.error(
    error.name === 'Error'
      ? error.message
      : 'Could not reset the account. Check the database connection.',
  );
  process.exitCode = 1;
});
