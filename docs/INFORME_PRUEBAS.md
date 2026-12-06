# Informe de pruebas — Nico Deck 1.0.0

Entorno: Windows 11 Home 10.0.26200 x64, **Smart App Control activado (modo de aplicación)**, Defender y SmartScreen activos, Node.js 24.20.0, Edge, Chrome. Fecha: 2026-12-06.

Leyenda: ✅ ejecutada y superada · ⚠️ parcial (ver nota) · ⏳ pendiente de verificación manual en otro equipo/dispositivo.

## 1. Pruebas automatizadas (`npm test`)

**7 archivos, 106 pruebas, 106 superadas.**

| Archivo | Qué cubre |
|---|---|
| `schema.test.ts` | Validación estricta de configuración; bloqueo de URLs peligrosas, rutas relativas y caracteres de control; teclas en lista blanca; AppID; límites de macros; confirmación obligatoria de apagar/reiniciar/suspender (también en macros); protocolo del móvil; redimensionado de cuadrícula sin perder botones; duplicado de perfiles. |
| `pairing.test.ts` | Código de 6 dígitos, caducidad, un solo uso, entrega del token una vez y solo a la misma IP, rechazo, caducidad de solicitudes, bloqueo por IP tras 5 fallos y desbloqueo a los 10 min, regeneración tras 8 fallos globales; registro de dispositivos (solo hash, verificación, revocación). |
| `netsec.test.ts` | IPs privadas/públicas, cabecera Host (DNS rebinding), Origin (CSRF), limitador token-bucket. |
| `executor.test.ts` | Atajos → VK, multimedia, macros en orden con esperas, error de paso con parada, apagado/reinicio con argumentos fijos, acciones de sistema, texto Unicode + Intro, secuencias, citado de argumentos, revalidación, ejecución no concurrente, OBS desactivado. |
| `storage.test.ts` | Persistencia entre reinicios, escritura atómica, recuperación automática desde copia si el archivo está dañado, rotación, protección path traversal. |
| `server.integration.test.ts` | **Extremo a extremo** (servidor real HTTP + WebSocket, móvil simulado): interfaz servida con CSP; Host ajeno → 421; vinculación desde otro origen → 403; WebSocket desde otra web → 403; WS sin autenticar → cerrado sin datos; token inventado → rechazado; mensaje no permitido → cerrado; código incorrecto; **vinculación manual completa**; el móvil no recibe rutas/URLs; pulsación ejecuta la acción; apagar exige confirmación; botón inexistente; limitación de pulsaciones; **sincronización en vivo**; persistencia en disco; **dos móviles a la vez**; **reconexión** con el mismo token; **reconexión tras reiniciar el servidor**; **revocación** con desconexión inmediata; dispositivos guardados sin token en claro. |
| `helper.windows.test.ts` | Helper **real** (PowerShell + Add-Type con SAC activo): arranque, lectura de volumen (Core Audio), iconos de `.exe` y de apps de la Tienda, DPAPI ida y vuelta, captura de pantalla PNG, rechazo de órdenes desconocidas/teclas fuera de rango/volumen inválido, rechazo de inyección en el protocolo. |

## 2. Pruebas manuales ejecutadas en este PC

| Prueba | Resultado | Detalle |
|---|---|---|
| Compilación (`npm run build`, `typecheck`) | ✅ | Sin errores. Bundle móvil 38 KB (13,6 KB gzip) sin sintaxis posterior a ES2017. |
| Empaquetado (`npm run package`) | ✅ | ZIP 34 MB; Node oficial verificado por SHA-256 y firma Authenticode «OpenJS Foundation»; único binario del paquete. |
| Instalación con asistente gráfico desde ZIP marcado como descargado de Internet (MOTW), con SAC activo | ✅ | El `.cmd` y `node.exe` con MOTW se ejecutan; asistente completo; accesos directos (escritorio y menú Inicio) con logotipo; entrada en «Aplicaciones instaladas»; inicio automático. |
| Instalación en **entorno limpio** (PATH solo con carpetas de Windows: sin Node, Git ni Python del sistema) | ✅ | La app instalada arranca con su `node.exe` incluido; servidor responde por la IP de la LAN. |
| Actualización sobre una instalación en marcha | ✅ | Cierra la instancia anterior por la tubería con nombre, reemplaza archivos y conserva datos. |
| Inicio desde el acceso directo (sin ventana de consola) | ✅ | `conhost --headless`: sin ventanas visibles; helper y bandeja activos; abre el panel en Edge modo app. |
| Traer el panel al frente | ✅ | Orden `focus` del helper localiza y activa la ventana «Nico Deck». |
| Desinstalación (`QuietUninstallString --purge` y API del asistente) | ✅ | Sin restos: programa, datos, perfil del panel, registro, inicio automático, accesos directos, procesos y temporales. |
| Panel: editor, inspector, vista previa, vinculación, solicitud de aprobación | ✅ | Revisado con capturas en Chrome. Se detectó y corrigió un parpadeo infinito del *hover* que bloqueaba el repintado. |
| Vinculación manual sin cámara (navegador como móvil) | ✅ | Dirección + código 506 519 → solicitud en el PC → Permitir → panel cargado. |
| Apertura de programas | ✅ | Botón «Calculadora» desde el móvil → `CalculatorApp.exe` abierto. |
| Control de volumen real | ✅ | «Vol 25 %» → volumen del sistema 25 (restaurado a 100 después). |
| Confirmación de apagado | ✅ | Aparece la confirmación; se pulsó **Cancelar** (no se apagó el equipo). |
| Carpetas y botón Atrás | ✅ | |
| Sincronización en vivo | ✅ | Cambio de nombre/color de un botón → reflejado en el móvil sin recargar. |
| API del panel sin clave / desde otro origen | ✅ | 401 / 403. |
| Path traversal y Host malicioso contra el servidor LAN | ✅ | 404 / 421. |
| Funcionamiento sin Internet | ✅ (por diseño) | No hay ninguna llamada a servicios externos en tiempo de ejecución; todo el tráfico es PC ↔ LAN. No se desconectó físicamente la red de este PC. |

## 3. Pendiente de verificación manual

| Prueba | Motivo |
|---|---|
| ⏳ Móviles físicos Android, iPhone, iPad (rotación, pantalla completa, mantener pantalla encendida, añadir a inicio, `.local`) | No hay dispositivos físicos disponibles en esta sesión. La lógica de transposición y los fallbacks están implementados. |
| ⏳ Pulsaciones de teclado de extremo a extremo (atajos, texto, secuencias) | `SendInput` acepta los eventos (sin error), pero Windows impide dar el foco a una ventana de prueba desde un proceso en segundo plano, por lo que no se pudo verificar el texto recibido sin arriesgar escribir en otras aplicaciones. Probar manualmente con el Bloc de notas en primer plano. |
| ⏳ Teclas multimedia con Spotify | Requiere un reproductor abierto. Implementado con las teclas multimedia estándar de Windows (VK_MEDIA_*). |
| ⏳ Bloquear, suspender, apagar, reiniciar | No se ejecutaron para no interrumpir el equipo. Bloquear/suspender usan `LockWorkStation`/`SetSuspendState`; apagar/reiniciar, `shutdown.exe /s|/r /t 5`. |
| ⏳ Regla de firewall con UAC | El aviso de administrador debe aceptarlo una persona. |
| ⏳ Conexión desde otro dispositivo de la red | Requiere un segundo dispositivo (las pruebas usaron la IP de LAN desde el propio PC). |
| ⏳ Integración con OBS Studio | OBS no está instalado. Implementada sobre obs-websocket v5. |
| ⏳ Otro PC con Windows 10 | Solo se probó Windows 11. |
| ⏳ iOS: reproducción del vídeo de «pantalla encendida» | El MP4 se generó con H.264 Baseline; su comportamiento en Safari no se ha comprobado. |
