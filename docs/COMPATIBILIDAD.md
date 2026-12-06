# Compatibilidad y limitaciones reales

Nico Deck usa una interfaz web estándar en el móvil, servida por el PC en la red local mediante **HTTP** (sin certificado). No se usa HTTPS porque requeriría certificados autofirmados (avisos de seguridad en cada dispositivo) o servicios externos. Esto implica restricciones del navegador que se resumen aquí.

## Lo que funciona en todas las plataformas

- Vinculación manual con dirección + código de 6 dígitos (sin cámara, sin cuenta, sin descargar apps).
- Panel de botones en horizontal y vertical, páginas, carpetas, perfiles.
- Sincronización en tiempo real y reconexión automática (al volver a la app, al recuperar la red y con reintentos progresivos).
- Añadir a la pantalla de inicio como acceso directo.

## Android (Chrome, Edge, Samsung Internet, Firefox)

| Función | Estado |
|---|---|
| Añadir a pantalla de inicio | ✅ Como acceso directo. ⚠️ No como PWA «instalable» completa: Chrome exige HTTPS para eso. |
| Pantalla completa | ✅ Menú › Pantalla completa (Fullscreen API). |
| Mantener pantalla encendida | ⚠️ La API Wake Lock exige HTTPS; se usa un vídeo silencioso de 2 KB en bucle como alternativa. Si el navegador lo bloquea, ajusta el tiempo de pantalla del móvil. |
| Vibración al pulsar | ✅ (desactivable en Ajustes). |
| Nombre `.local` | ⚠️ Depende de la versión de Android y del navegador. Usa la IP si no funciona. |
| Android antiguos | ✅ El código se compila para Chrome 61+ (Android 5+ con WebView actualizado). |

## iPhone e iPad (Safari, y Chrome/Edge para iOS, que usan el motor de Safari)

| Función | Estado |
|---|---|
| Añadir a pantalla de inicio | ✅ Safari › Compartir › Añadir a pantalla de inicio. Se abre a pantalla completa sin barras. ⚠️ El icono tiene su propio almacenamiento: hay que vincularlo una vez más desde el icono. |
| Pantalla completa | ❌ iPhone no admite la Fullscreen API en páginas web. ✅ Alternativa: añadir a la pantalla de inicio. iPad: limitada. |
| Mantener pantalla encendida | ⚠️ Wake Lock requiere HTTPS. Se intenta con un vídeo silencioso; si no funciona: Ajustes › Pantalla y brillo › Bloqueo automático › Nunca. |
| Vibración | ❌ Safari no admite la API de vibración. |
| Nombre `.local` | ✅ iOS resuelve nombres mDNS (`mi-pc.local`) de forma nativa. Recomendado: no cambia aunque cambie la IP. |
| Versiones | iOS/iPadOS 12 o posterior (el código se compila para Safari 12). |

## Windows (PC)

| Función | Estado |
|---|---|
| Windows 10/11 64 bits | ✅ |
| Smart App Control activado | ✅ Solo se ejecutan binarios oficiales firmados (`node.exe` de OpenJS Foundation, `powershell.exe`, `conhost.exe`, `msedge.exe`). Verificado en un Windows 11 con SAC en modo de aplicación. |
| Permisos de administrador | No necesarios. Solo se piden (UAC) si eliges crear la regla de firewall. |
| Teclas en programas «como administrador» | ❌ Windows (UIPI) impide que una app normal envíe pulsaciones a ventanas elevadas. |
| Red marcada como «Pública» | ⚠️ Windows bloquea conexiones entrantes. Cambia la red a «Privada»; el diagnóstico lo detecta. |
| Varias redes (VPN, Hyper-V, WSL) | ✅ Se detectan y priorizan los adaptadores físicos; puedes elegir la IP en Ajustes. |
| Sin Internet | ✅ Todo funciona en la red local; no se contacta con ningún servidor externo. |

## Pruebas en dispositivos físicos

Las pruebas automatizadas y manuales de esta versión se ejecutaron en el PC de desarrollo (Windows 11, SAC activo) y con un navegador de escritorio simulando el móvil. **Falta verificar en dispositivos físicos Android, iPhone e iPad** (ver `INFORME_PRUEBAS.md`).
