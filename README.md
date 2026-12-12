# ZenPause — proyecto separado por secciones

## Estructura
- `pages/inicio.html`: página principal.
- `pages/enfoque.html`: temporizador de enfoque.
- `pages/estadisticas.html`: estadísticas de sesiones.
- `pages/comunidad.html`: publicaciones de la comunidad.
- `pages/profesionales.html`: información y reserva de turnos.
- `pages/soporte.html`: formulario de soporte.
- `pages/perfil.html`: perfil personal después de iniciar sesión.
- `pages/instalar.html`: **guía de instalación con código QR** (para compartir con los profesores).
- `css/styles.css` y `css/fonts/`: estilos y tipografía propia (ya no depende de Google Fonts).
- `js/app.js`: sesión, navegación, temporizador, estadísticas, formularios e instalación.
- `js/vendor/qrcode.js`: generador de QR (MIT, funciona sin internet).
- `manifest.webmanifest` y `sw.js`: configuración PWA y modo sin conexión.
- `../docs-tesis/`: capturas y maquetas para la tesis (no forman parte de la app publicada).

## Cómo publicarla (para que los profesores la instalen desde su celular)
Una PWA solo se puede instalar desde una dirección **https**. Publicá la carpeta `zenpause/` (la que contiene `index.html`) en cualquiera de estos servicios gratuitos:
- **GitHub Pages**: subí el contenido de `zenpause/` a un repositorio → Settings → Pages → rama `main`, carpeta `/ (root)`.
- **Netlify**: entrá a app.netlify.com/drop y arrastrá la carpeta `zenpause/`.
- **Cloudflare Pages / Vercel**: conectá el repositorio o subí la carpeta.

Cuando tengas el enlace, abrí `.../pages/instalar.html` en la computadora: ahí aparece el **QR** y el enlace listo para copiar o proyectar en la presentación.

## Cómo la instalan los profesores
- **Android (Chrome):** escanean el QR → botón **Instalar ZenPause** (o menú ⋮ → *Instalar aplicación*). Queda un ícono en la pantalla de inicio.
- **iPhone/iPad (Safari):** escanean el QR → Compartir → *Agregar a pantalla de inicio*. Apple no permite el botón automático.
- Después de instalada se abre en pantalla completa, sin barra del navegador, y funciona sin conexión.

### Si quieren un archivo .apk (sin pasar por el navegador)
Con la web ya publicada en https, se puede empaquetar con **PWABuilder** (pwabuilder.com): pegás la URL, elegís *Android* y descargás el paquete; el APK de prueba se instala tocando el archivo (el celular pide permitir "instalar apps desconocidas"). Los pasos exactos de PWABuilder pueden cambiar. En iPhone no existe equivalente sin App Store/TestFlight (requiere cuenta de desarrollador paga).

## Cómo ejecutar en tu computadora
1. Descomprimí el ZIP y abrí `zenpause/` con VS Code.
2. Usá Live Server desde `index.html`, o `python -m http.server 5501` dentro de `zenpause/`.
3. Abrí `http://localhost:5501`. (`localhost` permite probar la instalación; en el celular hace falta https.)

## Sesión y perfiles
- Después de registrarse o iniciar sesión se redirige a `pages/perfil.html`.
- Hay perfiles separados para usuario común y profesional.
- **Contraseñas:** se guardan con PBKDF2-SHA256 (150.000 iteraciones y sal aleatoria), nunca en texto plano; la sesión no guarda contraseña ni hash. Reglas al registrarse: 8+ caracteres, una mayúscula y un número. Las cuentas creadas con la versión anterior se convierten al iniciar sesión.

## Importante
Es una demostración local: cuentas, publicaciones, estadísticas y consultas se guardan en `localStorage` del navegador de cada dispositivo y **no se sincronizan** (una cuenta creada en un celular no existe en otro). Para producción, conectá Firebase Authentication y Firestore o un backend seguro. Una web no puede bloquear otras aplicaciones del dispositivo.

## Cambios de esta versión
1. **Instalable de verdad:** manifest completo (id, scope, ícono *maskable*, accesos directos), íconos para iPhone, página `instalar.html` con QR, banner en Inicio y enlace "Instalar app" en el menú (antes el botón se ocultaba en el celular y solo estaba dentro del perfil).
2. **Sin conexión real:** el service worker guarda toda la app, incluida la tipografía (antes se pedía a Google Fonts y fallaba sin internet); las páginas se actualizan solas cuando hay red. Para publicar cambios, subí el número `VERSION` de `sw.js`.
3. **Seguridad básica:** contraseñas con hash y sesión sin datos sensibles.
4. **Aspecto de app:** respeta la muesca/barra inferior del celular (*safe areas*), botones táctiles de 44 px, foco visible y movimiento reducido.
5. **Más liviano:** las capturas (7 MB) salieron de la carpeta publicada y están en `docs-tesis/`.

## Correcciones anteriores
- Menú de navegación adaptable con menú hamburguesa accesible.
- Tiempo de pausa personalizado entre 1 y 480 minutos.
- Días no disponibles de cada profesional deshabilitados en el calendario de turnos.
- Sin `alert()`, `prompt()` ni `confirm()`: toasts y diálogos `<dialog>`.

## Arquitectura Nativa vs. PWA (Justificación técnica)
Para el desarrollo de una aplicación con capacidades reales de bloqueo de otras aplicaciones, es indispensable optar por una arquitectura **nativa** en lugar de una PWA (Progressive Web App). Las PWA operan dentro del entorno restringido del navegador (*sandbox*), lo que les impide acceder a las APIs del sistema operativo necesarias para monitorear procesos en tiempo real, superponer interfaces sobre otras aplicaciones o gestionar permisos avanzados (como *UsageStatsManager* y *AccessibilityService* en Android, o *Screen Time / FamilyControls* en iOS). Una solución nativa cuenta con los permisos y servicios del sistema necesarios para garantizar la ejecución en segundo plano, la estabilidad del bloqueo y el cumplimiento de las políticas de seguridad de cada plataforma móvil.

## Experiencia por tipo de cuenta (actualización)

- Las cuentas de **usuario común** pueden acceder al directorio de profesionales y solicitar citas.
- Las cuentas de **profesional** no ven el acceso público a “Profesionales” ni el formulario de reserva. Al iniciar sesión, llegan al espacio de trabajo profesional.
- El espacio profesional muestra solicitudes recibidas, próximas sesiones, días y horarios publicados, además del resumen del perfil.
- Desde la agenda, el profesional puede marcar una solicitud como realizada o cancelarla.
- Las reservas registran el profesional destinatario y su correo cuando se trata de un perfil profesional registrado.

**Alcance de esta versión:** los datos se guardan en `localStorage` en el navegador actual. Para que una persona reserve desde su teléfono y el profesional reciba la solicitud en otro dispositivo, hay que conectar autenticación, base de datos y notificaciones del lado del servidor. Los perfiles de ejemplo son demostrativos.
