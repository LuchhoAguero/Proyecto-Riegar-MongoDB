# Fase 1: dominio y modelo documental de RiegAR

## Problema y alcance

RiegAR organiza fincas agrícolas, las personas que las administran y la
información técnica relacionada con el riego. La base permite consultar fincas
por estado, superficie y localidad, revisar sus cálculos y registrar un riego
con consistencia entre el evento y el contador de la finca.

El alcance de este repositorio es académico: datos de prueba, consultas MQL y
un laboratorio local seguro. No incluye un frontend conectado, control físico
de válvulas ni un sistema completo de autenticación de personas.

El [diseño original de Fase 1](https://github.com/LuchhoAguero/proyecto-riegAR-nosql)
se conserva como antecedente. Este documento describe el modelo efectivamente
implementado en el repositorio de las fases 2 y 3. La entrega final reúne el
proyecto en este repositorio; el enlace anterior permite consultar su evolución.

## Justificación del enfoque documental

La lectura de una finca necesita habitualmente su ubicación, sus cultivos y
sus datos hidráulicos juntos. Al anidarlos se obtiene esa información sin
consultar una colección por cada componente. La estructura también permite
campos opcionales, como `pozo`, `observaciones` y `sistema_riego`, presentes en
los ejemplos FIN003, FIN005 y FIN008 del dataset.

Esto justifica evaluar MongoDB para estos accesos, pero no significa que NoSQL
sea siempre más rápido o que un modelo relacional sea inadecuado. No se han
realizado mediciones comparativas de rendimiento. La flexibilidad requiere
mantener un contrato de campos y tipos; no sustituye la validación del negocio.

## Colecciones y ejemplos JSON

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

Fuente: [fincas.json](../scripts/fincas.json). El ejemplo refleja el sembrado;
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

Fuente: [usuarios.json](../scripts/usuarios.json). `fincas_asignadas` contiene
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
[transacciones.js](../scripts/fase3/transacciones.js). `fecha` se almacena como
fecha BSON mediante `new Date()`; aquí se representa con JSON extendido. El
ejemplo no constituye una evidencia de ejecución ni un nuevo archivo de sembrado.
El sembrado [riegos.json](../scripts/riegos.json) aporta diez eventos históricos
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

### Colecciones auxiliares del laboratorio

`resiliencia` almacena inserciones de prueba y `control_laboratorio` sirve a la
coordinación de las verificaciones. No representan nuevas entidades del dominio.
Sus registros los generan los scripts de pruebas, no los archivos de sembrado
de fincas y usuarios.

## Anidar, referenciar y patrones de acceso

| Datos | Decisión | Acceso que la justifica y límite |
| --- | --- | --- |
| Ubicación de la finca | Objeto anidado | Se consulta con la finca y permite filtrar por `ubicacion.localidad`. |
| Propietario | Contacto anidado | Permite mostrar el contacto al leer la finca. No es una referencia al usuario ni se sincroniza automáticamente con él. |
| Cultivos y cálculos | Arreglos anidados | Se muestran con la finca y permiten filtros con `$elemMatch`. Se asume un conjunto acotado en esta demostración. |
| Usuarios a fincas | Referencias por códigos | Permiten asignar varias fincas sin duplicar sus documentos y compartir referencias entre usuarios. |
| Riegos a finca | Colección separada con referencia | Permite registrar eventos sin hacer crecer un historial dentro del documento de la finca. |

Las [consultas de Fase 2](../scripts/consultas.js) concretan los patrones de
lectura: estado exacto, superficie mínima, localidad, perfiles activos con
proyección y condiciones sobre cálculos del mismo elemento de un arreglo.

Si `calculos_hidraulicos` debiera contener un historial ilimitado, se debería
evaluar una colección independiente, con referencia a la finca y paginación.
No se implementa esa migración aquí. Si el propietario debiera identificarse
como una persona compartida entre fincas, habría que definir una referencia y
una política de actualización; actualmente es un contacto de cada ficha.

## Evolución entre fases

| Aspecto | Diseño inicial | Implementación y motivo |
| --- | --- | --- |
| Identificadores | Cadenas ilustrativas como `ObjectId('user_5')` | Códigos de negocio y `_id` generado por MongoDB en las semillas. Los códigos facilitan leer y verificar los casos académicos. Las cadenas originales no eran ObjectId BSON válidos. |
| Ubicación | Texto de dirección | Objeto con dirección, localidad y provincia; permite la consulta con notación de punto. |
| Propietario | Referencia `propietario_id` | Contacto anidado. Permite leerlo con la finca, pero elimina el vínculo explícito con un usuario; se documenta como simplificación del dataset. |
| Cálculos | Parámetros geométricos y resultados hidráulicos | Sector, caudal y presión para practicar filtros sobre arreglos. No son modelos hidráulicos equivalentes ni demuestran un cálculo del motor. |
| Perfil del usuario | Nombre, email y fecha de creación | Agrega código, apellido, rol y estado activo. La fecha inicial no forma parte del sembrado actual. |
| Operaciones de riego | Sin colección independiente | Fase 3 incorpora `riegos` para demostrar la transacción entre el contador y un evento. |

Esta evolución describe los archivos actuales; no implica que se haya ejecutado
una migración automática desde la propuesta inicial. Tampoco se implementaron
validadores de esquema o restricciones de referencias entre colecciones.

## Referencias y continuidad

- [Datos y consultas de Fase 2](FASE2.md).
- [Laboratorio de Fase 3](FASE3.md).
- [Informe principal](../README.md).
- [Criterios oficiales de modelado](https://www.mongodb.com/docs/manual/data-modeling/best-practices/).
- [ObjectId en Mongosh](https://www.mongodb.com/docs/manual/reference/method/objectid/).
