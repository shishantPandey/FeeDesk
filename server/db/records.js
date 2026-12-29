import { check } from '../validation/fields.js';
import { ObjectId } from 'mongodb';

const validId = (x) => typeof x === 'string' && /^[a-fA-F0-9]{24}$/.test(x);
const id = (x) => new ObjectId(x);

export function objectId(key) {
  check(validId(key), 'Invalid record ID.');
  return id(key);
}

export async function lookup(collection, key) {
  const result = await collection.findOne({ _id: objectId(key) });
  check(result, 'This record no longer exists. Refresh the page.', 404);
  return result;
}
