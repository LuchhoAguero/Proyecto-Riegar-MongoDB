# Fase 3: resiliencia, transacciones y securizacion

La evidencia principal de la entrega está en las [capturas directas de Compass](../evidencias/fase3/compass/README.md).
La [guía de Compass](COMPASS_FASE3.md) explica cómo repetir esa demostración.
Este documento conserva el detalle de la automatización externa y sus garantías.

## Alcance y arquitectura

Laboratorio local reproducible en Windows, construido sobre las colecciones de la
Fase 2. La instancia original en `localhost:27017` y sus datos no participan en
estas pruebas. Se usan semillas del repositorio, sin importar datos de esa instancia.

```mermaid
flowchart LR
    APP["Mongosh / scripts de RiegAR\nusuario riegar_app"] -->|"URI replicaSet=riegarRS\nSCRAM + seleccion del primario"| P["Nodo A · localhost:27117\nPRIMARY al iniciar\nfincas, usuarios, riegos"]
    APP -. "redireccion tras eleccion" .-> S["Nodo B · localhost:27118\nSECONDARY al iniciar\ncopia de los datos"]
    P -->|"replicacion asincrona del oplog"| S
    A["Nodo C · localhost:27119\nARBITER · sin datos"] -. "vota" .-> P
    A -. "vota" .-> S
```

Los nombres A/B identifican procesos, no roles permanentes: cualquiera de los dos
nodos con datos puede convertirse en primario. El arbitro nunca se convierte en
primario ni replica colecciones. El candidato inicia la eleccion y obtiene una
mayoria de votos (2 de 3); el arbitro no promueve unilateralmente al secundario.

Cada proceso tiene su propio directorio de datos y log. Los tres viven en la misma
computadora: toleran la caida de un proceso, **no la perdida de la computadora**.
No se implementa sharding ni se modifica la aplicacion relacional de RiegAR.

## Requisitos y ejecucion

- Windows PowerShell 5.1 o posterior.
- MongoDB Community y Mongosh disponibles como `mongod` y `mongosh`.
- Puertos libres 27117, 27118 y 27119.
- No se requiere instalar paquetes de Node.js ni Docker.

Desde la raiz del repositorio:

```powershell
# Prepara, inicia y ejecuta failover, transacciones, seguridad y estado final.
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\laboratorio.ps1 -Accion Todo
```

Ejecucion paso a paso, util para explicar la entrega:

```powershell
.\scripts\laboratorio.ps1 -Accion Preparar
.\scripts\laboratorio.ps1 -Accion Iniciar
.\scripts\laboratorio.ps1 -Accion Estado
.\scripts\laboratorio.ps1 -Accion Failover
.\scripts\laboratorio.ps1 -Accion Transacciones
.\scripts\laboratorio.ps1 -Accion Seguridad
.\scripts\laboratorio.ps1 -Accion Estado
.\scripts\laboratorio.ps1 -Accion Informe
.\scripts\laboratorio.ps1 -Accion Detener
```

Si PowerShell bloquea scripts, usar la primera forma con `-ExecutionPolicy Bypass`
para ese proceso, sin modificar la politica permanente del equipo.

`Preparar` genera las configuraciones desde [infra/fase3/mongod.conf](../infra/fase3/mongod.conf).
Las contrasenas aleatorias, la clave interna y los datos quedan en `.local/fase3/`,
excluida de Git y con permisos de Windows para el usuario actual y SYSTEM.
No se muestran secretos en argumentos del proceso ni en las evidencias.
No se debe publicar ni borrar esa carpeta si se quieren conservar las credenciales
y volver a iniciar esos mismos datos. Perder claves no se resuelve regenerandolas
sobre un conjunto existente.

`Iniciar` conserva los procesos que ya pertenecen al laboratorio y carga solo
semillas faltantes. No reinicia ni sobrescribe las fincas existentes. `Detener`
solo detiene PIDs cuya ruta ejecutable y configuracion coinciden con los procesos
guardados del laboratorio. No elimina datos ni detiene el servicio de 27017.

La version integrada para el final carga `fincas.json`, `usuarios.json` y
`riegos.json` con la cuenta de aplicacion. Hay diez eventos historicos con IDs
estables; sus fechas ISO se convierten a fechas BSON. El sembrado no incrementa
contadores existentes y no duplica eventos al reiniciar. Los totales de las
capturas antiguas corresponden a la version anterior sin estas diez semillas.

Reejecutar pruebas genera nuevas operaciones de laboratorio y reemplaza los
archivos de evidencia de la ultima ejecucion. Cada prueba de transaccion exitosa
incrementa el contador una vez; no es una herramienta de restauracion del dataset.

## Paso 1: failover comprobado

Implementacion: [laboratorio.ps1](../scripts/laboratorio.ps1),
[escritor.js](../scripts/fase3/escritor.js),
[observar-eleccion.js](../scripts/fase3/observar-eleccion.js) y
[reconciliar.js](../scripts/fase3/reconciliar.js).

1. Se comprueba un primario, un secundario y un arbitro sanos.
2. Un proceso separado inserta documentos con ID unico aproximadamente cada 500 ms
   durante 60 segundos. Se esperan al menos cinco inserciones confirmadas.
3. Una escritura `w: majority` actua como barrera de replicacion antes de la caida.
4. Se termina forzosamente **solo el proceso del primario identificado**, mientras
   el escritor sigue activo. No se usa `stepDown`: se simula una caida abrupta.
5. Se registran los estados del secundario sobreviviente y el log del arbitro.
   Los extractos de votos provienen de los logs JSON reales de `mongod`.
6. Se espera que el sobreviviente sea primario y se mantiene el nodo original
   detenido durante otros cinco segundos para demostrar escrituras en ese intervalo.
7. Se reinicia el nodo caido, se espera su recuperacion como secundario y se
   comprueban los IDs confirmados en **ambos** nodos con datos.

Durante la eleccion puede haber errores transitorios. Se registran y el bucle
continua con **nuevos IDs**, sin repetir una escritura cuyo resultado sea incierto.
Al final se consulta cada ID interrumpido para distinguir si persistio o no.
La continuidad no significa que todas las solicitudes se resuelvan sin pausa.

### Por que se usa w:1 durante esta prueba

El arbitro cuenta para las elecciones, pero no confirma almacenamiento. Con un
unico nodo de datos disponible no pueden completarse confirmaciones `w: majority`
en este conjunto PSA. El escritor utiliza `w:1, j:true`: confirma el journal del
primario disponible y permite mostrar continuidad. Esto **no asegura** que esa
escritura sobreviva a otra caida antes de replicarse. Las transacciones usan
`majority` y se prueban con ambos nodos de datos sanos. Para produccion se
preferirian tres nodos con datos en equipos independientes.

### Bitacora y evidencia

Ver las [capturas directas de Compass](../evidencias/fase3/compass/README.md).
Los [resultados externos complementarios](../evidencias/fase3/RESULTADOS.md)
se conservan como texto, sin imagenes recreadas ni paginas HTML.
Los archivos JSON/JSONL son las fuentes originales de las comprobaciones:

- `failover-antes.json`: topologia y termino antes de terminar el primario.
- `failover-control.json`: proceso detenido, nodos y marcas temporales.
- `failover-eleccion.json`: estados observados durante la eleccion.
- `failover-votos.json`: extractos del candidato y del arbitro.
- `failover-escritor.jsonl`: cada insercion confirmada o interrumpida.
- `failover-resumen.json`: reconciliacion y escrituras durante la caida.
- `estado-final.json`: un primario, un secundario y un arbitro recuperados.

## Paso 2: transaccion ACID multidocumento

Proceso elegido: **registrar un riego e incrementar el contador de la finca**.
Si solo se actualizara el contador o solo se creara el registro, el historial y
el total de riegos se contradirian. La coleccion nueva `riegos` representa eventos
de riego; `calculos_hidraulicos` sigue representando calculos, con su modelo previo.

Codigo completo y comentado: [transacciones.js](../scripts/fase3/transacciones.js).
Fragmento central, con ambas colecciones obtenidas de la MISMA sesion:

```javascript
const session = database.getMongo().startSession();
const transactionalDb = session.getDatabase('riegar_db');
let transactionStarted = false;
try {
  session.startTransaction({
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority', j: true, wtimeout: 15000 },
    maxCommitTimeMS: 15000
  });
  transactionStarted = true;
  const changed = transactionalDb.fincas.updateOne(
    { finca_id: 'FIN002', estado: 'activa' },
    { $inc: { cantidad_riegos: 1 } }
  );
  if (changed.matchedCount !== 1) throw new Error('Finca no habilitada');
  transactionalDb.riegos.insertOne({
    _id: operation, finca_id: 'FIN002', fecha: new Date(),
    duracion_minutos: 30, origen: 'laboratorio-fase3'
  });
  if (fail) throw new Error('FALLO_NEGOCIO_PROVOCADO');
  session.commitTransaction();
  transactionStarted = false;
} catch (error) {
  // En el script completo se trata por separado un commit de resultado incierto.
  if (transactionStarted) session.abortTransaction();
  throw error;
} finally {
  session.endSession();
}
```

- **Exito:** el contador aumenta uno y queda exactamente un evento nuevo.
- **Fallo provocado:** despues de ambas escrituras se lanza un error de negocio;
  `abortTransaction()` revierte ambas. Se compara el documento completo de la
  finca antes/despues, el numero de eventos y la ausencia del ID abortado.
- **Atomicidad:** ambas modificaciones se confirman o se revierten juntas.
- **Consistencia:** la regla de la aplicacion exige finca activa y cambio conjunto
  del contador y del historial; MongoDB no inventa estas reglas de negocio.
- **Aislamiento:** las operaciones usan lectura `snapshot` dentro de una sesion.
- **Durabilidad:** el commit solicita `majority` y journal con ambos nodos de datos.

No hay reejecucion automatica de una transaccion fallida. Ante
`UnknownTransactionCommitResult` se informa el ID para reconciliar el resultado
antes de realizar otra operacion. Un timeout no demuestra por si solo un rollback.

## Paso 3: securizacion y pruebas negativas

Los tres archivos `mongod.conf` generados contienen:

```yaml
net:
  bindIp: 127.0.0.1
security:
  authorization: enabled
  keyFile: '<ruta-local-no-publicada>'
replication:
  replSetName: riegarRS
```

La clave compartida autentica a los miembros entre si. La autenticacion SCRAM
identifica a clientes; los roles limitan que pueden hacer. Se crea primero el
administrador mediante la excepcion localhost, que se cierra al existir el primer
usuario. No hay una etapa de laboratorio abierto sin autorizacion.

| Cuenta MongoDB | Base de autenticacion | Rol | Uso |
| --- | --- | --- | --- |
| `riegar_admin` | `admin` | `root` en `admin` | Preparacion, inspeccion y administracion del laboratorio |
| `riegar_app` | `riegar_db` | `readWrite` solo en `riegar_db` | Inserciones, consultas y transacciones de RiegAR |

Estas cuentas del motor **no son** los documentos de la coleccion `usuarios`:
el campo `rol` de un usuario del dominio no concede permisos en MongoDB.
La cuenta de aplicacion no puede consultar usuarios del motor, administrar
cuentas ni escribir en otra base. `readWrite` permite tambien operaciones de
estructura dentro de su propia base; una aplicacion de produccion podria usar
roles personalizados por coleccion y por accion.

[seguridad.js](../scripts/fase3/seguridad.js) comprueba lectura y escritura anonimas
rechazadas con `Unauthorized` (codigo 13) en los dos nodos de datos, el acceso
permitido de la aplicacion a su base y los accesos prohibidos fuera de su alcance.
Que `hello`, `ping` o una conexion TCP respondan no significa que los datos sean
publicos: la evidencia verifica operaciones sobre colecciones.

### Alcance real de la proteccion

Se corrige el vector del servidor accesible sin credenciales: la interfaz queda
limitada al equipo local y los datos exigen autenticacion y autorizacion. No es
correcto afirmar que la base es "inmune" a todos los ataques. Persisten riesgos
como robo de credenciales, cuentas administrativas comprometidas, fallas de la
aplicacion, vulnerabilidades y perdida del equipo.

Este laboratorio no configura TLS ni respaldos, ni cambia el firewall. Para un
despliegue remoto se requieren TLS, segmentacion de red, actualizaciones, gestion
de secretos y backups probados; replicar no sustituye un respaldo. La instancia
previa de 27017 queda fuera de la securizacion de esta fase y conserva su
configuracion anterior. No se debe exponer a otras interfaces.

## Archivos y verificacion

```text
infra/fase3/mongod.conf                  plantilla segura sin secretos
scripts/laboratorio.ps1           preparacion, ciclo de vida y ejecucion
scripts/fase3/common.js           conexiones y comprobaciones
scripts/fase3/inicializar.js      Replica Set, usuarios y semillas
scripts/fase3/escritor.js         inserciones continuas sin replay
scripts/fase3/barrera.js          confirmacion de replicacion previa
scripts/fase3/observar-eleccion.js estados del sobreviviente
scripts/fase3/reconciliar.js      lectura de resultados en ambos nodos
scripts/fase3/transacciones.js    commit y rollback verificados
scripts/fase3/seguridad.js        pruebas de autorizacion
scripts/fase3/estado.js           topologia sana
scripts/fase3/informe.js          reporte de texto desde registros reales
evidencias/fase3/                 registros publicables de pruebas reales
.local/fase3/                     datos y secretos privados (ignorado)
```

Los scripts fallan con codigo distinto de cero si una comprobacion no se cumple.
Las capturas complementan los registros; no sustituyen las comprobaciones de
persistencia. No se publican claves, contrasenas ni URIs autenticadas.

## Referencias oficiales

- [Replica Set y autenticacion con keyfile](https://www.mongodb.com/docs/manual/tutorial/deploy-replica-set-with-keyfile-access-control/).
- [Elecciones en Replica Sets](https://www.mongodb.com/docs/manual/core/replica-set-elections/).
- [Arbitros y sus limitaciones](https://www.mongodb.com/docs/v8.0/core/replica-set-arbiter/).
- [Transacciones](https://www.mongodb.com/docs/manual/core/transactions/).
- [Roles incorporados](https://www.mongodb.com/docs/manual/reference/built-in-roles/).
