const express = require('express');
const authRouter = require('./routes/auth');
const customersRouter = require('./routes/customers');
const internalRouter = require('./routes/internal');
const errorHandler = require('./middleware/error');

const app = express();

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'customers-api' }));

app.use('/auth', authRouter);
app.use('/customers', customersRouter);
app.use('/internal', internalRouter);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);

module.exports = app;
