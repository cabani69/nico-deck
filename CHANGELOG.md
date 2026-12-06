# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado [SemVer](https://semver.org/lang/es/).

## [1.0.0] - 2026-12-06

Primera versión pública.

### Añadido
- Panel de escritorio (Edge en modo aplicación) con editor visual: perfiles, páginas, carpetas, cuadrícula configurable, arrastrar y soltar, duplicar, mover entre páginas, iconos integrados, emojis, imágenes propias e iconos de aplicaciones instaladas, colores y vista previa del móvil en tiempo real.
- Interfaz web para móvil y tablet (Android, iPhone, iPad): orientación horizontal/vertical con cuadrícula adaptable, páginas por deslizamiento, carpetas, cambio de perfil, confirmación para acciones peligrosas, indicador de conexión, reconexión automática, pantalla completa (donde el navegador lo permite) y opción de mantener la pantalla encendida.
- Acciones: aplicaciones instaladas (Win32 y Microsoft Store), programas con argumentos, archivos, carpetas, accesos directos, webs y enlaces de apps; atajos, secuencias de teclas y escritura de texto Unicode; multimedia y volumen exacto; bloquear, suspender, apagar, reiniciar, mostrar escritorio, capturas, recorte, administrador de tareas, configuración, cambio de ventana; macros con esperas; OBS Studio (opcional, obs-websocket v5).
- Vinculación sin cámara con código de 6 dígitos (caducidad 5 min, un solo uso, bloqueo por intentos), aprobación en el PC, QR opcional, dirección IP y nombre `.local`.
- Seguridad: tokens de 256 bits guardados como hash, revocación inmediata, restricción a red local, protección CSRF/DNS rebinding/WebSocket entre sitios, CSP, limitación de solicitudes, validación estricta de todos los mensajes, contraseñas cifradas con DPAPI.
- Perfiles predefinidos General, Gaming, Productividad y Streaming.
- Bandeja del sistema, inicio automático, copias de seguridad automáticas y manuales, exportar/importar configuración y perfiles, diagnóstico de conexión y configuración del firewall con autorización del usuario.
- Instalador gráfico sin permisos de administrador, desinstalador (Configuración › Aplicaciones), accesos directos con logotipo. Compatible con Smart App Control: solo binarios oficiales firmados.
