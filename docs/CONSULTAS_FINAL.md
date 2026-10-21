# Consultas integradas para el examen final

## Entorno y resultado

Se ejecutaron las cinco lecturas y tres escrituras desde Mongosh integrado en
MongoDB Compass, sobre `riegar_db` del Replica Set `riegarRS`, con autorización
activa y la cuenta `riegar_app`. El script comprueba la topología y el usuario
autenticado antes de cada operación. No utiliza la instancia original 27017.

Corrida: `6ad8cc216f3f916e86eeb381`. Resultado: **8/8 PASS**.

Las lecturas conservan los criterios de la Fase 2 y agregan proyecciones para
mostrar resultados legibles. Las escrituras se ejecutan sobre una finca temporal
exclusiva de la corrida: así se prueban cambios efectivos sin modificar las fincas
del dataset ni sus contadores. Esta ejecución integra las fases 2 y 3; las
capturas históricas se conservan en [FASE2.md](FASE2.md).

## Reproducir en Compass

1. Iniciar el laboratorio y abrir la conexión de aplicación:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/laboratorio.ps1 -Accion Iniciar
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/fase3/abrir-compass.ps1 -Cuenta app
```

2. Antes de ejecutar las consultas, tomar la referencia independiente:

```powershell
$env:RIEGAR_PROJECT_ROOT = (Get-Location).Path
$env:RIEGAR_FINAL_MODE = 'antes'
mongosh --nodb --quiet --file scripts/final/verificar-consultas.js
```

3. En Compass abrir **Open MongoDB shell**. Definir `RIEGAR_ROOT` como la ruta de
   esta copia del proyecto, usando `/` como separador. No contiene credenciales.
   Abrir [consultas-compass.js](../scripts/final/consultas-compass.js) como texto,
   copiar y pegar su contenido completo en la consola y confirmar con Enter.
   Compass no implementa `load()` en la versión usada: no se requiere `eval()`.

```javascript
var RIEGAR_ROOT = 'C:/ruta/Proyecto-Riegar-MongoDB'; // Reemplazar por la ruta local real.
```

4. Ejecutar **por separado y en orden**, capturando cada resultado:

```javascript
FINAL.consulta(1);
FINAL.consulta(2);
FINAL.consulta(3);
FINAL.consulta(4);
FINAL.consulta(5);
FINAL.consulta(6);
FINAL.consulta(7);
FINAL.consulta(8);
```

5. Copiar el identificador de corrida mostrado en consola y verificar:

```powershell
$env:RIEGAR_FINAL_MODE = 'despues'
$env:RIEGAR_FINAL_RUN = '<identificador-de-corrida>'
mongosh --nodb --quiet --file scripts/final/verificar-consultas.js
```

El verificador compara todos los documentos de `fincas`, `usuarios` y `riegos`
contra la referencia privada y verifica los ocho resultados. Los JSON públicos
se guardan bajo `evidencias/final/consultas/<corrida>/`. Las capturas se toman
desde Compass; el script no las fabrica. La verificación externa es una acción
separada de la consola integrada y se identifica como tal en su JSON.

No volver a inicializar `FINAL` a mitad de las escrituras. Ante un error,
inspeccionar `FINAL.codigo` y los JSON guardados antes de repetir una operación;
el script exige el orden de pasos y no reintenta automáticamente las escrituras.
Una interrupción entre los pasos 6 y 8 puede dejar la finca temporal identificada
por ese código; reconciliar ese documento antes de iniciar otra demostración.

## 1. Coincidencia exacta

Necesidad: listar establecimientos habilitados para operar.

```javascript
db.fincas.find({ estado: 'activa' },
  { _id: 0, finca_id: 1, estado: 1 }).sort({ finca_id: 1 });
```

Resultado: **8 fincas**, todas activas.

![Filtro exacto ejecutado con riegar_app](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/01-compass.jpg)

## 2. Comparación numérica

Necesidad: identificar fincas de más de 20 hectáreas para su planificación.

```javascript
db.fincas.find({ superficie_hectareas: { $gt: 20 } },
  { _id: 0, finca_id: 1, superficie_hectareas: 1 }).sort({ finca_id: 1 });
```

Resultado: **5 fincas**, todas con superficie superior a 20 hectáreas.

![Comparación numérica en el Replica Set](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/02-compass.jpg)

## 3. Notación de punto

Necesidad: localizar fincas de San Martín sin separar el objeto de ubicación.

```javascript
db.fincas.find({ 'ubicacion.localidad': 'San Martin' },
  { _id: 0, finca_id: 1, 'ubicacion.localidad': 1 }).sort({ finca_id: 1 });
```

Resultado: **5 fincas**, todas en la localidad solicitada.

![Consulta sobre ubicación anidada](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/03-compass.jpg)

## 4. Proyección sin _id

Necesidad: mostrar solo los datos del listado de usuarios activos.

```javascript
db.usuarios.find({ activo: true },
  { _id: 0, nombre: 1, apellido: 1, email: 1, rol: 1 }).sort({ nombre: 1 });
```

Resultado: **9 usuarios**; ningún documento devuelto incluye `_id`.

![Proyección de perfiles activos](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/04-compass.jpg)

## 5. Condiciones sobre un mismo elemento de arreglo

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

![Filtro elemMatch sobre cálculos](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/05-compass.jpg)

## Preparación de las escrituras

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

## 6. Modificar y agregar con $set

Necesidad: cambiar el estado de una finca y registrar que fue revisada.

```javascript
db.fincas.updateOne(filtro,
  { $set: { estado: 'mantenimiento', revision_final: true } },
  { writeConcern: { w: 'majority' } });
```

Resultado: **1 coincidencia y 1 modificación**; estado `activa` → `mantenimiento`
y propiedad `revision_final` ausente → `true`.

![$set con comparación antes y después](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/06-compass.jpg)

## 7. Incremento atómico con $inc

Necesidad: aumentar un contador sin realizar una lectura y un reemplazo del
valor desde el cliente. La operación es atómica sobre un documento.

```javascript
db.fincas.updateOne(filtro, { $inc: { cantidad_riegos: 1 } },
  { writeConcern: { w: 'majority' } });
```

Resultado: **1 coincidencia y 1 modificación**; contador **0 → 1**.

![Incremento atómico comprobado](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/07-compass.jpg)

## 8. Eliminación segura

Necesidad: retirar exclusivamente el registro temporal de la demostración.

```javascript
db.fincas.deleteOne(filtro, { writeConcern: { w: 'majority' } });
```

Resultado: **1 documento eliminado** y lectura posterior `null`.
Se mantienen **10 fincas y 10 usuarios**. La comparación externa de documentos
completos confirmó que fincas, usuarios y eventos de riego quedaron intactos.

![Borrado estricto y totales finales](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/08-compass.jpg)

## Registros verificables

- [Resumen de la ejecución en Compass](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/resumen.json).
- [Verificación externa de integridad](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/verificacion-externa.json).
- [Resultados completos y capturas](../evidencias/final/consultas/6ad8cc216f3f916e86eeb381/).
- [Código ejecutado en Compass](../scripts/final/consultas-compass.js).
- [Verificador independiente](../scripts/final/verificar-consultas.js).

Las capturas son de la ventana real de Compass, sin retoques. Algunas líneas
largas tienen desplazamiento horizontal; los JSON y el código de este documento
permiten leer las consultas y resultados completos.
