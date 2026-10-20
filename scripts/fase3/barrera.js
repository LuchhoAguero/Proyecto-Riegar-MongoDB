load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
const database = connection('admin');
database.control_laboratorio.insertOne({ _id: new ObjectId(), tipo: 'barrera-antes-caida', fecha: new Date() },
  { writeConcern: { w: 'majority', j: true, wtimeout: 15000 } });
const state = snapshot(database);
save('failover-antes.json', state);
print(JSON.stringify(state));
