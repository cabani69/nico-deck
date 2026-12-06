# Manual de usuario de Nico Deck

## 1. Instalar

1. Descarga `NicoDeck-v1.0.0-Windows.zip`.
2. Haz clic derecho en el ZIP › **Extraer todo…** › **Extraer**.
3. En la carpeta extraída, doble clic en **Instalar Nico Deck**.
   - Si aparece «¿Desea ejecutar este archivo?» (el archivo viene de Internet y no está firmado), pulsa **Ejecutar**.
   - Se abre una pequeña ventana negra de texto: es normal; deja que el asistente termine.
4. En el asistente pulsa **Siguiente**, elige las opciones y pulsa **Instalar**:
   - **Acceso directo en el escritorio.**
   - **Iniciar con Windows**: Nico Deck arranca en segundo plano para que el móvil siempre pueda conectarse.
   - **Permitir conexiones en el firewall**: Windows mostrará un aviso de administrador. Si lo aceptas, se crea una regla que solo admite redes **privadas** y tu red local.
5. Al terminar se abre Nico Deck. Ya puedes borrar el ZIP y la carpeta extraída.

No necesitas instalar Node.js, Python ni nada más: Nico Deck lo incluye todo. Tampoco necesitas permisos de administrador.

### Si Windows muestra el aviso del firewall

La primera vez que Nico Deck se ejecuta, Windows puede preguntar si permites que **Node.js JavaScript Runtime** se comunique en redes. Marca **Redes privadas** y pulsa **Permitir**. Nico Deck usa el motor oficial de Node.js; por eso aparece ese nombre.

## 2. Vincular el móvil o tablet (sin cámara)

1. Conecta el móvil a la **misma red Wi-Fi** que el PC.
2. En Nico Deck pulsa **Vincular dispositivo**.
3. En el navegador del móvil (Chrome, Safari, Edge, Samsung Internet…) escribe en la barra de direcciones la dirección que aparece, por ejemplo `192.168.1.50:39001`.
   - También puedes usar la del nombre del equipo (`mi-pc.local:39001`): no cambia aunque cambie la IP. Funciona en iPhone/iPad y en muchos Android recientes.
4. Escribe un nombre para el dispositivo y el **código de 6 números** que se ve en el PC.
5. En el PC aparece la solicitud: pulsa **Permitir**.
6. ¡Listo! El móvil muestra tus botones.

El código caduca a los 5 minutos y se renueva solo. Tras 5 intentos fallidos, ese móvil queda bloqueado 10 minutos. El **código QR es opcional** (botón «Mostrar código QR»): solo evita escribir la dirección.

### Añadir Nico Deck a la pantalla de inicio

- **Android**: menú ⋮ del navegador › **Añadir a pantalla de inicio** (o «Instalar aplicación»).
- **iPhone/iPad**: abre la página en **Safari** › botón Compartir › **Añadir a pantalla de inicio**. Al abrir desde el icono se verá a pantalla completa. La primera vez tendrás que volver a introducir un código, porque iOS guarda los datos del icono por separado de Safari.

No hace falta App Store ni Google Play.

### Si cambia la IP del ordenador

El móvil mostrará «Reconectando…» y, al cabo de unos segundos, el enlace **«¿Ha cambiado la dirección?»**. Escribe la nueva dirección que aparece en Nico Deck (pantalla «Vincular dispositivo») y vuelve a introducir el código. Para evitarlo:
- usa la dirección `nombre-del-pc.local:39001` si tu móvil la admite, o
- reserva una IP fija para el PC en tu router (opción «reserva DHCP»).

## 3. Usar el panel en el móvil

- **Pulsa** un botón para ejecutar su acción. Un borde verde indica que se ejecutó; uno rojo, un error (con un mensaje arriba).
- **Desliza** a izquierda/derecha para cambiar de página, o toca los puntos de arriba.
- Toca el **nombre del perfil** (arriba a la izquierda) para cambiar de perfil.
- Los botones con un **punto amarillo** piden confirmación (apagar, reiniciar, suspender…). Los de **punto blanco** son carpetas.
- **Menú** (icono de cuadrícula, arriba a la derecha): pantalla completa, mantener la pantalla encendida, añadir a inicio, dirección del PC, desvincular.
- Gira el móvil: la cuadrícula se adapta a horizontal o vertical.
- El **punto verde** de arriba indica que hay conexión. Si se pierde, se reconecta solo.

## 4. Crear y editar botones (en el PC)

En **Botones**:

- Haz clic en un **hueco vacío** y luego en «Crear botón aquí» (o doble clic en el hueco).
- Haz clic en un botón para editarlo en el panel derecho: nombre, icono, colores, acción y confirmación.
- **Arrastra** los botones para reordenarlos o suéltalos sobre la pestaña de otra página para moverlos allí.
- **Supr** elimina el botón seleccionado; **Ctrl+D** lo duplica.
- **Probar en el PC** ejecuta la acción al momento, sin el móvil.
- Los cambios se guardan solos y llegan al móvil al instante.

### Tipos de acción

| Acción | Para qué sirve |
|---|---|
| Abrir aplicación instalada | Elige de la lista de apps del menú Inicio (incluidas las de Microsoft Store). Usa su icono automáticamente. |
| Abrir programa, archivo o carpeta | Elige con «Examinar…». Admite argumentos. Sirve para juegos (`.exe` o acceso directo). |
| Abrir página web o enlace | `https://…`, `steam://…`, `discord://`, `spotify:`, `ms-settings:`… |
| Atajo de teclado | Pulsa el recuadro y teclea la combinación, o elígela con las casillas (para Win, etc.). |
| Secuencia de teclas | Varias combinaciones seguidas con una pausa configurable. |
| Escribir texto | Escribe un texto (con acentos y emojis) en la ventana activa; opcionalmente pulsa Intro. |
| Control multimedia | Reproducir/pausar, siguiente, anterior, detener, subir/bajar volumen, silenciar. Funciona con Spotify, navegadores y la mayoría de reproductores. |
| Fijar volumen | Pone el volumen del sistema a un porcentaje exacto. |
| Acción del sistema | Bloquear, suspender, apagar, reiniciar, mostrar escritorio, captura (se guarda en Imágenes › Nico Deck), recorte, administrador de tareas, configuración, cambiar de ventana, vista de tareas, explorador. |
| Macro | Lista de pasos (cualquiera de las acciones anteriores y esperas). Reordena con las flechas. |
| Abrir carpeta de botones | Crea un submenú. Haz doble clic en el botón para editar su contenido. |
| Navegar | Página siguiente/anterior, atrás o cambiar de perfil. |
| OBS Studio | Cambiar escena, grabar, emitir, silenciar una fuente… (activa la integración en Ajustes). |

### Perfiles, páginas y cuadrícula

- Columna izquierda: crea, renombra (doble clic), duplica, exporta, importa o elimina perfiles. «Usar al inicio» marca el perfil que abre el móvil por defecto.
- Pestañas de arriba: páginas del perfil (+ para añadir, doble clic para renombrar, flechas para reordenar).
- «filas × columnas»: tamaño de la cuadrícula. Si la reduces, los botones que no caben pasan a páginas nuevas; no se pierde nada.

## 5. Dispositivos

En **Dispositivos** verás los móviles vinculados, si están conectados y cuándo se usaron por última vez. **Revocar** desconecta al momento y obliga a vincular de nuevo.

## 6. Ajustes

- **Iniciar con Windows**.
- **Dirección IP** a mostrar (si el PC tiene varias redes) y **puerto**.
- **Diagnosticar conexión**: revisa red, tipo de red de Windows (privada/pública), firewall, servidor y módulo de control.
- **Configurar firewall**: crea la regla (Windows pide permiso de administrador).
- **Copias de seguridad**: exportar/importar, crear copia, restaurar una copia anterior, restablecer los perfiles predefinidos.
- **OBS Studio**: activar, equipo/puerto y contraseña (se guarda cifrada).
- **Salir de Nico Deck**.

Cerrar la ventana **no** cierra Nico Deck: sigue en la bandeja del sistema (icono junto al reloj). Clic en el icono para abrir el panel; clic derecho para el menú (vincular, inicio con Windows, salir).

## 7. Solución de problemas

| Problema | Solución |
|---|---|
| El móvil no abre la dirección | Comprueba que está en la misma Wi-Fi (no en datos móviles ni en una red de invitados). Usa **Diagnosticar conexión**. |
| «Red pública» en el diagnóstico | Windows bloquea conexiones entrantes en redes públicas: Configuración › Red e Internet › tu red › **Red privada**. |
| Sigue sin conectar | Pulsa **Configurar firewall** y acepta el aviso, o acepta el aviso de «Node.js» en redes privadas. |
| Código incorrecto | Escribe el código que se ve **ahora** en el PC (caduca a los 5 minutos). |
| «Demasiados intentos» | Espera 10 minutos o vincula desde otro dispositivo. |
| Un atajo no funciona en un programa | Windows no permite enviar teclas a programas abiertos **como administrador** desde una app normal. |
| La pantalla del móvil se apaga | Menú › Mantener pantalla encendida. Si el navegador no lo permite, sube el tiempo de bloqueo en los ajustes del móvil. |
| El botón de una app dice «No se encontró» | La app no está instalada: edita el botón y elige otra. |

## 8. Desinstalar

Menú Inicio › Nico Deck › **Desinstalar Nico Deck**, o Configuración › Aplicaciones › Aplicaciones instaladas › Nico Deck › Desinstalar. Puedes conservar tu configuración para una futura reinstalación.

La regla de firewall (si la creaste) se conserva porque borrarla requiere permisos de administrador; puedes eliminarla en «Firewall de Windows Defender con seguridad avanzada › Reglas de entrada › Nico Deck».
