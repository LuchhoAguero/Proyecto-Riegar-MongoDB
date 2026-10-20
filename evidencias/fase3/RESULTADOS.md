# Registro complementario de pruebas externas

La evidencia principal de la entrega es la [bitácora con capturas directas de Compass](compass/README.md).
Este documento conserva los resultados de otra corrida, ejecutada con Mongosh
externo. No contiene capturas recreadas ni un visor HTML. Los totales de las
dos corridas son independientes y no se suman.

## Entorno y ejecución

- Identificador de corrida: `29015bbce41847968fa9dde5ebaf764e`.
- MongoDB: **8.3.7**; Mongosh: **2.9.2**.
- Fecha de verificación de la corrida: 2026-10-19T22:08:35.738Z.
- Replica Set: `riegarRS`; puertos 27117–27119.

## Failover

| Comprobación | Resultado |
| --- | --- |
| Primario original | localhost:27117 |
| Nuevo primario | localhost:27118 |
| Inserciones confirmadas | 90 |
| Confirmadas conservadas en ambos nodos | 90 |
| Confirmadas durante la caída | 10 |
| Operaciones interrumpidas y reconciliadas | 4 |
| Resultado | PASS |

Fuentes: [control del proceso](failover-control.json), [escritor](failover-escritor.jsonl),
[observaciones de elección](failover-eleccion.json), [votos del motor](failover-votos.json)
y [reconciliación](failover-resumen.json).

## Transacciones

| Escenario | Control | Contador antes → después | Eventos antes → después | Resultado |
| --- | --- | --- | --- | --- |
| exito | commitTransaction | 15 → 16 | 1 → 2 | PASS |
| fallo_provocado | abortTransaction | 16 → 16 | 2 → 2 | PASS |

El fallo se provoca después de ambas escrituras; se comprueban la finca completa
intacta, el número de eventos y la ausencia del ID abortado.
Fuentes: [resultados](transacciones.json) y [consola](transacciones-consola.jsonl).

## Seguridad

12/12 comprobaciones aprobadas.

| Prueba | Código de rechazo cuando corresponde | Resultado |
| --- | --- | --- |
| lectura_anonima_27117 | 13 | PASS |
| escritura_anonima_27117 | 13 | PASS |
| lectura_anonima_27118 | 13 | PASS |
| escritura_anonima_27118 | 13 | PASS |
| aplicacion_lectura_escritura_riegar_db | No corresponde | PASS |
| aplicacion_lectura_admin | 13 | PASS |
| aplicacion_escritura_otra_base | 13 | PASS |
| aplicacion_administracion_usuarios | 13 | PASS |
| rol_exclusivo_readWrite_riegar_db | No corresponde | PASS |
| contrasena_incorrecta_rechazada | 18 | PASS |
| configuracion_efectiva_27117 | No corresponde | PASS |
| configuracion_efectiva_27118 | No corresponde | PASS |

Fuentes: [resultados](seguridad.json), [consola](seguridad-consola.jsonl) y
[configuración efectiva](configuracion-efectiva.json).

## Alcance y reproducción

El árbitro vota pero no confirma almacenamiento. La continuidad durante la caída
usa w:1,j:true; las transacciones con mayoría se prueban con ambos nodos con datos
sanos. El laboratorio no certifica producción ni inmunidad absoluta; no incorpora
TLS o backups. La instancia original 27017 queda fuera de estas escrituras.

La ejecución externa se repite con `scripts/laboratorio.ps1 -Accion Todo`.
`-Accion Informe` regenera únicamente este reporte de texto desde los registros.
Guías: [laboratorio](../../docs/FASE3.md) y [demostración en Compass](../../docs/COMPASS_FASE3.md).
