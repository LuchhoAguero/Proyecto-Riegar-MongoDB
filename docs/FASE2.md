# Proyecto Riegar - Implementación MongoDB

## Descripción del proyecto

Riegar es un sistema orientado a la gestión de fincas y al almacenamiento de información relacionada con sistemas de riego y cálculos hidráulicos.

En esta fase del proyecto se implementó físicamente el modelo de datos utilizando MongoDB. Se crearon las colecciones necesarias, se generó un dataset de prueba y se desarrollaron consultas MQL para resolver diferentes necesidades del sistema.

---

## Tecnologías utilizadas

- MongoDB
- MongoDB Compass
- Mongosh
- JSON
- Mongo Query Language (MQL)
- Git y GitHub

---

## Base de datos

La base de datos utilizada se denomina:

`riegar_db`

Se utilizaron las siguientes colecciones:

- `fincas`
- `usuarios`

La colección `fincas` almacena información relacionada con cada establecimiento, incluyendo ubicación, propietario, superficie, cultivos y cálculos hidráulicos.

La colección `usuarios` almacena los usuarios del sistema, sus roles y las fincas que tienen asignadas.

---

## Dataset de prueba

Para realizar las pruebas se crearon archivos JSON de datos iniciales dentro de la carpeta `scripts`.

- `fincas.json`
- `usuarios.json`

La colección `fincas` fue cargada inicialmente con 11 documentos. Uno de ellos fue creado específicamente como registro temporal para demostrar posteriormente una operación de eliminación segura.

Luego de ejecutar dicha eliminación quedaron 10 documentos correspondientes a las fincas del sistema.

La colección `usuarios` contiene 10 documentos.

---

## Flexibilidad del esquema

MongoDB permite almacenar documentos con estructuras diferentes dentro de una misma colección.

Esta característica se utilizó en la colección `fincas` para representar situaciones específicas del negocio.

Algunos ejemplos son:

- `FIN003` posee información adicional de un pozo mediante el objeto `pozo`.
- `FIN005` incorpora el campo `observaciones` y posee más de un cálculo hidráulico.
- `FIN008` incorpora información adicional mediante el objeto `sistema_riego`.
- Algunos propietarios poseen información opcional, como el número de teléfono.
- Los arreglos `cultivos` y `calculos_hidraulicos` pueden contener distinta cantidad de elementos según cada finca.

De esta manera se evidencia la flexibilidad del modelo documental de MongoDB.

---

# Pruebas de consultas MQL

## Consulta 1 - Filtrado por coincidencia exacta

### Código

```javascript
db.fincas.find({
  estado: "activa"
})
```

### Descripción

Esta consulta permite obtener todas las fincas cuyo estado sea exactamente `activa`.

La consulta puede utilizarse para identificar rápidamente los establecimientos que actualmente se encuentran habilitados y operativos dentro del sistema.

### Evidencia

![Consulta por coincidencia exacta](../evidencias/consulta-01.png)

---

## Consulta 2 - Operador de comparación

### Código

```javascript
db.fincas.find({
  superficie_hectareas: {
    $gt: 20
  }
})
```

### Descripción

Esta consulta obtiene las fincas cuya superficie es superior a 20 hectáreas.

Se utiliza el operador `$gt` (`greater than`) sobre el campo numérico `superficie_hectareas`.

Esta consulta puede ser útil para identificar establecimientos de mayor tamaño que podrían requerir una planificación hidráulica o de riego diferente.

### Evidencia

![Consulta con operador de comparación](../evidencias/consulta-02.png)

---

## Consulta 3 - Acceso a objetos anidados mediante dot notation

### Código

```javascript
db.fincas.find({
  "ubicacion.localidad": "San Martin"
})
```

### Descripción

Esta consulta permite buscar fincas ubicadas en la localidad de San Martin.

El campo `localidad` se encuentra dentro del objeto `ubicacion`, por lo que se utiliza dot notation mediante `"ubicacion.localidad"`.

Esto permite consultar propiedades internas de objetos anidados directamente desde MongoDB.

### Evidencia

![Consulta con dot notation](../evidencias/consulta-03.png)

---

## Consulta 4 - Proyección de campos

### Código

```javascript
db.usuarios.find(
  {
    activo: true
  },
  {
    _id: 0,
    nombre: 1,
    apellido: 1,
    email: 1,
    rol: 1
  }
)
```

### Descripción

Esta consulta obtiene los usuarios activos del sistema y devuelve únicamente los campos necesarios para su visualización.

El campo `_id` se excluye explícitamente utilizando `_id: 0`.

Esto permite limitar la información devuelta por la consulta y obtener solamente los datos necesarios para una determinada operación.

### Evidencia

![Consulta con proyección](../evidencias/consulta-04.png)

---

## Consulta 5 - Filtrado de elementos dentro de un arreglo

### Código

```javascript
db.fincas.find({
  calculos_hidraulicos: {
    $elemMatch: {
      caudal_l_min: {
        $gt: 300
      },
      presion_bar: {
        $gte: 2.5
      }
    }
  }
})
```

### Descripción

Esta consulta busca fincas que posean al menos un cálculo hidráulico cuyo caudal sea superior a 300 litros por minuto y cuya presión sea igual o superior a 2.5 bar.

Se utiliza `$elemMatch` porque `calculos_hidraulicos` es un arreglo de subdocumentos.

La consulta permite identificar sectores que presentan determinados requerimientos hidráulicos.

### Evidencia

![Consulta sobre arreglo](../evidencias/consulta-05-a.png)

![Resultado de consulta sobre arreglo](../evidencias/consulta-05-b.png)

---

# Operaciones de actualización y eliminación

## Actualización 1 - Modificación mediante `$set`

### Estado previo

Antes de realizar la actualización, la finca `FIN001` poseía el siguiente estado:

```javascript
db.fincas.findOne(
  { finca_id: "FIN001" },
  {
    _id: 0,
    finca_id: 1,
    nombre_finca: 1,
    estado: 1,
    ultima_revision: 1
  }
)
```

El resultado indicaba:

```javascript
{
  finca_id: "FIN001",
  nombre_finca: "Finca Aguero",
  estado: "activa"
}
```

### Código de actualización

```javascript
db.fincas.updateOne(
  {
    finca_id: "FIN001"
  },
  {
    $set: {
      estado: "mantenimiento",
      ultima_revision: new Date()
    }
  }
)
```

### Descripción

Esta operación utiliza `$set` para realizar dos modificaciones sobre la finca `FIN001`.

Primero cambia el campo `estado` de `activa` a `mantenimiento`.

Además, agrega una nueva propiedad llamada `ultima_revision`, cuyo valor corresponde a la fecha y hora en que se realizó la actualización.

Esta operación puede utilizarse para registrar cambios en el estado operativo de una finca y mantener información sobre su última revisión.

### Resultado

MongoDB confirmó que el documento fue encontrado y modificado correctamente:

```javascript
{
  acknowledged: true,
  matchedCount: 1,
  modifiedCount: 1,
  upsertedCount: 0
}
```

Luego de la actualización, la finca pasó a contener:

```javascript
{
  finca_id: "FIN001",
  nombre_finca: "Finca Aguero",
  estado: "mantenimiento",
  ultima_revision: ISODate("...")
}
```

### Evidencias

![Estado previo al set](../evidencias/update-set-antes.png)

![Ejecución del set](../evidencias/update-set-ejecucion.png)

![Resultado del set](../evidencias/update-set-despues.png)

---

## Actualización 2 - Incremento atómico mediante `$inc`

### Estado previo

Antes de realizar la actualización, la finca `FIN002` poseía:

```javascript
db.fincas.findOne(
  {
    finca_id: "FIN002"
  },
  {
    _id: 0,
    finca_id: 1,
    nombre_finca: 1,
    cantidad_riegos: 1
  }
)
```

El valor inicial era:

```javascript
{
  finca_id: "FIN002",
  nombre_finca: "Los Alamos",
  cantidad_riegos: 14
}
```

### Código de actualización

```javascript
db.fincas.updateOne(
  {
    finca_id: "FIN002"
  },
  {
    $inc: {
      cantidad_riegos: 1
    }
  }
)
```

### Descripción

Esta operación utiliza `$inc` para incrementar de manera atómica el campo `cantidad_riegos`.

El contador pasó de `14` a `15`.

Esta operación puede utilizarse cada vez que se registra un nuevo evento de riego, evitando la necesidad de leer el valor, modificarlo manualmente y volver a almacenarlo.

### Resultado

MongoDB informó que el documento fue encontrado y modificado correctamente:

```javascript
{
  acknowledged: true,
  matchedCount: 1,
  modifiedCount: 1,
  upsertedCount: 0
}
```

Después de la operación:

```javascript
{
  finca_id: "FIN002",
  nombre_finca: "Los Alamos",
  cantidad_riegos: 15
}
```

### Evidencias

![Valor previo al incremento](../evidencias/update-inc-antes.png)

![Ejecución del incremento](../evidencias/update-inc-ejecucion.png)

![Resultado del incremento](../evidencias/update-inc-despues.png)

---

## Eliminación segura mediante `deleteOne()`

### Documento previo a la eliminación

Para demostrar una eliminación segura se incluyó inicialmente un documento temporal identificado como `FIN011`.

Antes de eliminarlo se verificó su existencia mediante:

```javascript
db.fincas.findOne(
  {
    finca_id: "FIN011",
    registro_prueba: true
  },
  {
    _id: 0,
    finca_id: 1,
    nombre_finca: 1,
    estado: 1,
    registro_prueba: 1
  }
)
```

El documento encontrado era:

```javascript
{
  finca_id: "FIN011",
  nombre_finca: "Registro temporal",
  estado: "prueba",
  registro_prueba: true
}
```

### Código de eliminación

```javascript
db.fincas.deleteOne({
  finca_id: "FIN011",
  registro_prueba: true
})
```

### Descripción

La eliminación utiliza un filtro compuesto por `finca_id` y `registro_prueba`.

De esta forma, la operación apunta específicamente al documento temporal y reduce el riesgo de eliminar accidentalmente otro registro de la colección.

### Resultado

MongoDB confirmó la eliminación de un único documento:

```javascript
{
  acknowledged: true,
  deletedCount: 1
}
```

Luego se realizó nuevamente la búsqueda:

```javascript
db.fincas.findOne({
  finca_id: "FIN011",
  registro_prueba: true
})
```

El resultado obtenido fue:

```javascript
null
```

Esto confirma que el documento dejó de existir.

Finalmente se verificó la cantidad total de documentos:

```javascript
db.fincas.countDocuments()
```

Resultado:

```text
10
```

De esta manera, la colección continúa cumpliendo con el requisito de contar con al menos 10 documentos.

### Evidencias

![Documento antes de eliminar](../evidencias/delete-antes.png)

![Ejecución de deleteOne](../evidencias/delete-ejecucion.png)

![Comprobación posterior a la eliminación](../evidencias/delete-despues.png)

---

# Script de consultas

Las consultas MQL y las operaciones de actualización y eliminación utilizadas en esta implementación se encuentran almacenadas en:

`/scripts/consultas.js`

El archivo contiene las cinco consultas de lectura y las tres operaciones de modificación desarrolladas durante la actividad, acompañadas por comentarios descriptivos.

Las operaciones fueron probadas utilizando Mongosh conectado a la base de datos local `riegar_db`.

---

# Estructura del proyecto

```text
Proyecto-Riegar-MongoDB/
│
├── scripts/
│   ├── fincas.json
│   ├── usuarios.json
│   └── consultas.js
│
├── evidencias/
│   ├── consulta-01.png
│   ├── consulta-02.png
│   ├── consulta-03.png
│   ├── consulta-04.png
│   ├── consulta-05-a.png
│   ├── consulta-05-b.png
│   ├── update-set-antes.png
│   ├── update-set-ejecucion.png
│   ├── update-set-despues.png
│   ├── update-inc-antes.png
│   ├── update-inc-ejecucion.png
│   ├── update-inc-despues.png
│   ├── delete-antes.png
│   ├── delete-ejecucion.png
│   └── delete-despues.png
│
└── README.md
```

---

# Requisitos implementados

Durante esta fase se implementaron los siguientes requisitos:

- Creación de la base de datos `riegar_db`.
- Creación de las colecciones `fincas` y `usuarios`.
- Creación de datasets de prueba en formato JSON.
- Carga de al menos 10 documentos por colección principal.
- Utilización de documentos con estructuras variables.
- Consulta de coincidencia exacta.
- Consulta utilizando un operador de comparación.
- Consulta mediante dot notation.
- Consulta utilizando proyección de campos con exclusión de `_id`.
- Consulta sobre arreglos mediante `$elemMatch`.
- Actualización mediante `$set`.
- Incremento atómico mediante `$inc`.
- Eliminación segura mediante `deleteOne()`.
- Creación del archivo `consultas.js`.
- Documentación de las consultas y operaciones ejecutadas.
- Registro de evidencias de ejecución mediante MongoDB Shell.

---

# Conclusión

En esta fase se realizó la implementación física del modelo de datos del proyecto Riegar utilizando MongoDB.

La utilización de una base de datos documental permitió representar información de las fincas mediante objetos anidados, arreglos y propiedades opcionales, adaptando la estructura de cada documento a las necesidades particulares del negocio.

También se desarrollaron consultas MQL para recuperar información relevante, realizar búsquedas sobre campos anidados, trabajar con arreglos y limitar los datos devueltos mediante proyecciones.

Finalmente, se implementaron operaciones de actualización atómicas mediante `$set` y `$inc`, además de una eliminación segura utilizando `deleteOne()` con un criterio de filtrado específico.

Las pruebas realizadas mediante Mongosh permitieron comprobar el funcionamiento correcto de las consultas y operaciones desarrolladas.
