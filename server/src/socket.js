import { Server as SocketIOServer } from 'socket.io';

let ioInstance = null;

export function initSocketIO(httpServer) {
  if (ioInstance) {
    return ioInstance;
  }

  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
      credentials: false,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  ioInstance.on('connection', (socket) => {
    // console.log(`[Socket.IO] Client connected: ${socket.id}`);

    socket.on('disconnect', () => {
      // console.log(`[Socket.IO] Client disconnected: ${socket.id}`);
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

/**
 * Emit an entity change event to all connected clients
 * @param {string} entity - 'vehicles' | 'specifications' | 'dictionary' | 'colors' | 'users' | 'excel' | 'pdf' | 'dashboard'
 * @param {'create' | 'update' | 'delete' | 'import'} action - Action type
 * @param {any} data - Associated payload (e.g. record, id, counts)
 */
export function emitEntityChange(entity, action, data = {}) {
  if (!ioInstance) return;

  const payload = {
    entity,
    action,
    data,
    timestamp: new Date().toISOString(),
  };

  // 1. General unified event
  ioInstance.emit('entity_change', payload);

  // 2. Specific entity event (e.g. 'vehicles:changed', 'specifications:changed')
  ioInstance.emit(`${entity}:changed`, payload);
  ioInstance.emit(`${entity}:${action}`, payload);

  // 3. Always notify dashboard to refresh metrics if core data changed
  if (['vehicles', 'specifications', 'dictionary', 'colors', 'excel', 'pdf'].includes(entity)) {
    ioInstance.emit('dashboard:update', payload);
  }
}

