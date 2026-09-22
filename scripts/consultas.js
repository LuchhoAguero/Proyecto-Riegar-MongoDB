// ======================================================
// PROYECTO RIEGAR - CONSULTAS MQL
// Base de datos: riegar_db
// ======================================================

// ------------------------------------------------------
// CONSULTA 1
// Filtrado básico por coincidencia exacta.
// Busca todas las fincas cuyo estado sea "activa".
// ------------------------------------------------------

db.fincas.find({
  estado: "activa"
});


// ------------------------------------------------------
// CONSULTA 2
// Operador de comparación $gt.
// Busca las fincas con superficie superior a 20 hectareas.
// ------------------------------------------------------

db.fincas.find({
  superficie_hectareas: {
    $gt: 20
  }
});


// ------------------------------------------------------
// CONSULTA 3
// Dot notation.
// Busca las fincas cuya localidad sea San Martin.
// ------------------------------------------------------

db.fincas.find({
  "ubicacion.localidad": "San Martin"
});


// ------------------------------------------------------
// CONSULTA 4
// Proyeccion de campos.
// Muestra usuarios activos y excluye explicitamente _id.
// ------------------------------------------------------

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
);


// ------------------------------------------------------
// CONSULTA 5
// Filtrado dentro de un arreglo con $elemMatch.
// Busca fincas que tengan al menos un calculo hidraulico
// con caudal mayor a 300 L/min y presion >= 2.5 bar.
// ------------------------------------------------------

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
});


// ======================================================
// OPERACIONES DE ACTUALIZACION Y ELIMINACION
// ======================================================

// ------------------------------------------------------
// UPDATE 1 - $set
// Modifica el estado de FIN001 y agrega el campo
// ultima_revision.
// ------------------------------------------------------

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
);


// ------------------------------------------------------
// UPDATE 2 - $inc
// Incrementa en una unidad el contador cantidad_riegos
// de la finca FIN002.
// ------------------------------------------------------

db.fincas.updateOne(
  {
    finca_id: "FIN002"
  },
  {
    $inc: {
      cantidad_riegos: 1
    }
  }
);


// ------------------------------------------------------
// DELETE
// Elimina exclusivamente el registro temporal de prueba.
// Se utilizan dos condiciones para evitar una eliminacion
// accidental.
// ------------------------------------------------------

db.fincas.deleteOne({
  finca_id: "FIN011",
  registro_prueba: true
});