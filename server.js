var express = require('express');
var bodyParser = require('body-parser');
var path = require('path');

var config = require('./config');
var store = require('./lib/store');
var orders = require('./lib/orders');
var invoice = require('./lib/invoice');

var productRoutes = require('./routes/products');
var orderRoutes = require('./routes/orders');
var customerRoutes = require('./routes/customers');
var reportRoutes = require('./routes/reports');

var app = express();
app.disable('x-powered-by');
app.use(bodyParser.json());
// Reject cross-origin browser requests that could change the local ledger.
app.use('/api', function (req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || !req.headers.origin) return next();
  try {
    if (new URL(req.headers.origin).host === req.get('host')) return next();
  } catch (error) {
    // Invalid origins are rejected below.
  }
  res.status(403).json({ error: 'Cross-origin requests are not allowed' });
});
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', function (req, res) {
  res.json({ status: 'ok' });
});

app.use('/api', productRoutes);
app.use('/api', orderRoutes);
app.use('/api', customerRoutes);
app.use('/api', reportRoutes);

// Added Nov 2021 (Neha): Printable HTML invoice view for the accountant
app.get('/orders/:id/invoice', function (req, res) {
  var db = store.read();
  var o = orders.get(db, req.params.id);
  if (!o) return res.status(404).send('Order not found');
  res.send(invoice.render(o));
});

app.use(function (error, req, res, next) {
  if (res.headersSent) return next(error);
  var status = error.status === 400 || error.status === 413 ? error.status : 500;
  if (status === 500) console.error('ShopLedger request failed:', error.message);
  res.status(status).json({ error: status === 500 ? 'Internal server error' : 'Invalid request body' });
});

if (require.main === module) {
  var server = app.listen(config.port, config.host, function () {
    console.log('ShopLedger listening on http://' + config.host + ':' + server.address().port);
  });
}

module.exports = app;
