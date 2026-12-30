const MAIN_HOME_URL = 'https://keryas777.github.io/msf/';

export function setupMediaNavigation() {
  const button = document.querySelector('#media-back');
  if (button) button.addEventListener('click', () => {
    if (history.length > 1) history.back();
    else location.assign(MAIN_HOME_URL);
  });
  document.querySelectorAll('.media-home-link').forEach(link => {
    link.href = MAIN_HOME_URL;
  });
}

export function revealAdminLinks(selector) {
  const links = [...document.querySelectorAll(selector)];
  if (!links.length) return;
  links.forEach(link => { link.hidden = true; });
  fetch('/api/admin/portal/config', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' }
  }).then(response => {
    if (response.ok) links.forEach(link => { link.hidden = false; });
  }).catch(() => {});
}
