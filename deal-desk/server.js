
const mongoose = require('mongoose');
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const { socketIoOptions } = require('./config/cors');
const server = http.createServer(app);

// Temporary mitigation for CVE-2026-160211: listen for errors on each
// upgrade socket before Engine.IO handles it. This is not an official
// Engine.IO patch.
server.on('upgrade', (_request, socket) => {
    socket.on('error', () => {
        socket.destroy();
    });
});

const io = new Server(server, socketIoOptions);

// MongoDB connection
const MONGO_URI =
    process.env.MONGO_URI || 'mongodb://localhost:27017/dealdesk';

mongoose.connect(MONGO_URI)
    .then(() => console.log('DealDesk MongoDB connected successfully'))
    .catch(err => console.error('MongoDB connection error:', err));

// Make Socket.IO accessible to routes.
app.set('io', io);

// Initialize chat sockets.
const initSocket = require('./sockets/chatSocket');
initSocket(io);

// Initialize retry and reconciliation jobs.
const { initReconciliationJob } =
    require('./services/invoiceService');

initReconciliationJob(io);

// Start server
const PORT = process.env.PORT || 4000;

server.listen(PORT, () => {
    console.log(`DealDesk server running on port ${PORT}`);
});
