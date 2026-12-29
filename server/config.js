export const port = Number(process.env.PORT || 3000);
export const host = process.env.HOST || '127.0.0.1';
export const production = process.env.NODE_ENV === 'production';
export const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/feedesk1';
export const databaseName = process.env.MONGODB_DB || 'feedesk1';
export const trustProxy = process.env.TRUST_PROXY === '1';
// Hosts can require longer passwords without locking existing users out.
const minimum = Number(process.env.MIN_PASSWORD_LENGTH || 5);
if (!Number.isInteger(minimum) || minimum < 5 || minimum > 128) {
  throw Error('MIN_PASSWORD_LENGTH must be an integer from 5 through 128.');
}
export const passwordPolicy = {
  admin: Math.max(10, minimum),
  teacher: minimum,
  student: Math.max(8, minimum)
};
