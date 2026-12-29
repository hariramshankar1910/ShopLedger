var fs = require('fs');
var path = require('path');

var DB_FILE = process.env.SHOPLEDGER_DB_PATH
  ? path.resolve(process.env.SHOPLEDGER_DB_PATH)
  : path.join(__dirname, '..', 'data', 'db.json');
var SEED_FILE = path.join(__dirname, '..', 'data', 'seed.json');

function ensureFile() {
  if (fs.existsSync(DB_FILE)) return;
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.copyFileSync(SEED_FILE, DB_FILE, fs.constants.COPYFILE_EXCL);
}

function ensureStructure(db) {
  if (!db.products) db.products = [];
  if (!db.orders) db.orders = [];
  if (!db.customers) db.customers = [];
  if (!db.settlements) db.settlements = [];
  if (!db.auditLog) db.auditLog = [];
  if (!db.nextOrderId) db.nextOrderId = 1001;
  if (!db.nextSettlementId) db.nextSettlementId = 501;
  return db;
}

exports.read = function () {
  ensureFile();
  var raw = fs.readFileSync(DB_FILE, 'utf8');
  var parsed = JSON.parse(raw);
  return ensureStructure(parsed);
};

exports.write = function (db) {
  ensureStructure(db);
  var temporaryFile = DB_FILE + '.' + process.pid + '.tmp.json';
  try {
    fs.writeFileSync(temporaryFile, JSON.stringify(db, null, 2) + '\n', { mode: 384 });
    fs.renameSync(temporaryFile, DB_FILE);
  } finally {
    if (fs.existsSync(temporaryFile)) fs.unlinkSync(temporaryFile);
  }
};

exports.appendAudit = function (db, action, details) {
  if (!db.auditLog) db.auditLog = [];
  db.auditLog.unshift({
    ts: new Date().toISOString(),
    action: action,
    details: details || ''
  });
  if (db.auditLog.length > 100) {
    db.auditLog = db.auditLog.slice(0, 100);
  }
};
