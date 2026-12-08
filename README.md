<p align="center"><img src="assets/logo.svg" width="96" alt="Nico Deck"></p>

<h1 align="center">Nico Deck</h1>
<p align="center"><b>Convierte tu móvil o tablet en un panel táctil de accesos rápidos para Windows.</b><br>
Android · iPhone · iPad · sin cámara · sin cuentas · sin apps · sin Internet · sin suscripciones</p>

---

Nico Deck es una aplicación para Windows 10/11 que muestra en el navegador de tu móvil una cuadrícula de botones totalmente personalizables: abrir programas y juegos, atajos de teclado, control multimedia (Spotify y otros), volumen, bloquear o apagar el PC, macros de varios pasos y, opcionalmente, OBS Studio. Todo funciona en tu red local, sin servidores externos.

> **Última versión: 1.1.0** — [Descargar NicoDeck-v1.1.0-Windows.zip](https://github.com/cabani69/nico-deck/releases/latest/download/NicoDeck-v1.1.0-Windows.zip) · [Novedades](https://github.com/cabani69/nico-deck/releases/latest)

## Características

- **Editor visual** de botones con arrastrar y soltar, iconos, emojis, imágenes propias e iconos de las apps instaladas.
- **Perfiles, páginas y carpetas** (submenús), cuadrícula de 1×1 a 8×10 y vista previa del móvil en tiempo real.
- **Acciones reales**: aplicaciones instaladas (incluidas las de la Microsoft Store), programas, archivos, carpetas, webs y enlaces (`steam://`, `discord://`…), atajos, secuencias de teclas, escritura de texto, multimedia, volumen exacto, bloquear, suspender, apagar/reiniciar (con confirmación), capturas, administrador de tareas…
- **Macros** sin programar: encadena acciones con esperas y reordénalas.
- **Vinculación sin cámara**: escribe la dirección del PC y un código de 6 dígitos. El QR es opcional.
- **Seguro por diseño**: aprobación de cada dispositivo en el PC, tokens revocables, solo red local, sin acceso a comandos libres.
- **Sincronización instantánea** con varios móviles a la vez y reconexión automática.
- **Bandeja del sistema**, inicio con Windows, copias de seguridad, exportar/importar.
- **Compatible con Smart App Control**: solo usa binarios oficiales firmados (Node.js, PowerShell, Edge).

## Instalación (usuarios)

1. Descarga `NicoDeck-v1.1.0-Windows.zip` desde [Releases](../../releases/latest).
2. Clic derecho › **Extraer todo…** y, en la carpeta extraída, doble clic en **Instalar Nico Deck**.
3. Sigue el asistente. No necesitas permisos de administrador ni instalar nada más.
4. En Nico Deck pulsa **Vincular dispositivo** y sigue los pasos en tu móvil.

Guía completa: [docs/MANUAL_USUARIO.md](docs/MANUAL_USUARIO.md).

> **Aviso de Windows:** el paquete no está firmado con un certificado de firma de código (es de pago). Al abrir el instalador descargado, Windows puede preguntar «¿Desea ejecutar este archivo?»: pulsa **Ejecutar**. El único ejecutable incluido es el `node.exe` oficial de Node.js, firmado por OpenJS Foundation, por lo que **funciona aunque Smart App Control esté activado**. Puedes comprobar la integridad del ZIP con el hash SHA-256 publicado junto a cada versión.

## Versión gratuita y Nico Deck Pro

| | Gratis | Pro |
|---|---|---|
| Perfiles | 4 | Ilimitados |
| Páginas por perfil | 3 | Ilimitadas |
| Dispositivos vinculados | 1 | Ilimitados |
| Pasos por macro | 5 | 50 |
| OBS Studio | — | ✓ |

La versión gratuita no caduca y cubre el uso habitual. Pro se activa con una clave en **Ajustes › Nico Deck Pro** (funciona sin Internet y sin cuentas).

## Comprar Nico Deck Pro

El pago se realiza por **Revolut**. Muy pronto encontrarás aquí el enlace de pago y el precio.

Cómo funciona:
1. Pagas con el enlace de Revolut indicando en el concepto tu correo electrónico.
2. Recibes por correo tu clave de licencia (empieza por `NDPRO-`).
3. En Nico Deck: **Ajustes › Nico Deck Pro**, pegas la clave y pulsas **Activar Pro**.

## Requisitos

| | |
|---|---|
| PC | Windows 10 u 11 de 64 bits, con Microsoft Edge (viene con Windows) |
| Móvil/tablet | Android 7+ con Chrome/Edge/Samsung Internet/Firefox, o iPhone/iPad con iOS 12+ (Safari) |
| Red | PC y móvil en la misma red local (Wi-Fi o cable). No hace falta Internet ni abrir puertos del router |

Limitaciones reales por plataforma: [docs/COMPATIBILIDAD.md](docs/COMPATIBILIDAD.md).

## Código fuente

El código de este repositorio corresponde a la **versión 1.0.0** (licencia MIT). A partir de la 1.1.0, Nico Deck se distribuye solo como programa compilado y su código es propietario.

## Desarrollo

```bash
npm install
npm run build        # iconos, verificación del helper C#, proceso principal, panel y móvil
npm run dev          # ejecuta dist/app/main.js con tu Node local
npm test             # pruebas unitarias, de integración y del helper real de Windows
npm run dist         # typecheck + build + pruebas + ZIP distribuible en dist/release/
```

Arquitectura, seguridad y estructura del código: [docs/TECNICO.md](docs/TECNICO.md). Informe de pruebas: [docs/INFORME_PRUEBAS.md](docs/INFORME_PRUEBAS.md).

## Licencia

[MIT](LICENSE). Incluye Node.js (MIT) e iconos [Lucide](https://lucide.dev) (ISC). Nico Deck es un proyecto independiente y no está afiliado a Elgato ni a Corsair.
