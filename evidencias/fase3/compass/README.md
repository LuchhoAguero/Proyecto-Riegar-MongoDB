# Fase 3 — Evidencias directas de MongoDB Compass

Estas imágenes son capturas de la ventana real de MongoDB Compass **1.53.0**.
Las operaciones se ejecutaron en su consola integrada, sobre MongoDB **8.3.7**.
No son imágenes del visor HTML ni reconstrucciones de una consola.

La prueba de resiliencia se identifica con `run = 6ad75d75190f137183924a73`.
Las transacciones y los controles de permisos son pruebas separadas del mismo
laboratorio. Sus horas y resultados quedan en sus respectivos JSON.

## Qué se ejecutó en cada lugar

| Lugar | Actividad |
| --- | --- |
| Consola de Compass, cuenta Aplicación | Transacción exitosa, rollback, controles de permisos y escritor continuo |
| Consola de Compass, cuenta Administrador | Estado inicial/final, lectura del voto del árbitro desde su log y consulta final de documentos |
| Interfaz de conexión de Compass | Rechazo de conexión anónima con `Command buildInfo requires authentication` |
| PowerShell externo | Terminación forzada del PID del primario y reinicio automático, sin tocar 27017 |
| Mongosh externo, conexiones independientes | Barrera de replicación y comprobación de los IDs en primario y secundario |

Compass rechazó el acceso anónimo antes de habilitar su consola; no se afirma
haber ejecutado consultas en una consola anónima inexistente. La consulta anónima
sobre colecciones se comprobó además externamente y obtuvo código **13**.

## 1. Estado inicial y caída real

Estado inicial: `localhost:27117` PRIMARY, `localhost:27118` SECONDARY y
`localhost:27119` ARBITER, los tres disponibles; término **6**.

![Estado inicial real](01-replica-set-inicial.jpg)

El proceso primario se terminó a las **2026-10-20T12:24:24.5301403Z**. El escritor de Compass
continuó activo y registró **4** interrupciones de selección
durante la elección. La imagen contiene el comando que inicia la corrida y sus
primeras confirmaciones/interrupciones. Las líneas de una corrida de preparación
anterior que aún aparecen arriba pertenecen a otro ID y no integran estos totales.

![Interrupciones durante la elección](02a-failover-interrupcion.jpg)

El nuevo primario fue `localhost:27118`. Se confirmaron **36**
inserciones entre la terminación y el reinicio del nodo original, usando `w:1,j:true`.
El reinicio se inició a las **2026-10-20T12:24:59.9139689Z**. La captura siguiente conserva
entradas de ese intervalo junto con entradas posteriores: las horas del escritor
permiten distinguirlas; no se atribuye a toda la pantalla un único instante previo
al reinicio.

![Continuidad en el nuevo primario](02b-failover-nuevo-primario.jpg)

Fuentes: [control del proceso](control-caida.json), [escritor completo](escritor.json)
y [estado previo a la barrera](failover-antes.json).

## 2. Voto del árbitro y recuperación

El log real de `localhost:27119` registra a las **2026-10-20T09:24:35.240-03:00**:
`dryRun: false`, término **7**, `candidateIndex: 1`, `voteGranted: true`.
El candidato obtiene mayoría con su propio voto y el del árbitro; el árbitro no
almacena datos ni promueve unilateralmente al secundario.

![Voto efectivo leído en Compass](08-voto-arbitro.jpg)

Tras reiniciar el nodo original, 27117 quedó SECONDARY, 27118 PRIMARY y 27119
ARBITER; los tres disponibles, término **7**.

![Replica Set recuperado](07-replica-set-recuperado.jpg)

Fuentes: [voto](voto-arbitro.json), [estado inicial](estado-inicial.json) y
[estado final](estado-final.json).

## 3. Transacciones con riegar_app: 2/2 escenarios aprobados

| Escenario | Control | Contador antes → después | Eventos antes → después | Verificación |
| --- | --- | --- | --- | --- |
| Éxito | commitTransaction() | 16 → 17 | 2 → 3 | Evento nuevo existente; PASS |
| Fallo después de ambas escrituras | abortTransaction() | 17 → 17 | 3 → 3 | Finca completa idéntica e ID abortado ausente; PASS |

![Commit ejecutado en Compass](03-transaccion-commit.jpg)

![Rollback ejecutado en Compass](04-transaccion-rollback.jpg)

Los valores reflejan el estado real del laboratorio tras pruebas anteriores.
No se reinicializaron datos para aparentar una primera ejecución. La cuenta de
aplicación tiene `readWrite` únicamente en `riegar_db`; ambas escrituras usan la
misma sesión, lectura `snapshot`, commit con mayoría y journal.

Fuentes: [commit](transaccion-commit.json) y [rollback](transaccion-rollback.json).

## 4. Seguridad y privilegios mínimos

La consola de aplicación comprobó:

- **PASS:** lectura autorizada en riegar_db.
- **PASS:** lectura de admin.system.users; código 13.
- **PASS:** escritura fuera de riegar_db; código 13.
- **PASS:** administracion de usuarios; código 13.

![Lectura propia permitida y tres accesos rechazados](05-seguridad-aplicacion.jpg)

La conexión sin credenciales fue rechazada por Compass durante `buildInfo`:

![Acceso anónimo rechazado](06-seguridad-anonimo.jpg)

Fuentes: [pruebas de aplicación](seguridad-aplicacion.json),
[mensaje observado en Compass](seguridad-anonimo-compass.json) y
[recomprobación independiente](verificacion.json).

## 5. Reconciliación y preservación de la Fase 2

- **84** inserciones confirmadas por el escritor.
- **84** conservadas en el primario y **84**
  en el secundario, verificados con conexiones independientes.
- **36** confirmadas mientras el nodo original estaba detenido.
- Los **4** IDs interrumpidos se consultaron; ninguno había persistido.
  No se repitieron automáticamente.
- La consulta final desde Compass volvió a contar **84** documentos confirmados.
- La instancia original 27017 mantuvo 10 fincas, 10 usuarios y el contador de
  FIN002 en 15. El laboratorio separado dejó FIN002 en 17 tras la transacción.

![Consulta final en Compass](09-reconciliacion.jpg)

La lectura del secundario fue externa y se etiqueta explícitamente como
`secundarioVerificadoExternamente` en la consola final. Fuentes:
[reconciliación de Compass](reconciliacion-compass.json) y
[verificación de ambos nodos](verificacion.json).

## Alcance

Esta corrida se conserva como evidencia historica anterior a la incorporacion
del sembrado de diez riegos. Sus contadores y totales describen esa ejecucion;
una copia actual comienza con diez eventos historicos. Se verifica el incremento
relativo y la ausencia de cambios ante rollback, no un total fijo entre corridas.

Se demuestra tolerancia a la caída de un proceso, no a la pérdida del equipo.
El árbitro no confirma almacenamiento; la continuidad durante la caída utiliza
w:1 y no promete la durabilidad de una mayoría. No se declara inmunidad absoluta,
ni se implementan TLS o backups. Las imágenes originales se conservan sin retoques;
el [manifiesto de capturas](capturas.json) registra sus hashes.

Guía para repetir: [COMPASS_FASE3.md](../../../docs/COMPASS_FASE3.md).
Los [registros externos complementarios](../RESULTADOS.md) se conservan como
texto y pertenecen a otra corrida. Sus totales no se suman con esta demostración.
