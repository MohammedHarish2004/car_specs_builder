import { io } from 'socket.io-client';

const getSocketUrl = () => {
  if (typeof window === 'undefined') return 'http://localhost:4000';
  if (window.location.protocol === 'file:') return 'http://localhost:4000';
  if (window.location.port === '3000') {
    return `http://${window.location.hostname}:4000`;
  }
  return window.location.origin;
};

export const socket = io(getSocketUrl(), {
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: Infinity,
  autoConnect: true,
});

/**
 * Subscribe to real-time entity updates
 * @param {string} entity - Entity to listen to ('vehicles' | 'specifications' | 'dictionary' | 'colors' | 'users' | 'dashboard' | '*')
 * @param {Function} callback - Callback function receiving payload { entity, action, data, timestamp }
 * @returns {Function} Unsubscribe function
 */
export function subscribeToEntity(entity, callback) {
  const handler = (payload) => {
    if (!entity || entity === '*' || payload.entity === entity) {
      callback(payload);
    }
  };

  socket.on('entity_change', handler);
  return () => {
    socket.off('entity_change', handler);
  };
}

export default socket;

