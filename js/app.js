const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const get = (key, fallback) => { try { return JSON.parse(localStorage.getItem('zp_'+key)) ?? fallback; } catch { return fallback; } };
const put = (key, value) => localStorage.setItem('zp_'+key, JSON.stringify(value));
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* === CONTRASEÑAS: nunca se guardan en texto plano (PBKDF2-SHA256 + sal aleatoria) === */
const PBKDF2_ITERATIONS = 150000;
const toB64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
async function hashPassword(password, saltB64) {
  if (!window.crypto?.subtle) throw new Error('Tu navegador no permite cifrar contraseñas en esta conexión. Abrí ZenPause desde la dirección https.');
  const salt = saltB64 ? fromB64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS }, key, 256);
  return { salt: toB64(salt), hash: toB64(bits) };
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
/* La sesión guarda solo datos de perfil, nunca la contraseña ni su hash. */
const publicUser = user => { if (!user) return null; const { password, passHash, salt, ...safe } = user; return safe; };

let currentUser = publicUser(get('session', null));
if (currentUser) put('session', currentUser); // limpia sesiones viejas que tuvieran la contraseña
let authRole = 'user', authMode = 'login';
let timerMinutes = Number(get('custom_minutes', 25)) || 25;
let remaining = timerMinutes * 60;
let timerInterval = null;

const WEEK_DAYS = [
  { id: 'mon', label: 'Lun', full: 'Lunes' },
  { id: 'tue', label: 'Mar', full: 'Martes' },
  { id: 'wed', label: 'Mié', full: 'Miércoles' },
  { id: 'thu', label: 'Jue', full: 'Jueves' },
  { id: 'fri', label: 'Vie', full: 'Viernes' },
  { id: 'sat', label: 'Sáb', full: 'Sábado' },
  { id: 'sun', label: 'Dom', full: 'Domingo' }
];

const DEFAULT_PROFESSIONALS = [
  {
    id: 'pro-sofia',
    name: 'Lic. Sofía Méndez',
    specialty: 'Psicología · Bienestar digital',
    days: ['mon', 'wed', 'fri'],
    slots: ['09:00', '10:30', '12:00', '13:30']
  },
  {
    id: 'pro-martin',
    name: 'Dr. Martín Quiroga',
    specialty: 'Hábitos y organización',
    days: ['tue', 'thu'],
    slots: ['14:00', '15:30', '17:00', '18:30']
  },
  {
    id: 'pro-carla',
    name: 'Lic. Carla Benítez',
    specialty: 'Acompañamiento educativo',
    days: ['mon', 'thu', 'sat'],
    slots: ['10:00', '11:30', '15:00']
  }
];

/* === NOTIFICACIONES Y CONFIRMACIONES POR DOM (SIN ALERT/PROMPT/CONFIRM) === */
function toast(message, type = 'success') {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.dataset.type = type;
  el.classList.add('show');
  clearTimeout(toast.timeout);
  toast.timeout = setTimeout(() => el.classList.remove('show'), 2800);
}

function domConfirm({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar' }) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'dom-dialog';

    const h3 = document.createElement('h3');
    h3.textContent = title;

    const p = document.createElement('p');
    p.textContent = message;

    const actions = document.createElement('div');
    actions.className = 'dom-dialog-actions';

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'btn ghost btn-small';
    btnCancel.textContent = cancelLabel;

    const btnConfirm = document.createElement('button');
    btnConfirm.type = 'button';
    btnConfirm.className = 'btn primary btn-small';
    btnConfirm.textContent = confirmLabel;

    const finish = result => {
      dialog.close();
      dialog.remove();
      resolve(result);
    };

    btnCancel.addEventListener('click', () => finish(false));
    btnConfirm.addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    dialog.addEventListener('click', e => { if (e.target === dialog) finish(false); });

    actions.append(btnCancel, btnConfirm);
    dialog.append(h3, p, actions);
    document.body.appendChild(dialog);
    dialog.showModal();
    btnConfirm.focus();
  });
}

/* === CABECERA Y NAVEGACIÓN ADAPTABLE === */
function closeMobileMenu() {
  const nav = $('#nav');
  const menuBtn = $('#menu');
  if (!nav || !menuBtn) return;
  nav.classList.remove('open');
  menuBtn.setAttribute('aria-expanded', 'false');
}

function updateHeader() {
  const isProfessional = currentUser?.role === 'pro';
  // La búsqueda/reserva de profesionales es una experiencia exclusiva del usuario común.
  $$('[data-common-only]').forEach(el => el.classList.toggle('hidden', isProfessional));
  $$('[data-pro-only]').forEach(el => el.classList.toggle('hidden', !isProfessional));
  document.body.classList.toggle('is-professional', isProfessional);
  document.body.classList.toggle('is-common-user', !!currentUser && !isProfessional);
  $$('.auth-actions').forEach(el => el.classList.toggle('hidden', !!currentUser));
  $$('.user-actions').forEach(el => el.classList.toggle('hidden', !currentUser));
  $$('[data-user-name]').forEach(el => el.textContent = currentUser?.name?.split(' ')[0] || 'Mi perfil');
  $$('[data-avatar]').forEach(el => el.textContent = (currentUser?.name || 'U').trim().charAt(0).toUpperCase());

  const nav = $('#nav');
  if (nav) {
    $$('a', nav).forEach(a => {
      const isCurrent = a.getAttribute('href') === `${document.body.dataset.page}.html`;
      a.classList.toggle('active', isCurrent);
      if (isCurrent) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  const guest = $('#profileGuest'), profile = $('#profileCard');
  if (guest && profile) {
    guest.classList.toggle('hidden', !!currentUser);
    profile.classList.toggle('hidden', !currentUser);
    if (currentUser) {
      const isPro = currentUser.role === 'pro';
      $('#profileName').textContent = currentUser.name;
      $('#profileEmail').textContent = currentUser.email;
      $('#profileRole').textContent = isPro ? 'PROFESIONAL' : 'USUARIO';
      $('#profileType').textContent = isPro ? 'PERFIL PROFESIONAL' : 'PERFIL PERSONAL';
      $('#accountKind').textContent = isPro ? 'Profesional' : 'Usuario común';
      $('#profileGreeting').textContent = `¡Hola, ${currentUser.name.split(' ')[0]}!`;
      $('#profileSince').textContent = currentUser.createdAt ? new Date(currentUser.createdAt).toLocaleDateString('es-AR') : 'Cuenta local';
      $('#profileAvatar').textContent = currentUser.photo ? '' : currentUser.name.trim().charAt(0).toUpperCase();
      $('#profileAvatar').style.backgroundImage = currentUser.photo ? `url("${currentUser.photo}")` : '';
      $('#profileAvatar').style.backgroundSize = 'cover';
      $('#commonFields').classList.toggle('hidden', isPro);
      $('#professionalFields').classList.toggle('hidden', !isPro);
      $('#editName').value = currentUser.name || '';
      $('#editEmail').value = currentUser.email || '';
      $('#occupation').value = currentUser.occupation || '';
      $('#goal').value = currentUser.goal || '';
      $('#about').value = currentUser.about || '';
      $('#habits').value = currentUser.habits || '';
      $('#proSpecialty').value = currentUser.specialty || '';
      $('#license').value = currentUser.license || '';
      $('#institution').value = currentUser.institution || '';
      $('#modality').value = currentUser.modality || '';
      $('#proBio').value = currentUser.proBio || '';
      $('#proContact').value = currentUser.proContact || '';
      if ($('#proHours')) $('#proHours').value = (currentUser.slots || ['09:00', '11:00', '15:00']).join(', ');
      const savedDays = currentUser.days || ['mon', 'wed', 'fri'];
      $$('#proAvailDays input[type="checkbox"]').forEach(cb => {
        cb.checked = savedDays.includes(cb.value);
      });
      $('#location').value = currentUser.location || '';
      $('#birthdate').value = currentUser.birthdate || '';
      $('#profilePhoto').value = '';
    }
  }
}

$('#menu')?.addEventListener('click', () => {
  const nav = $('#nav');
  if (!nav) return;
  const isOpen = nav.classList.toggle('open');
  $('#menu').setAttribute('aria-expanded', isOpen ? 'true' : 'false');
});
$$('#nav a').forEach(a => a.addEventListener('click', closeMobileMenu));
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMobileMenu(); });
window.addEventListener('resize', () => { if (window.innerWidth > 920) closeMobileMenu(); });

/* === AUTENTICACIÓN === */
function openAuth(role='user', mode='login') {
  if (currentUser) { location.href = 'perfil.html'; return; }
  authRole = role; authMode = mode; updateAuthForm();
  const dialog = $('#authDialog'); if (dialog && !dialog.open) dialog.showModal();
}

function updateAuthForm() {
  const title = $('#authTitle'), form = $('#authForm');
  if (!form) return;
  title.textContent = authMode === 'login' ? 'Ingresar a tu cuenta' : 'Crear tu cuenta';
  $$('[data-auth-role]').forEach(b => b.classList.toggle('on', b.dataset.authRole === authRole));
  $$('[data-auth-mode]').forEach(b => b.classList.toggle('on', b.dataset.authMode === authMode));
  $$('.register-only').forEach(el => el.classList.toggle('hidden', authMode !== 'register'));
  $$('.pro-only').forEach(el => el.classList.toggle('hidden', authMode !== 'register' || authRole !== 'pro'));
  $('#authName').required = authMode === 'register';
  $('#authConfirm').required = authMode === 'register';
  $('#authSpecialty').required = authMode === 'register' && authRole === 'pro';
  $('#authPassword').autocomplete = authMode === 'login' ? 'current-password' : 'new-password';
  $('#authSubmit').textContent = authMode === 'login' ? 'Iniciar sesión' : 'Crear cuenta';
  $('#authMessage').textContent = '';
}

document.addEventListener('click', event => {
  const open = event.target.closest('[data-open-auth]');
  if (open) openAuth(open.dataset.openAuth, open.dataset.mode || 'login');
  if (event.target.closest('[data-close-auth]')) $('#authDialog')?.close();
  const roleButton = event.target.closest('[data-auth-role]');
  if (roleButton) { authRole = roleButton.dataset.authRole; updateAuthForm(); }
  const modeButton = event.target.closest('[data-auth-mode]');
  if (modeButton) { authMode = modeButton.dataset.authMode; updateAuthForm(); }
  if (event.target.closest('[data-logout]')) logout();
});

$('#authForm')?.addEventListener('submit', async event => {
  event.preventDefault();
  const msg = $('#authMessage'), submit = $('#authSubmit');
  const email = $('#authEmail').value.trim().toLowerCase();
  const password = $('#authPassword').value;
  const users = get('users', []);
  let account;
  submit.disabled = true;
  try {
    if (authMode === 'register') {
      const name = $('#authName').value.trim();
      if (!name) return msg.textContent = 'Ingresá tu nombre completo.';
      if (password.length < 8 || !/[A-ZÁÉÍÓÚÑ]/.test(password) || !/\d/.test(password)) return msg.textContent = 'La contraseña necesita al menos 8 caracteres, una mayúscula y un número.';
      if (password !== $('#authConfirm').value) return msg.textContent = 'Las contraseñas no coinciden.';
      if (users.some(u => u.email === email && u.role === authRole)) return msg.textContent = 'Ya existe una cuenta de ese tipo con ese correo.';
      const { salt, hash } = await hashPassword(password);
      account = {
        id: crypto.randomUUID(), name, email, salt, passHash: hash, role: authRole,
        specialty: authRole === 'pro' ? $('#authSpecialty').value.trim() : '',
        days: [], slots: [], modality: '', location: '', proBio: '', proContact: '',
        createdAt: new Date().toISOString()
      };
      users.push(account); put('users', users);
    } else {
      const found = users.find(u => u.email === email && u.role === authRole);
      let ok = false;
      if (found?.passHash) {
        const { hash } = await hashPassword(password, found.salt);
        ok = sameText(hash, found.passHash);
      } else if (found && typeof found.password === 'string') {
        // Cuenta creada con la versión anterior: se valida y se convierte al formato seguro.
        ok = sameText(found.password, password);
        if (ok) {
          const { salt, hash } = await hashPassword(password);
          delete found.password; found.salt = salt; found.passHash = hash; put('users', users);
        }
      }
      if (!ok) return msg.textContent = 'Datos incorrectos o tipo de cuenta equivocado.';
      account = found;
    }
  } catch (error) {
    return msg.textContent = error.message || 'No se pudo completar la operación. Probá de nuevo.';
  } finally { submit.disabled = false; }
  currentUser = publicUser(account); put('session', currentUser);
  $('#authDialog').close(); event.target.reset(); updateHeader(); toast('¡Bienvenido/a a ZenPause!');
  setTimeout(() => { const destination = currentUser.role === 'pro' ? 'profesionales.html' : 'perfil.html'; if (document.body.dataset.page !== (currentUser.role === 'pro' ? 'profesionales' : 'perfil')) location.href = destination; else if (currentUser.role === 'pro') renderProfessionalWorkspace(); }, 350);
});

async function logout() {
  const ok = await domConfirm({
    title: 'Cerrar sesión',
    message: '¿Querés cerrar tu sesión actual en ZenPause?',
    confirmLabel: 'Cerrar sesión',
    cancelLabel: 'Seguir acá'
  });
  if (!ok) return;
  currentUser = null; localStorage.removeItem('zp_session'); updateHeader(); toast('Sesión cerrada correctamente');
  if (document.body.dataset.page === 'perfil') setTimeout(() => location.reload(), 400);
}

/* === PERFIL === */
$('#profileForm')?.addEventListener('submit', event => {
  event.preventDefault();
  if (!currentUser) return;
  const selectedDays = $$('#proAvailDays input[type="checkbox"]:checked').map(cb => cb.value);
  const parsedSlots = ($('#proHours')?.value || '')
    .split(',').map(s => s.trim()).filter(Boolean);

  if (currentUser.role === 'pro') {
    if (!$('#proSpecialty').value.trim()) { $('#profileMessage').textContent = 'Ingresá tu especialidad profesional.'; return; }
    if (!selectedDays.length) { $('#profileMessage').textContent = 'Seleccioná al menos un día de atención.'; return; }
    if (!parsedSlots.length) { $('#profileMessage').textContent = 'Ingresá al menos un horario disponible.'; return; }
    if (parsedSlots.some(slot => !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot))) { $('#profileMessage').textContent = 'Los horarios deben tener el formato HH:MM. Ejemplo: 09:30.'; return; }
    if (new Set(parsedSlots).size !== parsedSlots.length) { $('#profileMessage').textContent = 'No repitas horarios de atención.'; return; }
  }

  currentUser = {
    ...currentUser,
    name: $('#editName').value.trim(),
    occupation: $('#occupation').value.trim(),
    goal: $('#goal').value,
    about: $('#about').value.trim(),
    habits: $('#habits').value.trim(),
    specialty: $('#proSpecialty').value.trim(),
    license: $('#license').value.trim(),
    institution: $('#institution').value.trim(),
    modality: $('#modality').value,
    days: currentUser.role === 'pro' ? selectedDays : (currentUser.days || []),
    slots: currentUser.role === 'pro' ? parsedSlots : (currentUser.slots || []),
    proBio: $('#proBio').value.trim(),
    proContact: $('#proContact').value.trim(),
    location: $('#location').value.trim(),
    birthdate: $('#birthdate').value
  };
  put('session', currentUser);
  const users = get('users', []);
  const index = users.findIndex(u => u.email === currentUser.email && u.role === currentUser.role);
  if (index >= 0) { users[index] = { ...users[index], ...currentUser }; put('users', users); }
  updateHeader();
  $('#profileMessage').textContent = '¡Tus datos se guardaron correctamente!';
  toast('Perfil actualizado.');
});

$('#profilePhoto')?.addEventListener('change', event => {
  const file = event.target.files?.[0]; if (!file || !currentUser) return;
  if (!file.type.startsWith('image/')) return toast('Elegí un archivo de imagen.');
  if (file.size > 5 * 1024 * 1024) return toast('La imagen debe pesar menos de 5 MB.');
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas'), max = 420, scale = Math.min(1, max / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      currentUser.photo = canvas.toDataURL('image/jpeg', .78); put('session', currentUser);
      const users = get('users', []), i = users.findIndex(u => u.email === currentUser.email && u.role === currentUser.role);
      if (i >= 0) { users[i] = { ...users[i], photo: currentUser.photo }; put('users', users); }
      updateHeader(); toast('Foto de perfil actualizada.');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

/* === INSTALACIÓN PWA === */
let deferredInstallPrompt = null;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /android/i.test(navigator.userAgent);

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault(); deferredInstallPrompt = event;
  ['#installApp', '#installHeader'].forEach(sel => { const b = $(sel); if (b) b.hidden = false; });
  refreshInstallUI();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null; localStorage.setItem('zp_installed', '1');
  toast('¡ZenPause quedó instalada!'); refreshInstallUI();
});

async function installZenPause() {
  if (isStandalone()) { toast('ZenPause ya está instalada.'); return; }
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if ($('#installHelp')) $('#installHelp').textContent = choice.outcome === 'accepted' ? '¡ZenPause se está instalando!' : 'Podés instalarla más tarde desde esta misma página.';
    refreshInstallUI();
    return;
  }
  // El navegador no ofrece instalación con un toque (iPhone, o Chrome todavía no la habilitó): mostramos los pasos.
  if (document.body.dataset.page !== 'instalar') { location.href = (location.pathname.includes('/pages/') ? '' : 'pages/') + 'instalar.html'; return; }
  const help = $('#installHelp');
  if (help) help.textContent = isIOS()
    ? 'En Safari: tocá Compartir y elegí “Agregar a pantalla de inicio”.'
    : 'En Chrome: abrí el menú ⋮ y elegí “Instalar aplicación” o “Agregar a la pantalla principal”.';
  toast('Seguí los pasos para instalar ZenPause.');
}
$('#installApp')?.addEventListener('click', installZenPause);
$('#installHeader')?.addEventListener('click', installZenPause);

function refreshInstallUI() {
  const standalone = isStandalone();
  // Botón del encabezado y banner de Inicio: solo si todavía no está instalada
  $$('.install-header').forEach(b => b.classList.toggle('hidden', standalone));
  const banner = $('#installBanner');
  if (banner) banner.classList.toggle('hidden', standalone || localStorage.getItem('zp_banner_closed') === '1');
  // Página "Instalar"
  if (document.body.dataset.page !== 'instalar') return;
  const state = $('#installState'), btn = $('#installApp');
  const ios = isIOS(), android = isAndroid();
  $('#stepsIOS')?.classList.toggle('hidden', android && !ios);
  $('#stepsAndroid')?.classList.toggle('hidden', ios);
  if (standalone) {
    state.textContent = '✓ Ya la estás usando como app'; state.className = 'status-pill ok';
    $('#installTitle').textContent = 'ZenPause está instalada';
    $('#installLead').textContent = 'Abrila desde el ícono de tu pantalla de inicio cuando quieras.';
    btn.classList.add('hidden');
  } else if (deferredInstallPrompt) {
    state.textContent = '✓ Lista para instalar con un toque'; state.className = 'status-pill ok';
  } else if (ios) {
    state.textContent = 'En iPhone se instala desde Safari'; state.className = 'status-pill';
    btn.classList.add('hidden');
  } else {
    state.textContent = 'Instalación manual desde el menú del navegador'; state.className = 'status-pill';
  }
}
$('#installBannerClose')?.addEventListener('click', () => { localStorage.setItem('zp_banner_closed', '1'); refreshInstallUI(); });

/* Código QR y enlace para compartir (página "Instalar") */
function renderQRCode(targetUrl) {
  const out = $('#qrUrl');
  const canvas = $('#qrCanvas');
  if (!canvas || !window.qrcode) return;
  const qr = qrcode(0, 'M');
  qr.addData(targetUrl);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const cell = Math.max(8, Math.floor(560 / (n + quiet * 2)));
  const qrSize = cell * (n + quiet * 2);
  const footerH = 46;
  canvas.width = qrSize;
  canvas.height = qrSize + footerH;
  const ctx = canvas.getContext('2d');

  // Fondo blanco limpio
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Módulos del QR
  ctx.fillStyle = '#080609';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
      }
    }
  }

  // Pie de marca para cuando se descarga o imprime el QR
  ctx.fillStyle = '#171017';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ZenPause · Escaneá para abrir', canvas.width / 2, qrSize + 26);

  if (out) {
    const isLocal = /^(localhost|127\.|192\.168\.|10\.)/.test(new URL(targetUrl).hostname);
    out.textContent = isLocal
      ? targetUrl + ' — enlace local: si querés que funcione fuera de tu Wi-Fi, publicá la carpeta y pegá el enlace HTTPS abajo.'
      : targetUrl;
  }
}

function setupInstallPage() {
  if (document.body.dataset.page !== 'instalar') return;
  const savedCustom = get('custom_qr_url', '');
  let currentUrl = savedCustom || new URL('inicio.html', location.href).href;
  if ($('#customQrInput') && savedCustom) $('#customQrInput').value = savedCustom;

  renderQRCode(currentUrl);

  $('#applyCustomQr')?.addEventListener('click', () => {
    const raw = ($('#customQrInput')?.value || '').trim();
    if (!raw) {
      localStorage.removeItem('zp_custom_qr_url');
      currentUrl = new URL('inicio.html', location.href).href;
      renderQRCode(currentUrl);
      toast('QR restablecido al enlace actual.');
      return;
    }
    try {
      const parsed = new URL(raw);
      currentUrl = parsed.href;
      put('custom_qr_url', currentUrl);
      renderQRCode(currentUrl);
      toast('Código QR actualizado con el nuevo enlace.');
    } catch {
      toast('Ingresá una URL válida (ej. https://tu-sitio.netlify.app).');
    }
  });

  $('#downloadQr')?.addEventListener('click', () => {
    const canvas = $('#qrCanvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'zenpause-qr.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    toast('Código QR descargado como imagen PNG.');
  });

  $('#copyLink')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(currentUrl); toast('Enlace copiado.'); } catch { toast('No se pudo copiar. Mantené presionado el enlace para copiarlo.'); }
  });

  if (navigator.share) {
    const share = $('#shareLink'); share?.classList.remove('hidden');
    share?.addEventListener('click', () => navigator.share({ title: 'ZenPause', text: 'Abrí e instalá ZenPause en tu celular', url: currentUrl }).catch(() => {}));
  }
}
setupInstallPage();
refreshInstallUI();

/* === ESTADÍSTICAS Y COMUNIDAD === */
function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function renderStats() {
  const stats = get('stats', { minutes: 0, sessions: 0, days: {} });
  const days = stats.days || {};
  const totalMinutes = Number(stats.minutes) || 0;
  const totalSessions = Number(stats.sessions) || 0;
  const activeDays = Object.keys(days).filter(key => Number(days[key]) > 0).length;
  const today = new Date();
  const week = [];
  // Últimos siete días, usando fecha local para evitar desfasajes por UTC.
  for (let i = 6; i >= 0; i--) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = localDateKey(date);
    week.push({ key, label: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][date.getDay()], value: Number(days[key]) || 0 });
  }
  const weekMinutes = week.reduce((sum, day) => sum + day.value, 0);
  const average = totalSessions ? Math.round(totalMinutes / totalSessions) : 0;
  let streak = 0;
  for (let i = 0; i < 366; i++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    if ((Number(days[localDateKey(date)]) || 0) > 0) streak++;
    else if (i === 0) continue;
    else break;
  }

  if ($('#minutes')) $('#minutes').textContent = `${totalMinutes} min`;
  if ($('#sessions')) $('#sessions').textContent = totalSessions;
  if ($('#days')) $('#days').textContent = activeDays;
  if ($('#weekMinutes')) $('#weekMinutes').textContent = `${weekMinutes} min`;
  if ($('#averageSession')) $('#averageSession').textContent = `${average} min`;
  if ($('#streak')) $('#streak').textContent = `${streak} ${streak === 1 ? 'día' : 'días'}`;
  if ($('#weekTotal')) $('#weekTotal').textContent = `${weekMinutes} min esta semana`;

  if ($('#bars')) {
    const max = Math.max(30, ...week.map(day => day.value));
    $('#bars').innerHTML = week.map(day => {
      const height = day.value ? Math.max(5, day.value / max * 100) : 3;
      return `<div class="baritem" title="${day.label}: ${day.value} minutos"><div class="bar" style="height:${height}%" aria-label="${day.value} minutos"></div><span>${day.label}</span><small>${day.value ? `${day.value}m` : '—'}</small></div>`;
    }).join('');
  }
}

function renderPosts() {
  if (!$('#posts')) return;
  const posts = get('posts', []);
  const all = posts.length ? posts : [{ name: 'Comunidad ZenPause', text: '¡Bienvenidos! Compartí pequeños logros e ideas que te ayuden a desconectar.' }];
  $('#posts').innerHTML = all.slice(0, 15).map(p => `<article class="post"><b>${escapeHTML(p.name)}</b><p>${escapeHTML(p.text)}</p></article>`).join('');
}

$('#postForm')?.addEventListener('submit', event => {
  event.preventDefault();
  if (!currentUser) { openAuth('user', 'login'); return; }
  const text = $('#postText').value.trim(); if (!text) return;
  const posts = get('posts', []); posts.unshift({ name: currentUser.name, text, date: new Date().toISOString() });
  put('posts', posts); $('#postText').value = ''; renderPosts(); toast('Publicación guardada.');
});

$('#support')?.addEventListener('submit', event => {
  event.preventDefault();
  const items = get('support', []);
  items.push({ name: $('#sname').value, email: $('#semail').value, topic: $('#topic').value, message: $('#smessage').value, date: new Date().toISOString() });
  put('support', items);
  $('#supportMsg').textContent = 'Consulta guardada en este dispositivo.';
  toast('Consulta enviada correctamente.');
  event.target.reset();
});

/* === TEMPORIZADOR CON TIEMPO PERSONALIZADO Y PAUSA DE APPS === */
function updatePausedAppsVisual(active) {
  $$('#appPauseList .app-chip').forEach(chip => {
    const cb = chip.querySelector('input');
    chip.classList.toggle('paused', active && !!cb?.checked);
  });
}

function showTime() {
  if (!$('#timer')) return;
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  $('#timer').textContent = String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
}

let wakeLockSentinel = null;
async function toggleWakeLock(enable) {
  try {
    if (enable && 'wakeLock' in navigator && !wakeLockSentinel) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
    } else if (!enable && wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch {}
}

function playCompletionChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + i * 0.18 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.7);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.75);
    });
  } catch {}
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  toggleWakeLock(false);
  updatePausedAppsVisual(false);
  $('#timer')?.classList.remove('running');
  if ($('#start')) $('#start').textContent = 'Continuar';
}

function resetTimer() {
  stopTimer();
  remaining = timerMinutes * 60;
  showTime();
  if ($('#start')) $('#start').textContent = 'Comenzar';
}

function setTimerDuration(minutes, custom = false) {
  timerMinutes = minutes;
  put('custom_minutes', minutes);
  $$('.choices button').forEach(b => {
    b.classList.toggle('selected', !custom && Number(b.dataset.min) === minutes);
  });
  resetTimer();
}

$$('[data-min]').forEach(button => button.addEventListener('click', () => {
  if ($('#customMinutes')) $('#customMinutes').value = '';
  setTimerDuration(Number(button.dataset.min), false);
}));

$('#applyCustomMin')?.addEventListener('click', () => {
  const input = $('#customMinutes');
  if (!input) return;
  const val = Number(input.value);
  if (!Number.isInteger(val) || val < 1 || val > 480) {
    toast('Ingresá un tiempo entero entre 1 y 480 minutos.');
    input.focus();
    return;
  }
  setTimerDuration(val, true);
  if ($('#timerMsg')) $('#timerMsg').textContent = `Tiempo personalizado configurado: ${val} minuto(s).`;
  toast(`Pausa configurada en ${val} min.`);
});

$('#start')?.addEventListener('click', () => {
  if (timerInterval) { stopTimer(); return; }
  const selectedApps = $$('#appPauseList input:checked').map(cb => cb.value);
  $('#start').textContent = 'Pausar';
  $('#timer')?.classList.add('running');
  toggleWakeLock(true);
  updatePausedAppsVisual(true);
  if ($('#timerMsg')) {
    $('#timerMsg').textContent = selectedApps.length
      ? `Enfoque activo (${timerMinutes} min) · Apps en pausa simulada: ${selectedApps.join(', ')}.`
      : `Enfoque activo (${timerMinutes} min).`;
  }
  timerInterval = setInterval(() => {
    remaining--;
    showTime();
    if (remaining <= 0) {
      stopTimer();
      if ($('#timerMsg')) $('#timerMsg').textContent = '¡Sesión completada!';
      const stats = get('stats', { minutes: 0, sessions: 0, days: {} }), key = localDateKey();
      stats.minutes = (Number(stats.minutes) || 0) + timerMinutes;
      stats.sessions = (Number(stats.sessions) || 0) + 1;
      stats.days = stats.days || {};
      stats.days[key] = (Number(stats.days[key]) || 0) + timerMinutes;
      put('stats', stats);
      renderStats();
      playCompletionChime();
      if (navigator.vibrate) navigator.vibrate([180, 90, 180]);
      toast('¡Muy bien! Completaste tu sesión de enfoque.');
    }
  }, 1000);
});

$('#reset')?.addEventListener('click', async () => {
  if (timerInterval) {
    const ok = await domConfirm({
      title: 'Reiniciar temporizador',
      message: 'Hay una sesión en curso. ¿Querés detenerla y reiniciar el tiempo?',
      confirmLabel: 'Reiniciar',
      cancelLabel: 'Continuar sesión'
    });
    if (!ok) return;
  }
  resetTimer();
  if ($('#timerMsg')) $('#timerMsg').textContent = 'Tu próximo objetivo empieza con un minuto.';
});

function getRegisteredProfessionals() {
  return get('users', []).filter(user => user.role === 'pro' && Array.isArray(user.days) && user.days.length && Array.isArray(user.slots) && user.slots.length)
    .map(user => ({ id: user.id || `reg-${user.email}`, name: user.name || 'Profesional ZenPause', email: user.email,
      specialty: user.specialty || 'Profesional', bio: user.proBio || user.about || '', modality: user.modality || 'A coordinar',
      location: user.location || '', photo: user.photo || '', days: user.days, slots: user.slots }));
}

function renderRegisteredProfessionalCards() {
  const host = $('.professional-cards'); if (!host) return;
  const registered = getRegisteredProfessionals();
  registered.forEach(pro => {
    if (host.querySelector(`[data-registered-pro="${CSS.escape(pro.id)}"]`)) return;
    const days = pro.days.map(id => WEEK_DAYS.find(d => d.id === id)?.full).filter(Boolean).join(', ');
    const card = document.createElement('article'); card.className = 'professional-card'; card.dataset.registeredPro = pro.id;
    card.innerHTML = `<div class="pro-card-top"><b class="ico">${escapeHTML((pro.name.match(/\b\w/g)||['P']).slice(0,2).join('').toUpperCase())}</b><span class="availability"><i></i> Agenda disponible</span></div><span class="tag">${escapeHTML(pro.specialty)}</span><h3>${escapeHTML(pro.name)}</h3><p>${escapeHTML(pro.bio || 'Profesional registrado en ZenPause.')}</p><div class="pro-meta"><span>⌑ ${escapeHTML(days)}</span><span>◷ ${escapeHTML(pro.slots.join(' · '))}</span></div><a class="btn ghost" href="#agendar-turno" data-select-professional="${escapeHTML(pro.id)}">Ver horarios y reservar</a>`;
    host.appendChild(card);
  });
  const count = $('.pro-count'); if (count) count.textContent = `${3 + registered.length} perfiles disponibles`;
}

/* === AGENDA DE PROFESIONALES (DÍAS NO DISPONIBLES BLOQUEADOS EN EL DOM) === */
function initProfessionalBooking() {
  const select = $('#proSelect');
  const daysGrid = $('#proDaysGrid');
  const info = $('#proScheduleInfo');
  const slotsWrap = $('#proSlotsWrap');
  const slotsRow = $('#proSlotsRow');
  const form = $('#bookingForm');
  if (!select || !daysGrid) return;

  const registeredPros = getRegisteredProfessionals();

  const professionals = [...DEFAULT_PROFESSIONALS, ...registeredPros];
  select.innerHTML = professionals
    .map(p => `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)} — ${escapeHTML(p.specialty)}</option>`)
    .join('');

  let selectedDay = null;
  let selectedSlot = null;

  const renderSchedule = () => {
    const pro = professionals.find(p => p.id === select.value) || professionals[0];
    if (!pro) return;

    if (selectedDay && !pro.days.includes(selectedDay)) {
      selectedDay = null;
      selectedSlot = null;
    }

    const allowedLabels = WEEK_DAYS.filter(d => pro.days.includes(d.id)).map(d => d.full).join(', ');
    if (info) {
      info.textContent = `Días habilitados por ${pro.name}: ${allowedLabels}. Los demás días están bloqueados.`;
    }

    daysGrid.replaceChildren();
    WEEK_DAYS.forEach(day => {
      const isAllowed = pro.days.includes(day.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-btn';
      btn.textContent = day.label;

      if (!isAllowed) {
        // Bloqueo directo en el DOM: no seleccionable ni clicable
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
        btn.classList.add('unavailable');
        btn.title = `${day.full}: fuera del horario de ${pro.name}`;
      } else {
        const isSelected = selectedDay === day.id;
        btn.setAttribute('aria-pressed', String(isSelected));
        if (isSelected) btn.classList.add('selected');
        btn.addEventListener('click', () => {
          selectedDay = day.id;
          const booked = get('bookings', []);
          selectedSlot = pro.slots.find(slot => !booked.some(item => item.proId === pro.id && item.day === day.full && item.slot === slot)) || null;
          renderSchedule();
        });
      }
      daysGrid.appendChild(btn);
    });

    if (slotsWrap && slotsRow) {
      if (!selectedDay) {
        slotsWrap.classList.add('hidden');
        slotsRow.replaceChildren();
      } else {
        slotsWrap.classList.remove('hidden');
        slotsRow.replaceChildren();
        const existingBookings = get('bookings', []);
        pro.slots.forEach(slot => {
          const occupied = existingBookings.some(booking => booking.proId === pro.id && booking.day === WEEK_DAYS.find(d => d.id === selectedDay)?.full && booking.slot === slot && ['pending','confirmed'].includes(booking.status || 'pending'));
          const sBtn = document.createElement('button');
          sBtn.type = 'button';
          sBtn.className = 'slot-btn' + (selectedSlot === slot ? ' selected' : '') + (occupied ? ' occupied' : '');
          sBtn.textContent = occupied ? `${slot} · Reservado` : slot + ' hs';
          sBtn.disabled = occupied;
          if (!occupied) sBtn.addEventListener('click', () => {
            selectedSlot = slot;
            renderSchedule();
          });
          slotsRow.appendChild(sBtn);
        });
      }
    }
  };

  select.addEventListener('change', () => {
    selectedDay = null;
    selectedSlot = null;
    renderSchedule();
  });
  document.addEventListener('click', event => { const link = event.target.closest('[data-select-professional]'); if (link) { select.value = link.dataset.selectProfessional; selectedDay = null; selectedSlot = null; renderSchedule(); } });

  form?.addEventListener('submit', async e => {
    e.preventDefault();
    const pro = professionals.find(p => p.id === select.value);
    if (!pro || !selectedDay || !pro.days.includes(selectedDay)) {
      toast('Seleccioná uno de los días habilitados para este profesional.');
      return;
    }
    const dayObj = WEEK_DAYS.find(d => d.id === selectedDay);
    if (!selectedSlot || !pro.slots.includes(selectedSlot)) {
      toast('Seleccioná un horario disponible para continuar.', 'error');
      return;
    }
    const existingBookings = get('bookings', []);
    if (existingBookings.some(booking => booking.proId === pro.id && booking.day === dayObj?.full && booking.slot === selectedSlot && ['pending','confirmed'].includes(booking.status || 'pending'))) {
      toast('Ese horario ya fue reservado. Elegí otro disponible.', 'error');
      renderSchedule();
      return;
    }
    const ok = await domConfirm({
      title: 'Confirmar turno',
      message: `¿Confirmás tu reserva con ${pro.name} el día ${dayObj?.full} a las ${selectedSlot} hs?`,
      confirmLabel: 'Confirmar reserva',
      cancelLabel: 'Cancelar'
    });
    if (!ok) return;

    const bookings = get('bookings', []);
    bookings.push({
      proId: pro.id,
      proName: pro.name,
      bookingId: (crypto.randomUUID ? crypto.randomUUID() : `booking-${Date.now()}-${Math.random().toString(36).slice(2)}`),
      status: 'pending',
      proEmail: pro.email || '',
      day: dayObj?.full,
      slot: selectedSlot,
      name: $('#bookName').value.trim(),
      email: $('#bookEmail').value.trim(),
      createdAt: new Date().toISOString()
    });
    put('bookings', bookings);
    const confirmation = `¡Cita agendada correctamente! Tu solicitud con ${pro.name} quedó registrada para el ${dayObj?.full} a las ${selectedSlot} hs.`;
    if ($('#bookingMsg')) {
      $('#bookingMsg').innerHTML = `<strong>✓ Cita agendada correctamente</strong><span>${escapeHTML(pro.name)} · ${escapeHTML(dayObj?.full)} · ${escapeHTML(selectedSlot)} hs</span><small>La reserva quedó guardada en este dispositivo.</small>`;
      $('#bookingMsg').classList.remove('hidden');
    }
    toast(confirmation, 'success');
    form.reset();
    selectedDay = null;
    selectedSlot = null;
    renderSchedule();
  });

  renderSchedule();
}

/* === PANEL PROFESIONAL: agenda y métricas de acompañamiento === */
function renderProfessionalWorkspace() {
  if (currentUser?.role !== 'pro' || !$('#proAppointments')) return;
  const bookings = get('bookings', []);
  const mine = bookings.filter(item => item.proEmail
    ? item.proEmail === currentUser.email
    : item.proName === currentUser.name);
  const days = Array.isArray(currentUser.days) ? currentUser.days : [];
  const slots = Array.isArray(currentUser.slots) ? currentUser.slots : [];
  const upcoming = mine.filter(item => !item.status || item.status === 'pending' || item.status === 'confirmed');
  $('#proWelcomeName').textContent = (currentUser.name || 'profesional').split(' ')[0];
  $('#proTotalBookings').textContent = String(mine.length);
  $('#proUpcomingBookings').textContent = String(upcoming.length);
  $('#proWorkingDays').textContent = String(days.length);
  $('#proPublishedSlots').textContent = String(slots.length);
  $('#proDashboardSpecialty').textContent = currentUser.specialty || 'Especialidad no definida';
  $('#proDashboardAvailability').textContent = `${days.map(id => WEEK_DAYS.find(day => day.id === id)?.full).filter(Boolean).join(', ') || 'Sin días configurados'} · ${slots.join(' · ') || 'Sin horarios configurados'}`;
  const host = $('#proAppointments');
  if (!mine.length) {
    host.innerHTML = '<div class="pro-empty-state"><span>✦</span><b>Tu agenda está lista para comenzar</b><p>Cuando una persona solicite una cita con tu perfil, la solicitud aparecerá aquí.</p></div>';
    return;
  }
  host.innerHTML = mine.slice().reverse().map(item => `<article class="pro-appointment"><div class="pro-appointment-avatar">${escapeHTML((item.name || 'U').trim().charAt(0).toUpperCase())}</div><div class="pro-appointment-info"><b>${escapeHTML(item.name || 'Usuario')}</b><span>${escapeHTML(item.day || 'Día a confirmar')} · ${escapeHTML(item.slot || 'Horario a confirmar')} hs</span><small>${escapeHTML(item.email || '')}</small></div><span class="pro-appointment-state">${item.status === 'confirmed' ? 'Confirmada' : item.status === 'rejected' ? 'Rechazada' : item.status === 'completed' ? 'Finalizada' : item.status === 'cancelled' ? 'Cancelada' : 'Pendiente'}</span>${(!item.status || item.status === 'pending') ? `<div class="pro-appointment-actions"><button type="button" class="btn primary btn-small" data-pro-booking-action="confirmed" data-booking-id="${escapeHTML(item.bookingId || item.createdAt)}">Confirmar</button><button type="button" class="btn ghost btn-small" data-pro-booking-action="rejected" data-booking-id="${escapeHTML(item.bookingId || item.createdAt)}">Rechazar</button></div>` : ''}</article>`).join('');
}

document.addEventListener('click', async event => {
  const action = event.target.closest('[data-pro-booking-action]');
  if (!action || currentUser?.role !== 'pro') return;
  const nextStatus = action.dataset.proBookingAction;
  const bookingId = action.dataset.bookingId;
  if (!['confirmed', 'rejected'].includes(nextStatus)) return;
  const bookings = get('bookings', []);
  const index = bookings.findIndex(item => (item.bookingId || item.createdAt) === bookingId && (item.proEmail ? item.proEmail === currentUser.email : item.proName === currentUser.name));
  if (index < 0) return toast('Esta solicitud no pertenece a tu cuenta.', 'error');
  if (bookings[index].status !== 'pending') return toast('Esta solicitud ya fue gestionada.', 'error');
  if (nextStatus === 'rejected') {
    const confirmed = await domConfirm({ title: 'Rechazar solicitud', message: '¿Querés rechazar esta solicitud de cita?', confirmLabel: 'Sí, rechazar', cancelLabel: 'Volver' });
    if (!confirmed) return;
  }
  bookings[index].status = nextStatus;
  bookings[index].updatedAt = new Date().toISOString();
  put('bookings', bookings);
  renderProfessionalWorkspace();
  toast(nextStatus === 'confirmed' ? 'Sesión confirmada correctamente.' : 'Solicitud rechazada.');
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('../sw.js').catch(() => {}));
}

if ($('#customMinutes') && ![25, 15, 5].includes(timerMinutes)) {
  $('#customMinutes').value = String(timerMinutes);
  $$('.choices button').forEach(b => b.classList.remove('selected'));
}

updateHeader();
renderStats();
renderPosts();
showTime();
renderRegisteredProfessionalCards();
initProfessionalBooking();
renderProfessionalWorkspace();

$('#focusFullscreen')?.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      $('#focusFullscreen').textContent = '✕ Salir pantalla completa';
    } else {
      await document.exitFullscreen();
      $('#focusFullscreen').textContent = '⛶ Pantalla completa';
    }
  } catch {
    toast('Tu navegador no admite pantalla completa en esta vista.');
  }
});
