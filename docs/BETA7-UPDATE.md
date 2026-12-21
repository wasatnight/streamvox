# Actualizar y recuperar StreamVox en Windows

Este procedimiento usa el instalador personal beta.7 validado y un respaldo hecho desde beta.6 con la misma cuenta de Windows. No se necesita cambiar las rutas de modelos en C:, D: o E:.

## Comprobar el respaldo

En `E:\StreamVox\backups\pre-beta7-2026-12-08-b` abre `control\snapshot.json` y comprueba que `verified` sea `true`. El manifiesto `control\files.sha256` coteja archivos de datos y programas con sus originales. `control\control.sha256` coteja los instaladores, el inventario de rutas y otros metadatos. Conserva esa carpeta privada. Contiene voces, perfiles de navegador y de OBS. Las variables persistentes de StreamVox que se encontraron se guardaron cifradas con DPAPI para la misma cuenta y equipo.

El respaldo contiene la instalación de beta.6, los datos personales de D:, los modelos y entornos de voz seleccionados de E: y los perfiles y escenas de OBS. En este equipo, `%LOCALAPPDATA%\StreamVox` es un enlace a `D:\Development\StreamVox\app-data`. Se copiaron los datos reales a `streamvox-personal-data`, con el enlace documentado en `control\path-layout.json`. La caché reproducible de uv queda en su ruta original. El respaldo sí contiene los runtimes instalados. Las rutas de recuperación quedan en `control\copies.json`. Si cambias una voz, un perfil o una conexión después de la fecha del respaldo, toma otra instantánea antes de instalar.

Puedes volver a validar el respaldo. Según el tamaño de los modelos, el cálculo completo puede tardar varios minutos.

```powershell
$backup = 'E:\StreamVox\backups\pre-beta7-2026-12-08-b'
foreach ($manifest in 'files.sha256', 'control.sha256') {
    foreach ($line in Get-Content -LiteralPath (Join-Path $backup "control\$manifest")) {
        if ($line -notmatch '^(?<hash>[0-9a-f]{64}) \*(?<path>.+)$') {
            throw "Entrada inválida en $manifest"
        }
        $expected = $Matches.hash
        $file = Join-Path $backup $Matches.path
        if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $expected) {
            throw "El SHA-256 difiere en $file"
        }
    }
}
'Respaldo verificado'
```

## Instalar beta.7 cuando se autorice

1. Cierra StreamVox beta.6, cualquier copia de prueba y el backend de desarrollo que use 4783. Guarda tu sesión de OBS. Usa la misma cuenta de Windows.
2. Comprueba el SHA-256 de `StreamVox-0.2.0-beta.7-Windows-x64-Setup.exe`. La candidata validada tiene SHA-256 `6420bfe83894037832a4a6f6be3fbd377e3d5d173c26e4ae2650dbf744576200`. En el respaldo está en `control`, junto con su archivo `.sha256`.
3. Ejecuta el instalador sobre la instalación actual, en `%LOCALAPPDATA%\Programs\StreamVox`. El asistente conserva su identificador por usuario y reemplaza los archivos de programa. La carpeta de datos y el perfil WebView2 se encuentran fuera del programa.
4. Abre StreamVox desde Inicio. Comprueba idioma, moderación, nivel de salida, perfil de directo, voces descargadas, Voice Lab y enlace de la fuente de OBS. El runtime y los modelos que conservan sus verificaciones se reutilizan desde sus ubicaciones actuales.
5. Verifica Twitch, Kick y TikTok LIVE antes de un directo. El ID y las preferencias guardadas pueden conservarse, y el enlace de OBS se restaura con su archivo local. Los tokens de sesión de Twitch de esta versión estaban en memoria y el cliente vuelve a autorizar al reiniciar. Los conectores pueden exigir reconexión por caducidad o por los términos del proveedor. La actualización de StreamVox conserva las instalaciones de OBS y TikFinity.

## Regresar a beta.6

Se ensayó el cambio de beta.7 a beta.6 con instaladores de QA, un directorio en E: y un identificador de registro propio. El SHA-256 del ejecutable recuperado coincidió con beta.6. La prueba no restauró datos personales sobre la instalación existente.

1. Cierra StreamVox y su backend. Guarda `desktop-startup.log` y `launcher.log` si el motivo es un fallo de arranque.
2. Si beta.7 ya guardó cambios, guarda una copia aparte del contenido actual de `D:\Development\StreamVox\app-data`. Conserva el enlace que apunta a esa ruta desde C:. Una instantánea anterior restaura configuraciones de su fecha y conviene mantener ambas para poder revisarlas.
3. Verifica y ejecuta el instalador original `control\StreamVox-0.2.0-beta.6-Windows-x64-Setup.exe` del respaldo, con SHA-256 `779aea34f79fb2fbf347415dbe593fae900da2c9e90d67ae08557361ea854538`, sobre la misma carpeta de programa. Comprueba en las propiedades de `StreamVox.exe` que la versión sea 0.2.0-beta.6.
4. Si necesitas revertir los datos, restaura `streamvox-personal-data` del respaldo en el destino real de D: antes de abrir. Para recuperar WebView2, archiva la carpeta actual y copia la del respaldo como una unidad con la app cerrada. La copia debe quedar en el mismo lugar y usarse con la misma cuenta. Si un origen de E: requiere recuperación, localiza su copia en `control\copies.json`. Conserva los enlaces y restaura el destino correspondiente cuando proceda. Los datos de OBS tienen copia separada. Restaura un archivo de OBS solo si hace falta y con OBS cerrado.
5. Abre beta.6 y comprueba el simulador, las voces, los perfiles y la fuente OBS. Conecta de nuevo las sesiones que lo requieran. La exportación `control\install-beta6.reg` se conserva como referencia del registro original. El instalador gestiona el registro al reinstalar.
