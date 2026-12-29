export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status, expose: true });
}

export function clean(value, max = 120) {
  if (typeof value !== 'string') return '';
  check(value.trim().length <= max, 'Please shorten the text in this field.');
  return value.trim();
}

export function contact(body) {
  const name = clean(body.name),
    phone = clean(body.phone, 30);
  check(name, 'Name is required.');
  check(
    !phone || (/^[+() .0-9-]+$/.test(phone) && phone.replace(/\D/g, '').length >= 6),
    'Enter a valid phone number or leave it empty.',
  );
  return { name, phone };
}
export function validateStaffUsername(username) {
  check(
    !username.toLowerCase().startsWith('st-'),
    'Usernames starting with ST- are reserved for students.'
  );
}