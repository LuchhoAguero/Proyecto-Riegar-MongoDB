# Proyecto RiegAR — Base de Datos 3

Este repositorio reúne las fases del proyecto MongoDB. La Fase 2 conserva su
modelo documental, sus datos y sus pruebas; la Fase 3 agrega un laboratorio
independiente de resiliencia, transacciones y seguridad.

| Etapa | Documentación | Código y datos | Evidencias |
| --- | --- | --- | --- |
| Fase 2: modelo e implementación | [Reporte de Fase 2](docs/FASE2.md) | `scripts/fincas.json`, `scripts/usuarios.json`, `scripts/consultas.js` | Capturas originales en `evidencias/` |
| Fase 3: laboratorio distribuido | [Guía de Fase 3](docs/FASE3.md) y [demostración en Compass](docs/COMPASS_FASE3.md) | [Scripts de Fase 3](scripts/fase3/), `scripts/laboratorio.ps1`, `infra/fase3/` | [Capturas directas y resultados de Compass](evidencias/fase3/compass/README.md) |

**Se continúa en este mismo repositorio de la Fase 2.** La base original de
`localhost:27017` se conserva; el laboratorio usa 27117, 27118 y 27119.
No es necesario crear otro repositorio ni volver a cargar el modelo original.

---

# Fase 3 — Resiliencia, transacciones y securización

## Arquitectura del laboratorio

Se implementó `riegarRS` con dos nodos con datos y un árbitro. Cada proceso tiene
su propio almacenamiento y escucha exclusivamente en la interfaz local. Los
roles primario/secundario pueden intercambiarse tras una elección.

```mermaid
flowchart LR
    C["Scripts RiegAR / Mongosh\nriegar_app"] -->|"SCRAM · replicaSet=riegarRS"| P["localhost:27117\nNodo con datos A"]
    C -->|"selección automática del primario"| S["localhost:27118\nNodo con datos B"]
    P <-->|"oplog · réplica de fincas, usuarios y riegos"| S
    A["localhost:27119\nÁrbitro sin datos"] -. "votos" .-> P
    A -. "votos" .-> S
```

El laboratorio se carga desde los JSON del repositorio, con 10 fincas y 10
usuarios. La instancia previa de `localhost:27017` conserva sus datos y su
configuración. Los tres nodos están en una misma computadora: se demuestra
tolerancia a la caída de un proceso, no a la pérdida del equipo completo.

## Ejecutar la demostración

Requiere Windows, MongoDB y Mongosh disponibles en PATH. Desde esta carpeta:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\laboratorio.ps1 -Accion Todo
```

El comando prepara configuraciones, inicia nodos, crea cuentas, carga semillas y
ejecuta las pruebas. No requiere dependencias adicionales. Los secretos y los
datos permanecen en `.local/fase3/`, excluida de Git y con permisos restringidos.
Ver [instrucciones por etapa y reinicio](docs/FASE3.md#requisitos-y-ejecucion).
Para ejecutar las pruebas en la consola integrada de Compass, seguir la
[guía de demostración](docs/COMPASS_FASE3.md); sus capturas son la evidencia principal de esta entrega.

```powershell
.\scripts\laboratorio.ps1 -Accion Estado
.\scripts\laboratorio.ps1 -Accion Detener
```

Detener conserva los datos. Para volver a levantar el laboratorio se usa
`-Accion Iniciar`. Cada prueba exitosa de transacción agrega un riego y aumenta
el contador una vez; las ejecuciones no borran el historial del laboratorio.

## Bitácora de failover

El [escritor continuo](scripts/fase3/escritor.js) genera operaciones con ID único.
Después de confirmar inserciones y una barrera de replicación, el orquestador
termina forzosamente el proceso primario. El secundario inicia una elección y
obtiene mayoría con el voto del árbitro; se registra su promoción y la reanudación
de inserciones mientras el nodo original sigue detenido. Finalmente, se reinicia
el nodo caído y se verifican las operaciones confirmadas en ambos nodos con datos.

Las interrupciones durante la elección se registran y se reconcilian por ID;
no se repiten automáticamente escrituras de resultado incierto.

**Prueba ejecutada en Compass:** 84 inserciones confirmadas, conservadas en ambos
nodos con datos; 36 confirmadas durante la caída. Las 4 interrupciones se
reconciliaron por ID. El primario cambió de `localhost:27117` a `localhost:27118`.

![Estado inicial en la consola de Compass](evidencias/fase3/compass/01-replica-set-inicial.jpg)

![Interrupción real durante la elección](evidencias/fase3/compass/02a-failover-interrupcion.jpg)

![Inserciones reanudadas en el nuevo primario](evidencias/fase3/compass/02b-failover-nuevo-primario.jpg)

![Voto efectivo del árbitro leído desde su log en Compass](evidencias/fase3/compass/08-voto-arbitro.jpg)

![Recuperación con los roles intercambiados](evidencias/fase3/compass/07-replica-set-recuperado.jpg)

La [bitácora de Compass](evidencias/fase3/compass/README.md) distingue la ejecución
en su consola, la terminación externa del proceso y la verificación independiente
de ambos nodos. El voto se lee del log real del árbitro desde Compass: no es una
consulta a una colección de votos ni una reconstrucción gráfica. La captura del
escritor conserva las entradas del intervalo de caída, identificables por sus horas.
Los [registros complementarios de pruebas externas](evidencias/fase3/RESULTADOS.md)
se conservan como texto, con su propio identificador; no corresponden a las
capturas de Compass ni se suman sus totales.

**Límite del esquema PSA:** el árbitro vota pero no almacena ni confirma datos.
Durante la caída, el escritor usa `w:1, j:true`, que permite continuidad con el
primario disponible y su journal, pero no ofrece la garantía de `w: majority`.
Las transacciones se ejecutan con ambos nodos de datos sanos y confirmación de
mayoría. Para producción se preferirían tres nodos con datos en equipos distintos.

## Transacción ACID: registrar un riego

El proceso afecta dos documentos: incrementa `fincas.cantidad_riegos` y crea un
evento en la nueva colección `riegos`. Ambos cambios deben ocurrir juntos.
El [script completo comentado](scripts/fase3/transacciones.js) usa una sesión,
`startTransaction()`, `commitTransaction()`, `abortTransaction()` y `endSession()`.

```javascript
const session = database.getMongo().startSession();
const tx = session.getDatabase('riegar_db');
let transactionStarted = false;
try {
  session.startTransaction({
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority', j: true, wtimeout: 15000 },
    maxCommitTimeMS: 15000
  });
  transactionStarted = true;
  const result = tx.fincas.updateOne(
    { finca_id: 'FIN002', estado: 'activa' },
    { $inc: { cantidad_riegos: 1 } }
  );
  if (result.matchedCount !== 1) throw new Error('Finca no habilitada');
  tx.riegos.insertOne({ _id: operation, finca_id: 'FIN002', fecha: new Date() });
  if (fail) throw new Error('FALLO_NEGOCIO_PROVOCADO');
  session.commitTransaction();
  transactionStarted = false;
} catch (error) {
  // Un commit incierto requiere reconciliación; no se presume un rollback.
  if (error.hasErrorLabel && error.hasErrorLabel('UnknownTransactionCommitResult')) {
    throw error;
  }
  if (transactionStarted) session.abortTransaction();
  throw error;
} finally {
  session.endSession();
}
```

La atomicidad mantiene juntos los dos cambios. La regla de finca activa y la
actualización coordinada preservan la consistencia del negocio; `snapshot`
proporciona aislamiento y el commit con mayoría y journal solicita durabilidad.

Se prueban dos escenarios mediante lecturas posteriores fuera de la sesión:

- **Éxito:** aumenta el contador y persiste exactamente un evento nuevo.
- **Fallo después de ambas escrituras:** se aborta; la finca completa queda
  idéntica a su estado previo, no aumenta el total de eventos y el ID abortado
  no existe.

En Compass, con `riegar_app`, el commit dejó el contador en **17** (antes **16**)
y agregó un evento (de **2** a **3**). El fallo posterior mantuvo el contador en
**17**, los eventos en **3**, la finca completa idéntica y el ID abortado ausente.

![Commit real en Compass](evidencias/fase3/compass/03-transaccion-commit.jpg)

![Rollback completo verificado en Compass](evidencias/fase3/compass/04-transaccion-rollback.jpg)

## Reporte de securización

La [plantilla de mongod.conf](infra/fase3/mongod.conf) exige lo siguiente en cada nodo:

```yaml
net:
  bindIp: 127.0.0.1
security:
  authorization: enabled
  keyFile: '<ruta-privada-local>'
replication:
  replSetName: riegarRS
```

Se habilita autorización desde el arranque y se autentican los miembros mediante
una clave compartida. Se crea el primer administrador usando la excepción
localhost, que se cierra al existir el primer usuario.

| Cuenta del motor | Base de autenticación | Rol | Alcance |
| --- | --- | --- | --- |
| `riegar_admin` | `admin` | `root` | Administración general del laboratorio |
| `riegar_app` | `riegar_db` | `readWrite` | Lectura/escritura solo en `riegar_db` |

Los documentos de `usuarios` pertenecen al dominio de RiegAR y no conceden estos
permisos del motor. La aplicación nunca utiliza la cuenta administrativa.
`readWrite` incluye operaciones de estructura dentro de su propia base; para un
despliegue real podrían definirse roles aún más específicos por colección.

Las [pruebas de seguridad](scripts/fase3/seguridad.js) comprueban el rechazo de
lecturas y escrituras anónimas con código `13 Unauthorized` en ambos nodos con
datos, el acceso autorizado de la aplicación y el rechazo de operaciones fuera
de su base o sobre la administración de usuarios.

En Compass se comprobó la lectura permitida con `riegar_app` y tres rechazos
por código 13: leer usuarios del motor, escribir en otra base y administrar
usuarios. Al intentar abrir una conexión sin credenciales, Compass rechazó
la operación inicial con `Command buildInfo requires authentication`; por ello
no llegó a habilitar su consola anónima. Las pruebas de lectura/escritura anónima
sobre colecciones se conservan en el script externo y sus registros.

![Privilegios mínimos comprobados en la consola](evidencias/fase3/compass/05-seguridad-aplicacion.jpg)

![Conexión anónima rechazada por Compass](evidencias/fase3/compass/06-seguridad-anonimo.jpg)

![Reconciliación mediante consulta final en Compass](evidencias/fase3/compass/09-reconciliacion.jpg)

Se elimina el acceso a los datos sin credenciales y se limita la escucha a la
interfaz local. Esto protege frente al vector de exposición anónima descrito en
la consigna, pero **no garantiza inmunidad absoluta**. Este laboratorio no incluye
TLS, backups ni cambios del firewall. Una implementación remota necesita esas
medidas, gestión de secretos y actualizaciones; la replicación no reemplaza un
backup. La securización aquí documentada corresponde a los puertos 27117–27119,
no a la instancia histórica de 27017.

## Evidencia, scripts y referencias

- [Guía técnica completa y estructura de archivos](docs/FASE3.md).
- [Cómo ejecutar la demostración en Compass](docs/COMPASS_FASE3.md).
- [Bitácora y capturas directas de Compass](evidencias/fase3/compass/README.md).
- [Registros complementarios de pruebas externas](evidencias/fase3/RESULTADOS.md).
- [Scripts de la Fase 3](scripts/fase3/).
- [Configuración de Replica Sets con keyfile](https://www.mongodb.com/docs/manual/tutorial/deploy-replica-set-with-keyfile-access-control/).
- [Elecciones](https://www.mongodb.com/docs/manual/core/replica-set-elections/) y [árbitros](https://www.mongodb.com/docs/v8.0/core/replica-set-arbiter/).
- [Transacciones](https://www.mongodb.com/docs/manual/core/transactions/) y [roles](https://www.mongodb.com/docs/manual/reference/built-in-roles/).
