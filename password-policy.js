// Hosts can require longer passwords without locking existing users out.
const minimum = Number(process.env.MIN_PASSWORD_LENGTH || 5);
if (!Number.isInteger(minimum) || minimum < 5 || minimum > 128) {
  throw Error('MIN_PASSWORD_LENGTH must be an integer from 5 through 128.');
}
export const passwordPolicy = { admin: Math.max(10, minimum), teacher: minimum };
