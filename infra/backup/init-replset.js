// Rulat de serviciul `rs-init` cu mongosh. Idempotent: inițiază replica set-ul (necesar pentru
// PBM) și creează rolul și utilizatorul PBM. Parola PBM vine din BACKUP_PBM_PASSWORD.
const host = process.env.MONGO_HOST || "db:27017";
const rsName = process.env.MONGO_REPLSET || "rs0";

try {
  rs.status();
} catch (e) {
  rs.initiate({ _id: rsName, members: [{ _id: 0, host }] });
}
for (let i = 0; i < 60 && !db.hello().isWritablePrimary; i++) sleep(1000);
if (!db.hello().isWritablePrimary) throw new Error("nodul nu a devenit primar");

const admin = db.getSiblingDB("admin");
if (!admin.getRole("pbmAnyAction")) {
  admin.createRole({
    role: "pbmAnyAction",
    privileges: [{ resource: { anyResource: true }, actions: ["anyAction"] }],
    roles: [],
  });
}
const roles = [
  { db: "admin", role: "readWrite" },
  { db: "admin", role: "backup" },
  { db: "admin", role: "clusterMonitor" },
  { db: "admin", role: "restore" },
  { db: "admin", role: "pbmAnyAction" },
];
if (admin.getUser("pbm")) {
  admin.updateUser("pbm", { pwd: process.env.BACKUP_PBM_PASSWORD, roles });
} else {
  admin.createUser({ user: "pbm", pwd: process.env.BACKUP_PBM_PASSWORD, roles });
}
print("replica set și utilizator PBM pregătite");
