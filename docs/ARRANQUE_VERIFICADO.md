# Prueba de puesta en marcha desde cero

## Qué se probó

Se exportaron los archivos públicos de la versión local candidata a entrega a
otra carpeta, sin `.git`, `.local`, credenciales, keyFile ni datos previos.
No se afirma que se haya clonado desde GitHub una versión todavía no publicada.
Se conservaron las versiones instaladas de MongoDB y Mongosh en Windows.

El laboratorio habitual se detuvo mediante su propio orquestador. En la copia
limpia se ejecutaron los pasos del README para generar configuraciones, crear
usuarios y cargar datos, usando los mismos puertos locales 27117–27119. Las
contraseñas y la clave compartida se generaron nuevamente dentro de esa copia.

## Resultado: PASS

| Comprobación | Resultado |
| --- | --- |
| Arranque sin archivos privados previos | Primario, secundario y árbitro disponibles |
| Sembrado | 10 fincas, 10 usuarios y 10 riegos históricos |
| Tipos y referencias | 10 fechas BSON; referencias a fincas válidas |
| Repetición de `Iniciar` | Sin duplicar las semillas |
| Consultas integradas con `riegar_app` | 8/8 aprobadas; sin cambios residuales |
| Failover | 93 confirmadas conservadas en ambos nodos; 12 durante la caída |
| Interrupciones | 3 reconciliadas por ID, ninguna persistida |
| Transacciones | Commit: contador 14 → 15 y eventos 10 → 11; rollback: ambos sin cambios |
| Seguridad | 12/12 comprobaciones aprobadas |
| Fin de la prueba | Copia de prueba detenida; laboratorio habitual restaurado |

Es una ejecución **externa con PowerShell y Mongosh**, separada de las capturas
históricas de Compass. Las ocho consultas reutilizan el mismo código mediante
[comprobar-arranque.js](../scripts/final/comprobar-arranque.js); esta prueba no
produce capturas de una interfaz. Los identificadores de corrida se conservan
en los JSON y los totales no se suman entre demostraciones.

## Comandos principales

En una copia nueva, con los puertos libres y desde su propia raíz:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Preparar
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Iniciar
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Iniciar
$env:RIEGAR_PROJECT_ROOT = (Get-Location).Path
mongosh --nodb --quiet --file scripts/final/comprobar-arranque.js
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Todo
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Detener
```

`comprobar-arranque.js` exige diez documentos por colección de negocio, por lo
que se ejecuta antes de las transacciones sobre la copia limpia. No es una
herramienta para reiniciar datos del laboratorio habitual. `Todo` vuelve a
inicializar de forma idempotente y ejecuta failover, transacciones y seguridad.
Los comandos generan nuevas evidencias externas; para conservar una corrida
anterior, guardarla en una carpeta separada antes de repetirlos.

## Registros

- [Resumen y hashes del código probado](../evidencias/final/arranque-limpio/resumen.json).
- [Sembrado e inicialización](../evidencias/final/arranque-limpio/inicializacion.json).
- [Aceptación de las ocho consultas](../evidencias/final/arranque-limpio/aceptacion.json).
- [Resultados individuales de consultas](../evidencias/final/arranque-limpio/consultas/).
- [Failover y reconciliación](../evidencias/final/arranque-limpio/failover-resumen.json).
- [Votos reales del motor](../evidencias/final/arranque-limpio/failover-votos.json).
- [Transacciones](../evidencias/final/arranque-limpio/transacciones.json).
- [Seguridad](../evidencias/final/arranque-limpio/seguridad.json).
- [Restauración del laboratorio habitual](../evidencias/final/arranque-limpio/restauracion-laboratorio.json).

El laboratorio habitual conserva sus diez fincas, diez usuarios y tres eventos
previos; se agregaron las diez semillas históricas sin cambiar el contador de
FIN002, que permanece en 17. La instancia original 27017 se consultó solo en
lectura y conservó la referencia de diez fincas, diez usuarios y contador 15.

## Alcance de esta verificación

Se comprobó una carpeta limpia en esta computadora con los motores ya instalados.
No se certifica otro sistema operativo ni una instalación de MongoDB desde cero.
La prueba valida procesos locales, no pérdida de la máquina completa. Una vez
publicados los cambios, corresponde comprobar el enlace público de GitHub y
usar esa versión actualizada durante la defensa.
