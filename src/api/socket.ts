import { io } from 'socket.io-client';

export function connectSocket(onRulesUpdated: () => void): void {
  const socket = io('/', { path: '/socket.io' });
  socket.on('rules:updated', onRulesUpdated);
}
