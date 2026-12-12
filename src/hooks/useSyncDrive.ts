import { useSyncExternalStore } from 'react';
import {
  obtenerEstadoSyncDrive,
  suscribirSyncDrive,
} from '../services/driveSyncService';
import type { EstadoSyncDrive } from '../services/driveSyncService';

export function useSyncDrive(): EstadoSyncDrive {
  return useSyncExternalStore(suscribirSyncDrive, obtenerEstadoSyncDrive, obtenerEstadoSyncDrive);
}
