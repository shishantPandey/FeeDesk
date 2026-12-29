import { modal } from './js/core/dom.js';
import { checkDay, start } from './js/core/session.js';
import { onClick } from './js/events/clicks.js';
import { onChange, onInput } from './js/events/filters.js';
import { onSubmit } from './js/events/forms.js';
import { onLogoChange } from './js/pages/settings.js';
import { cancelDialog } from './js/ui/dialogs.js';

// Delegate events once. Page and dialog markup is replaced as the user navigates.
document.addEventListener('click', onClick);
document.addEventListener('input', onInput);
document.addEventListener('change', onLogoChange);
document.addEventListener('change', onChange);
document.addEventListener('submit', onSubmit);
modal.addEventListener('cancel', cancelDialog);

setInterval(checkDay, 60000);
document.addEventListener('visibilitychange', checkDay);
start();
