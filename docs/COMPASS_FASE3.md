# Demostración de Fase 3 en MongoDB Compass

Esta guía corresponde a las capturas directas de Compass incluidas en
[la bitácora](../evidencias/fase3/compass/README.md). El laboratorio sigue dentro
del mismo repositorio de la Fase 2, con scripts y evidencias separados.

## Qué permanece separado

- **Fase 2:** [reporte original](FASE2.md), JSON y consultas originales en
  `scripts/`, capturas anteriores en `evidencias/`, base de `localhost:27017`.
- **Fase 3:** scripts en `scripts/fase3/`, plantilla en `infra/fase3/`, datos
  privados en `.local/fase3/`, Replica Set `riegarRS` en 27117–27119.
- **Capturas de Compass:** `evidencias/fase3/compass/`.
- **Pruebas externas complementarias:** registros y reporte de texto en `evidencias/fase3/`.

La colección `riegos` del laboratorio registra eventos y permite demostrar una
transacción con `fincas`. No se modifica el modelo ni la base de la Fase 2.

## Preparar el laboratorio

Abrir PowerShell en la raíz del repositorio y ejecutar:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Preparar
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Iniciar
```

Para abrir Compass conectado al laboratorio:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/fase3/abrir-compass.ps1 -Cuenta admin
```

El helper usa el formato oficial de conexiones de Compass. Lee las contraseñas
locales y genera `.local/fase3/compass-conexiones.json`. Solo pasa la ruta privada
en los argumentos del proceso. No se deben publicar ese archivo ni los secretos.
La conexión de aplicación se abre con `-Cuenta app`; la prueba anónima, con
`-Cuenta anonimo`. Son conexiones distintas, con nombres visibles en Compass.

## Usar la consola integrada

Abrir `>_ Open MongoDB shell` en la conexión correspondiente. El prompt debe
identificar **`riegarRS`**. La conexión original `localhost:27017` queda aparte.

En cada consola definir la ruta local de este checkout:

```javascript
var RIEGAR_ROOT = "C:/Universidad_Champagnat/tercer_ano/Segundo Semestre/Base de datos 3/Proyecto-Riegar-MongoDB";
```

Si el repositorio está en otro lugar, reemplazar solo esa ruta. En Compass 1.53.0
se comprobó que `load()` y `connect()` no están implementados en su entorno
integrado. Por eso los archivos siguientes se **abren como texto y se pega su
contenido completo en Mongosh**, confirmando con Enter. No se usa `eval()`.
Las funciones se ejecutan en la conexión elegida en Compass, sin crear otra.

### Estado inicial: conexión Administrador

Pegar el contenido de [estado.js](../scripts/fase3/compass/estado.js). Debe mostrar
PRIMARY, SECONDARY y ARBITER disponibles. Se guarda `estado-inicial.json`.
En la ejecución documentada, 27117 era el primario y 27118 el secundario.

### Transacciones y permisos: conexión Aplicación

Abrir la conexión `RiegAR Fase 3 - Aplicacion`, definir `RIEGAR_ROOT` y pegar el
contenido completo de [preparar.js](../scripts/fase3/compass/preparar.js).
Después ejecutar por separado:

```javascript
F3.transaccion(false); // commit de las dos escrituras
F3.transaccion(true);  // fallo deliberado y rollback de ambas
F3.seguridad();        // lectura propia permitida y tres accesos denegados
```

Se usa la cuenta `riegar_app`, no el administrador. El código comprueba la cuenta
y el nombre del Replica Set antes de escribir. Los resultados se guardan en JSON
y se muestran en la consola. El rollback compara el documento completo de la
finca, el total de eventos y la inexistencia del ID abortado.

### Caída real mientras el escritor funciona en Compass

Preparar la ventana de PowerShell con el siguiente comando, todavía sin ejecutarlo:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/fase3/compass/caida.ps1
```

En la consola de la conexión Aplicación, iniciar:

```javascript
F3.escribir();
```

Ejecutar el comando de PowerShell dentro de los primeros 25 segundos. El helper
espera cinco inserciones confirmadas, solicita una barrera de replicación con
mayoría y termina **solo el PID del primario propio del laboratorio**. Su
`finally` reinicia ese nodo después de 35 segundos. La terminación del proceso
es una acción externa: la consola de Compass ejecuta el escritor y muestra sus
resultados, pero no ejecuta comandos de Windows.

Capturar las interrupciones durante la elección y las nuevas confirmaciones en
el otro primario. El escritor dura aproximadamente 60 segundos y asigna un ID
nuevo a cada intento; no repite automáticamente una escritura incierta.
Al terminar muestra `ESCRITOR FINALIZADO`.

Una caída esperada produce errores transitorios. La demostración no afirma que
todas las solicitudes se resuelvan sin pausa. El escritor usa `w:1,j:true` porque
el árbitro no almacena datos; con un único nodo con datos no puede confirmarse
una mayoría durable. Las transacciones se prueban con ambos nodos sanos.

### Verificación independiente, recuperación y voto

Cuando terminen el escritor y el helper de caída, desde PowerShell:

```powershell
$env:RIEGAR_PROJECT_ROOT = (Get-Location).Path
mongosh --nodb --quiet --file scripts/fase3/compass/verificar.js
```

La verificación abre conexiones separadas al primario y al secundario y comprueba
los IDs confirmados en ambos. También consulta el resultado de cada ID
interrumpido. Esta lectura del secundario es externa a Compass y se identifica
como tal en la captura final.

En la consola Administrador:

```javascript
var ARCHIVO_ESTADO = "estado-final.json";
```

Pegar nuevamente [estado.js](../scripts/fase3/compass/estado.js), luego
[voto.js](../scripts/fase3/compass/voto.js) y finalmente
[reconciliar.js](../scripts/fase3/compass/reconciliar.js).

`voto.js` lee el log real del árbitro y selecciona el voto efectivo del intervalo
de la caída, con `dryRun: false` y `voteGranted: true`. No genera un voto ni
consulta una supuesta colección de elecciones. `reconciliar.js` vuelve a contar
los documentos confirmados mediante una consulta real desde Compass.

### Rechazo del acceso anónimo

Abrir Compass con `-Cuenta anonimo`. En la ejecución documentada, Compass rechazó
la conexión al intentar `buildInfo`, con el mensaje
`Command buildInfo requires authentication`. No llegó a habilitar su consola.
Capturar el rechazo en esa pantalla es la evidencia directa de Compass.

Las pruebas adicionales de lectura y escritura anónimas sobre colecciones
pertenecen al [script externo de seguridad](../scripts/fase3/seguridad.js), cuyo
registro anterior se conserva separado. No se atribuyen a una consola anónima
de Compass que no pudo abrirse.

## Evidencias y repetición

Las capturas principales son imágenes directas de la ventana de Compass, sin
reconstrucción gráfica ni retoques. El log del árbitro y los resultados JSON
permiten contrastarlas. Las horas UTC terminan en `Z`; los logs locales indican
su desplazamiento `-03:00`.

Repetir las pruebas agrega nuevas operaciones de laboratorio y reemplaza los
JSON de esa corrida. Hay que volver a tomar las capturas y actualizar la bitácora
para que coincidan. No se debe declarar como nueva una captura anterior.

Para terminar el laboratorio sin borrar datos:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Detener
```

## Referencias

- [Consola integrada de Compass](https://www.mongodb.com/docs/compass/embedded-shell/).
- [Inicio de Compass mediante archivo privado de conexiones](https://www.mongodb.com/docs/compass/connect/connect-from-the-command-line/).
- [Formato oficial de conexiones exportadas](https://www.mongodb.com/docs/compass/connect/favorite-connections/import-export-cli/export/).
