# RiegAR — Proyecto integrador de Base de Datos 3

## 1. Presentación

RiegAR organiza información de fincas agrícolas, personas que las administran y
cálculos hidráulicos relacionados con el riego. Permite consultar establecimientos
por estado, superficie y localidad y registrar un riego de forma consistente.
Este repositorio integra el diseño documental, las consultas MQL y un laboratorio
local con replicación, transacciones y autorización.

La implementación académica usa scripts y MongoDB Compass como clientes. No
incluye un frontend conectado ni el control físico de equipos de riego.
La entrega continúa en este mismo repositorio. Los documentos de las fases
anteriores se conservan como antecedentes: [Fase 1](docs/FASE1.md),
[Fase 2](docs/FASE2.md) y [Fase 3](docs/FASE3.md).

## 2. Modelo de datos

La lectura habitual reúne ubicación, cultivos y cálculos de una finca. El modelo
documental permite representar esos datos juntos y consultar objetos y arreglos
con MQL. Las propiedades opcionales de FIN003, FIN005 y FIN008 muestran diferencias
de negocio. No se afirma una mejora de rendimiento frente a SQL sin mediciones.

| Datos | Decisión | Fundamento y límite |
| --- | --- | --- |
| Ubicación y contacto del propietario | Anidados en la finca | Se muestran junto con ella; el contacto no es una referencia automática a un usuario. |
| Cultivos y cálculos | Arreglos anidados | Se consultan con la finca. Un historial ilimitado requeriría evaluar una colección separada. |
| Usuarios a fincas | Referencias por códigos `finca_id` | Permiten varias asignaciones sin duplicar la finca. MongoDB no valida automáticamente la existencia de la referencia. |
| Riegos a finca | Colección separada con referencia | Evita acumular todo el historial de eventos dentro de la ficha. |

Los JSON de sembrado incluyen 10 fincas de negocio, 10 usuarios y 10 riegos
históricos. `fincas.json` también conserva un registro temporal de la Fase 2 que
el inicializador excluye. Las colecciones auxiliares `resiliencia` y
`control_laboratorio` contienen datos generados por las pruebas.


Los ejemplos de `fincas` y `usuarios` corresponden a los archivos de sembrado.
Se omite `_id` porque MongoDB lo genera al insertar esos documentos. Los códigos
de negocio son cadenas; la inicialización del laboratorio crea índices únicos
en `fincas.finca_id` y `usuarios.usuario_id`.

### fincas

```json
{
  "finca_id": "FIN001",
  "nombre_finca": "Finca Aguero",
  "ubicacion": {
    "direccion": "Irrazabal 450",
    "localidad": "San Martin",
    "provincia": "Mendoza"
  },
  "propietario": { "nombre": "Jose Aguero", "telefono": "2634000001" },
  "superficie_hectareas": 12.5,
  "estado": "activa",
  "cultivos": ["vid", "olivo"],
  "cantidad_riegos": 8,
  "calculos_hidraulicos": [
    { "sector": "Norte", "caudal_l_min": 320, "presion_bar": 2.5 }
  ]
}
```

Fuente: [fincas.json](scripts/fincas.json). El ejemplo refleja el sembrado;
las consultas de actualización pueden cambiar su estado y agregar campos.

### usuarios

```json
{
  "usuario_id": "USR001",
  "nombre": "Jose",
  "apellido": "Aguero",
  "email": "jose@gmail.com",
  "rol": "propietario",
  "activo": true,
  "fincas_asignadas": ["FIN001"]
}
```

Fuente: [usuarios.json](scripts/usuarios.json). `fincas_asignadas` contiene
referencias manuales a `fincas.finca_id`. MongoDB no crea una clave foránea ni
garantiza automáticamente que exista cada finca referenciada.

`rol` y `activo` son datos de negocio. No conceden permisos sobre el motor ni
implementan por sí solos un inicio de sesión. Las cuentas `riegar_admin` y
`riegar_app` se configuran por separado para autenticar contra MongoDB.

### riegos

Ejemplo ilustrativo compatible con el script externo de transacciones:

```json
{
  "_id": "507f1f77bcf86cd799439011",
  "finca_id": "FIN002",
  "fecha": { "$date": "2026-01-01T12:00:00Z" },
  "duracion_minutos": 30,
  "origen": "laboratorio-fase3"
}
```

`_id` es una cadena hexadecimal generada desde un ObjectId, tal como hace
[transacciones.js](scripts/fase3/transacciones.js). `fecha` se almacena como
fecha BSON mediante `new Date()`; aquí se representa con JSON extendido. El
ejemplo no constituye una evidencia de ejecución ni un nuevo archivo de sembrado.
El sembrado [riegos.json](scripts/riegos.json) aporta diez eventos históricos
con IDs estables `RIEGO_SEMILLA_001` a `RIEGO_SEMILLA_010`. El inicializador
convierte las fechas ISO del JSON a fechas BSON e inserta solo los IDs faltantes.
No incrementa los contadores al cargar historia: los valores iniciales de las
fincas ya representan contadores históricos independientes de este subconjunto.
Los eventos nuevos de la transacción sí incrementan el contador al insertarse.
Los campos auxiliares del evento pueden variar entre la demostración externa
y la de Compass; el vínculo común es `finca_id`.

La colección registra eventos separados de la ficha de la finca. La transacción
comprueba que FIN002 esté activa, incrementa su contador e inserta el evento.
Ante el fallo deliberado se revierten ambos cambios. El contador ya tiene un
valor de partida en el dataset: no se afirma que coincida con el total de eventos
existentes ni que las escrituras manuales fuera de la transacción lo mantengan.


## 3. Cambios en el modelo


El diseño inicial usaba identificadores ilustrativos similares a ObjectId,
ubicación como texto y una referencia `propietario_id`. La implementación usa
códigos de negocio (`USR001`, `FIN001`), ubicación estructurada y datos de contacto
del propietario anidados. Los cálculos iniciales de geometría se sustituyeron en
el dataset por ejemplos de caudal y presión; no se presenta esa sustitución como
una equivalencia hidráulica ni como un cálculo ejecutado por MongoDB.

La Fase 3 incorporó `riegos` para registrar un evento y aumentar el contador de
su finca dentro de una transacción. El contador conserva un valor histórico
inicial; no equivale necesariamente al número de eventos cargados. Se verifica
el incremento coordinado de ambos, no una igualdad absoluta entre sus totales.
Ver [comparación y limitaciones](docs/FASE1.md#evolución-entre-fases).

## 4. Arquitectura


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

El laboratorio se carga desde los JSON del repositorio, con 10 fincas, 10
usuarios y 10 riegos históricos. La instancia previa de `localhost:27017` conserva sus datos y su
configuración. Los tres nodos están en una misma computadora: se demuestra
tolerancia a la caída de un proceso, no a la pérdida del equipo completo.

## 5. Puesta en marcha

### Requisitos

- Windows con PowerShell 5.1 o posterior, Git, MongoDB Community y Mongosh.
- `mongod` y `mongosh` disponibles en `PATH`; comprobar con `mongod --version`
  y `mongosh --version`. Las evidencias anteriores usaron MongoDB 8.3.7 y
  Mongosh 2.9.2; Compass 1.53.0 se usa para las capturas.
- Puertos locales 27117, 27118 y 27119 libres. Si otra copia del laboratorio está
  ejecutándose, detenerla desde su propia carpeta antes de iniciar esta.
- Espacio para tres directorios de datos y memoria para dos procesos con datos
  y un árbitro. La plantilla limita la caché WiredTiger por nodo a 0,25 GB.

### Desde una copia nueva

```powershell
git clone https://github.com/LuchhoAguero/Proyecto-Riegar-MongoDB.git
cd Proyecto-Riegar-MongoDB
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Preparar
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Iniciar
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Estado
```

`Preparar` genera configuraciones por nodo, contraseñas aleatorias y un keyFile
compartido bajo `.local/fase3/`, excluido de Git. `Iniciar` levanta los tres
procesos, configura `riegarRS`, crea el administrador y el usuario de aplicación
y carga los tres JSON desde `scripts/`. La carga de datos utiliza `riegar_app`.
Las fechas ISO de `riegos.json` se convierten a fechas BSON; sus IDs estables
permiten repetir el inicio sin duplicar las semillas ni sobrescribir documentos.
La instancia histórica `localhost:27017` queda fuera del laboratorio.

Las cuentas se generan automáticamente. Los secretos se configuran localmente en
`.local/fase3/credenciales.json` y `.local/fase3/replica.key`; nunca se publican.
Ejemplo de URI, con valores ficticios:

```text
mongodb://riegar_app:<CLAVE_CODIFICADA_EN_URL>@localhost:27117,localhost:27118/riegar_db?replicaSet=riegarRS&authSource=riegar_db
```

### Consultas y demostraciones

Abrir Compass con la cuenta de aplicación sin escribir contraseñas en comandos:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/fase3/abrir-compass.ps1 -Cuenta app
```

Seguir la [guía de consultas integradas](docs/CONSULTAS_FINAL.md) para pegar el
script y ejecutar los ocho pasos con captura individual. Seguir la
[guía de Compass](docs/COMPASS_FASE3.md) para transacciones, seguridad y failover.
Las operaciones de aplicación usan `riegar_app`; el administrador se reserva
para configurar el clúster y consultar su estado administrativo.

Alternativa automatizada externa para failover, transacciones y seguridad:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Todo
```

`Todo` genera nuevos registros externos; no vuelve a tomar las capturas de
Compass ni ejecuta sus ocho consultas integradas. El failover detiene un proceso
propio del laboratorio y lo reinicia. La transacción exitosa agrega un evento y
un incremento; no se debe esperar siempre el mismo contador numérico.

### Detener y reanudar

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Detener
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Iniciar
```

Los datos y secretos se conservan. No borrar o regenerar claves sobre datos
existentes. Para una prueba desde cero se utiliza otra copia sin `.local`, con
el laboratorio anterior detenido. No se requieren librerías npm adicionales.

La [prueba desde una copia limpia](docs/ARRANQUE_VERIFICADO.md) aprobó el arranque,
la repetición del sembrado, las ocho consultas, el failover, dos escenarios de
transacción y doce comprobaciones de seguridad. Fue ejecutada externamente con
PowerShell y Mongosh; sus registros se conservan separados de las capturas de Compass.

## 6. Consultas MQL

### 6.1. Coincidencia exacta

Necesidad: listar establecimientos habilitados para operar.

```javascript
db.fincas.find({ estado: 'activa' },
  { _id: 0, finca_id: 1, estado: 1 }).sort({ finca_id: 1 });
```

Resultado: **8 fincas**, todas activas.

![Filtro exacto ejecutado con riegar_app](evidencias/final/consultas/6ad8cc216f3f916e86eeb381/01-compass.jpg)

### 6.2. Comparación numérica

Necesidad: identificar fincas de más de 20 hectáreas para su planificación.

```javascript
db.fincas.find({ superficie_hectareas: { $gt: 20 } },
  { _id: 0, finca_id: 1, superficie_hectareas: 1 }).sort({ finca_id: 1 });
```

Resultado: **5 fincas**, todas con superficie superior a 20 hectáreas.

![Comparación numérica en el Replica Set](evidencias/final/consultas/6ad8cc216f3f916e86eeb381/02-compass.jpg)

### 6.3. Notación de punto

Necesidad: localizar fincas de San Martín sin separar el objeto de ubicación.

```javascript
db.fincas.find({ 'ubicacion.localidad': 'San Martin' },
  { _id: 0, finca_id: 1, 'ubicacion.localidad': 1 }).sort({ finca_id: 1 });
```

Resultado: **5 fincas**, todas en la localidad solicitada.

![Consulta sobre ubicación anidada](evidencias/final/consultas/6ad8cc216f3f916e86eeb381/03-compass.jpg)

### 6.4. Proyección sin _id

Necesidad: mostrar solo los datos del listado de usuarios activos.

```javascript
db.usuarios.find({ activo: true },
  { _id: 0, nombre: 1, apellido: 1, email: 1, rol: 1 }).sort({ nombre: 1 });
```

Resultado: **9 usuarios**; ningún documento devuelto incluye `_id`.

![Proyección de perfiles activos](evidencias/final/consultas/6ad8cc216f3f916e86eeb381/04-compass.jpg)

### 6.5. Condiciones sobre un mismo elemento de arreglo

Necesidad: encontrar fincas con un cálculo que supere 300 L/min y alcance al
menos 2,5 bar. `$elemMatch` exige ambas condiciones en el mismo cálculo.

```javascript
db.fincas.find({ calculos_hidraulicos: { $elemMatch: {
  caudal_l_min: { $gt: 300 }, presion_bar: { $gte: 2.5 }
} } }, { _id: 0, finca_id: 1, calculos_hidraulicos: 1 }).sort({ finca_id: 1 });
```

Resultado: **6 fincas**. Se verifica que cada una tenga un cálculo coincidente.
La proyección devuelve todo su arreglo, incluidos otros cálculos que podrían
no cumplir el filtro; el filtro selecciona documentos, no recorta el arreglo.

![Filtro elemMatch sobre cálculos](evidencias/final/consultas/6ad8cc216f3f916e86eeb381/05-compass.jpg)

### Preparación de las escrituras

El paso 6 crea una finca temporal con código único y contador 0. No se trata de
un riego real: es un caso de prueba para practicar las operaciones CRUD. El
incremento aislado de esta demostración no reemplaza la transacción de negocio.
El script genera este filtro y lo conserva en cada resultado:

```javascript
var filtro = {
  finca_id: FINAL.codigo,
  registro_prueba: true,
  corrida_final: FINAL.run
};
```

### 6.6. Modificar y agregar con $set

Necesidad: cambiar el estado de una finca y registrar que fue revisada.

```javascript
db.fincas.updateOne(filtro,
  { $set: { estado: 'mantenimiento', revision_final: true } },
  { writeConcern: { w: 'majority' } });
```

Resultado: **1 coincidencia y 1 modificación**; estado `activa` → `mantenimiento`
y propiedad `revision_final` ausente → `true`.

![$set con comparación antes y después](evidencias/final/consultas/6ad8cc216f3f916e86eeb381/06-compass.jpg)

### 6.7. Incremento atómico con $inc

Necesidad: aumentar un contador sin realizar una lectura y un reemplazo del
valor desde el cliente. La operación es atómica sobre un documento.

```javascript
db.fincas.updateOne(filtro, { $inc: { cantidad_riegos: 1 } },
  { writeConcern: { w: 'majority' } });
```

Resultado: **1 coincidencia y 1 modificación**; contador **0 → 1**.

![Incremento atómico comprobado](evidencias/final/consultas/6ad8cc216f3f916e86eeb381/07-compass.jpg)

### 6.8. Eliminación segura

Necesidad: retirar exclusivamente el registro temporal de la demostración.

```javascript
db.fincas.deleteOne(filtro, { writeConcern: { w: 'majority' } });
```

Resultado: **1 documento eliminado** y lectura posterior `null`.
Se mantienen **10 fincas y 10 usuarios**. La comparación externa de documentos
completos confirmó que fincas, usuarios y eventos de riego quedaron intactos.

![Borrado estricto y totales finales](evidencias/final/consultas/6ad8cc216f3f916e86eeb381/08-compass.jpg)

## 7. Bitácora del failover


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

## 8. Transacción ACID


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

En la ejecución histórica de Compass, con `riegar_app`, el commit dejó el contador en **17** (antes **16**)
y agregó un evento (de **2** a **3**). El fallo posterior mantuvo el contador en
**17**, los eventos en **3**, la finca completa idéntica y el ID abortado ausente.

Esas capturas preceden al agregado de las diez semillas históricas de `riegos`.
En una copia nueva los eventos empiezan en diez; la prueba comprueba el cambio
relativo y el rollback, no que el total actual coincida con el de la captura.

![Commit real en Compass](evidencias/fase3/compass/03-transaccion-commit.jpg)

![Rollback completo verificado en Compass](evidencias/fase3/compass/04-transaccion-rollback.jpg)

## 9. Reporte de securización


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

## 10. Conclusiones

El proyecto permitió relacionar las decisiones de modelado con consultas reales,
distinguir la atomicidad de un documento de una transacción entre colecciones y
comprobar una elección de primario y el rechazo de accesos sin permisos.
La integración ejecuta las consultas y la transacción sobre el Replica Set
con la cuenta de aplicación; los resultados tienen registros y capturas que
permiten contrastar lo afirmado.

El laboratorio tolera la caída de un proceso en el mismo equipo; no la pérdida
del equipo completo. Las mejoras futuras incluyen tres nodos con datos en equipos
diferentes, TLS, copias de seguridad y restauraciones probadas, validadores de
esquema y una estrategia para historiales extensos. La replicación no sustituye
un backup. También habría que definir la identidad compartida del propietario
si el dominio requiere sincronizar ese dato con usuarios.

La defensa requiere explicar cada consulta, la votación del árbitro, los límites
de `w:1` durante la caída, el commit y rollback y los permisos de las cuentas.
La evidencia guardada acompaña la demostración en vivo; no la reemplaza.

Material de apoyo: [modelo](docs/FASE1.md), [consultas integradas](docs/CONSULTAS_FINAL.md),
[guía del laboratorio](docs/FASE3.md), [demostración en Compass](docs/COMPASS_FASE3.md)
y [bitácora de Compass](evidencias/fase3/compass/README.md).

Referencias oficiales: [modelado](https://www.mongodb.com/docs/manual/data-modeling/best-practices/),
[replicación segura](https://www.mongodb.com/docs/manual/tutorial/deploy-replica-set-with-keyfile-access-control/),
[elecciones](https://www.mongodb.com/docs/manual/core/replica-set-elections/),
[transacciones](https://www.mongodb.com/docs/manual/core/transactions/) y
[roles](https://www.mongodb.com/docs/manual/reference/built-in-roles/).
