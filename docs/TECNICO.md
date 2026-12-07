# Documentación técnica

## Arquitectura

```
┌──────────────────────────── PC con Windows ─────────────────────────────┐
│                                                                          │
│  conhost.exe --headless ─► runtime\node.exe (oficial, firmado OpenJS)    │
│                             └─ app\main.js (bundle esbuild, sin deps)    │
│                                 ├─ DeckServer   0.0.0.0:39001  ◄──────── móvil (HTTP + WebSocket)
│                                 │    estáticos app\mobile, /api/pair, /ws │
│                                 ├─ AdminServer  127.0.0.1:39002 ◄─────── Edge --app (panel React)
│                                 │    estáticos app\admin, /api, /events   │
│                                 ├─ PairingManager / DeviceRegistry        │
│                                 ├─ ActionExecutor (catálogo cerrado)      │
│                                 └─ HelperClient ─► powershell.exe -STA    │
│                                        Add-Type NicoDeckHelper.cs         │
│                                        (SendInput, Core Audio, bandeja,   │
│                                         diálogos, iconos, DPAPI)          │
└──────────────────────────────────────────────────────────────────────────┘
```

### Por qué no Electron + NSIS

El planteamiento inicial era Electron + electron-builder/NSIS. En el equipo de desarrollo (Windows 11 con **Smart App Control** en modo de aplicación) se comprobó que Windows bloquea cualquier `.exe`/`.dll` sin firma ni reputación: el propio `electron.exe`, un instalador NSIS y cualquier ejecutable propio. La firma de código requiere un certificado de pago. Se optó por usar **exclusivamente binarios oficiales firmados**:

| Pieza | Binario | Firma |
|---|---|---|
| Runtime | `node.exe` oficial (descargado de nodejs.org, SHA-256 verificado con `SHASUMS256.txt`) | OpenJS Foundation |
| Ventana del panel | `msedge.exe --app=…` | Microsoft |
| Teclado, audio, bandeja, iconos | `powershell.exe` + `Add-Type` (C# compilado en memoria) | Microsoft |
| Arranque sin consola | `conhost.exe --headless` | Microsoft |

No se usan archivos `.ps1` (por lo que la directiva de ejecución de PowerShell no interviene y no se elude), ni se desactiva ninguna protección. El empaquetador comprueba que el **único** ejecutable del ZIP es `runtime\node.exe` y que su firma Authenticode es válida.

### Estructura del repositorio

```
src/shared/     Esquemas zod, protocolo, teclas permitidas, iconos, perfiles predefinidos, utilidades
src/main/       Proceso principal (Node): servidores, vinculación, dispositivos, ejecutor, helper, sistema
src/renderer/   Panel de escritorio (React + TypeScript)
src/mobile/     Interfaz del móvil (TypeScript sin framework, compilada para Safari 12 / Chrome 61)
src/setup/      Asistente de instalación/desinstalación (Node + interfaz web en Edge)
native/helper/  NicoDeckHelper.cs (se compila en memoria en el PC del usuario)
scripts/        build-icons, check-helper, build-main, package, gen-keepawake
packaging/      Instalar Nico Deck.cmd, LEEME.txt
tests/          Vitest: unitarias, integración extremo a extremo y helper real de Windows
```

### Datos

| Ruta | Contenido |
|---|---|
| `%LOCALAPPDATA%\Programs\Nico Deck` | Programa (`runtime`, `app`) |
| `%APPDATA%\NicoDeck\config.json` | Perfiles, botones, ajustes (escritura atómica) |
| `%APPDATA%\NicoDeck\devices.json` | Dispositivos autorizados (solo hash SHA-256 del token) |
| `%APPDATA%\NicoDeck\secrets.json` | Contraseña de OBS cifrada con DPAPI (usuario actual) |
| `%APPDATA%\NicoDeck\backups\` | Copias de seguridad rotativas (20) |
| `%APPDATA%\NicoDeck\nicodeck.log` | Registro (rotación a 2 MB) |
| `%LOCALAPPDATA%\NicoDeck\panel` | Perfil de Edge de la ventana del panel |

## Protocolo

### Vinculación (HTTP, mismo origen)

1. `POST /api/pair {code, deviceName}` → si el código es correcto: `{ok, requestId}` (128 bits). El código se invalida (un solo uso).
2. El PC muestra la solicitud; el usuario la aprueba o rechaza.
3. `POST /api/pair/status {requestId}` → `{status:'approved', token}` **una sola vez** y solo a la IP que hizo la solicitud.

### WebSocket `/ws`

Cliente → servidor (cualquier otro mensaje cierra la conexión):

```json
{ "t": "auth", "token": "<43 caracteres base64url>" }
{ "t": "press", "buttonId": "…", "nonce": 1, "confirmed": false }
{ "t": "ping" }
```

Servidor → cliente: `hello`, `authOk`, `authFail`, `config`, `result`, `pong`, `revoked`.

La configuración que recibe el móvil es **reducida**: nombre, icono, colores, si requiere confirmación y la navegación; **nunca** rutas, URLs, textos ni detalles de las acciones.

## Seguridad

| Amenaza | Mitigación |
|---|---|
| Ejecución arbitraria de comandos | No existe ningún endpoint ni orden del helper para ejecutar comandos. El móvil solo envía un `buttonId`; la acción la decide el PC. Catálogo cerrado de acciones validado con zod (objetos estrictos) al guardar y **otra vez** antes de ejecutar. |
| Inyección | Lanzamientos por `ShellExecute` con ruta + argumentos citados según `CommandLineToArgvW` (sin shell). `shutdown.exe` con argumentos fijos. Esquemas de URL peligrosos bloqueados (`javascript:`, `file:`, `data:`, `vbscript:`, `ms-msdt:`, `search-ms:`…). Teclas solo de una lista blanca. El protocolo del helper rechaza tabuladores y saltos de línea en argumentos. |
| Dispositivos no autorizados | Token aleatorio de 256 bits, comparación en tiempo constante, solo se guarda su SHA-256. Autenticación obligatoria en 5 s. Revocación inmediata (cierra sockets). |
| Fuerza bruta del código | 6 dígitos, caducidad 5 min, un solo uso, bloqueo de IP tras 5 fallos (10 min), regeneración tras 8 fallos globales, máximo 5 solicitudes pendientes, aprobación manual en el PC. |
| Acceso desde Internet | Solo se aceptan IP de origen privadas/locales (RFC 1918, link-local, loopback, ULA). No se abren puertos del router. Regla de firewall opcional limitada a perfil privado + subred local. |
| DNS rebinding | La cabecera `Host` debe ser una IP local del PC, `localhost` o `<equipo>.local`, con el puerto exacto (si no: 421). |
| CSRF / WebSocket entre sitios | `Origin` debe coincidir con `Host` en POST y en el upgrade de WebSocket; `Content-Type: application/json` obligatorio. |
| Abuso / DoS en LAN | Limitadores token-bucket por IP (HTTP, vinculación, autenticación) y por dispositivo (pulsaciones). Cuerpos ≤ 4 KB, mensajes WS ≤ 4 KB, timeouts de cabeceras. |
| XSS en el móvil | Sin `innerHTML` con datos recibidos (solo SVG estáticos propios), CSP estricta `script-src 'self'`, imágenes solo `data:image/(png|jpeg|webp)` validadas. |
| Panel de administración | Solo en `127.0.0.1`, `Host` exacto, `Origin` propio y clave aleatoria por ejecución (en el fragmento de la URL, nunca en la petición). CSP estricta. |
| Credenciales | DPAPI (ámbito usuario) para la contraseña de OBS; tokens con hash; archivos en el perfil del usuario. |
| Acciones peligrosas | Apagar/reiniciar/suspender (también dentro de macros) exigen `confirmed: true` además de la confirmación en la interfaz; apagado/reinicio con 5 s de margen. |

## Compilación y distribución

```bash
npm run build     # iconos (sharp) → check-helper (csc, biblioteca temporal) → main/setup (esbuild) → panel y móvil (vite)
npm run package   # descarga Node oficial (caché), verifica SHA-256 y firma, monta y comprime el ZIP, genera .sha256
npm run dist      # typecheck + build + tests + package
```

La versión de Node incluida se fija en `package.json › nicoDeck.nodeRuntime`. El workflow `release.yml` publica el ZIP y su SHA-256 en GitHub Releases al crear una etiqueta `vX.Y.Z`.

### Modos del instalador

```
Instalar Nico Deck.cmd                       asistente gráfico
Instalar Nico Deck.cmd --silent [--autostart] [--launch] [--no-desktop]
node app\setup.js --uninstall [--silent] [--purge] --target "<carpeta>"
```

## Integración con OBS (modular)

`src/main/integrations/obs.ts` implementa `IntegrationRunner` sobre obs-websocket v5 (autenticación SHA-256 por desafío). Se conecta bajo demanda y es opcional; nuevas integraciones se añaden registrando otro `IntegrationRunner` en `ActionExecutor`.
