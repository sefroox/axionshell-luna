// Socket Service für Echtzeit-Synchronisation
import { io, Socket } from 'socket.io-client';

// Dynamische Socket-URL - MUSS zur Laufzeit berechnet werden!
const getSocketUrl = (): string => {
  const host = window.location.hostname;
  const port = window.location.port;
  const protocol = window.location.protocol;
  
  // Lokale Entwicklung MIT Vite Dev Server (Port 5173/5174/5175)
  if ((host === 'localhost' || host === '127.0.0.1') && 
      ['5173', '5174', '5175'].includes(port)) {
    return 'http://' + host + ':3001';
  }
  
  // Production/Docker/NAS: Gleiche Domain (nginx Reverse Proxy)
  return protocol + '//' + host + (port ? ':' + port : '');
};

// Nicht als Konstante - wird bei Verbindung neu berechnet
console.log('🔌 Socket URL wird sein:', getSocketUrl());

type DataChangeHandler = (payload: any) => void;
type FullSyncHandler = (data: any) => void;
type ConnectionHandler = (connected: boolean) => void;
type ClientCountHandler = (count: number) => void;

class SocketService {
  private socket: Socket | null = null;
  private dataChangeHandlers: Map<string, DataChangeHandler[]> = new Map();
  private fullSyncHandlers: FullSyncHandler[] = [];
  private connectionHandlers: ConnectionHandler[] = [];
  private clientCountHandlers: ClientCountHandler[] = [];
  private isConnected = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private hasInitialSync = false;
  private activePrefix = 'nexgen_';  // Aktiver Mandant

  // Aktiven Mandanten setzen
  setActivePrefix(prefix: string) {
    console.log(`🏢 Aktiver Mandant geändert: ${this.activePrefix} → ${prefix}`);
    this.activePrefix = prefix;
  }

  getActivePrefix(): string {
    return this.activePrefix;
  }

  connect(): Promise<boolean> {
    return new Promise((resolve) => {
      if (this.socket?.connected) {
        resolve(true);
        return;
      }

      console.log('🔌 Verbinde mit WebSocket Server...');
      
      this.socket = io(getSocketUrl(), {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: this.maxReconnectAttempts,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 10000,
      });

      this.socket.on('connect', () => {
        console.log('✅ WebSocket verbunden!', this.socket?.id);
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.connectionHandlers.forEach(h => h(true));
        
        // Full-Sync beim ersten Connect für Multi-User Sync
        if (!this.hasInitialSync) {
          this.hasInitialSync = true;
          this.requestFullSync();
        }
        resolve(true);
      });

      this.socket.on('disconnect', (reason) => {
        console.log('❌ WebSocket getrennt:', reason);
        this.isConnected = false;
        this.connectionHandlers.forEach(h => h(false));
      });

      this.socket.on('connect_error', (error) => {
        console.error('🔴 WebSocket Verbindungsfehler:', error.message);
        this.reconnectAttempts++;
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
          console.log('⚠️ Max Reconnect-Versuche erreicht, fallback auf HTTP');
          resolve(false);
        }
      });

      // Echtzeit-Updates von anderen Clients empfangen
      this.socket.on('data_updated', (payload) => {
        console.log('📥 Echtzeit-Update empfangen:', payload.type);
        const handlers = this.dataChangeHandlers.get(payload.type) || [];
        handlers.forEach(h => h(payload));
        
        // Auch allgemeine Handler aufrufen
        const allHandlers = this.dataChangeHandlers.get('*') || [];
        allHandlers.forEach(h => h(payload));
      });

      // Vollständige Synchronisation empfangen
      this.socket.on('full_sync', (data) => {
        console.log('📦 Full Sync empfangen');
        this.fullSyncHandlers.forEach(h => h(data));
      });

      // Client-Anzahl
      this.socket.on('clients_count', (count) => {
        console.log(`👥 Verbundene Clients: ${count}`);
        this.clientCountHandlers.forEach(h => h(count));
      });

      // Bestätigungen
      this.socket.on('change_confirmed', (data) => {
        console.log('✓ Änderung bestätigt:', data.type);
      });

      this.socket.on('sync_error', (error) => {
        console.error('🔴 Sync Fehler:', error);
      });

      // Timeout falls keine Verbindung
      setTimeout(() => {
        if (!this.isConnected) {
          console.log('⚠️ WebSocket Timeout, verwende HTTP Fallback');
          resolve(false);
        }
      }, 5000);
    });
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.isConnected = false;
    }
  }

  // Vollständige Daten vom Server anfordern (mit Mandanten-Support)
  requestFullSync(prefix?: string) {
    if (this.socket?.connected) {
      const usePrefix = prefix || this.activePrefix;
      console.log(`📤 Fordere Full Sync an für Mandant: ${usePrefix}`);
      this.socket.emit('request_full_sync', { prefix: usePrefix });
    }
  }

  // Einzelne Datenänderung senden (wird an alle anderen Clients gebroadcastet)
  emitDataChange(type: string, action: 'create' | 'update' | 'delete', data: any, prefix?: string) {
    if (this.socket?.connected) {
      const usePrefix = prefix || this.activePrefix;
      const payload = { type, action, data, id: data.id, timestamp: new Date().toISOString(), prefix: usePrefix };
      console.log('📤 Sende Änderung:', type, action, `(${usePrefix})`);
      this.socket.emit('data_change', payload);
    } else {
      console.warn('⚠️ Socket nicht verbunden, Änderung nur lokal');
    }
  }

  // Bulk Sync senden
  emitBulkSync(data: any) {
    if (this.socket?.connected) {
      console.log('📤 Sende Bulk Sync...');
      this.socket.emit('bulk_sync', data);
    }
  }

  // Event Handler registrieren
  onDataChange(type: string, handler: DataChangeHandler) {
    if (!this.dataChangeHandlers.has(type)) {
      this.dataChangeHandlers.set(type, []);
    }
    this.dataChangeHandlers.get(type)!.push(handler);
    
    // Cleanup function zurückgeben
    return () => {
      const handlers = this.dataChangeHandlers.get(type);
      if (handlers) {
        const index = handlers.indexOf(handler);
        if (index > -1) handlers.splice(index, 1);
      }
    };
  }

  onFullSync(handler: FullSyncHandler) {
    this.fullSyncHandlers.push(handler);
    return () => {
      const index = this.fullSyncHandlers.indexOf(handler);
      if (index > -1) this.fullSyncHandlers.splice(index, 1);
    };
  }

  onConnectionChange(handler: ConnectionHandler) {
    this.connectionHandlers.push(handler);
    // Sofort aktuellen Status mitteilen
    handler(this.isConnected);
    return () => {
      const index = this.connectionHandlers.indexOf(handler);
      if (index > -1) this.connectionHandlers.splice(index, 1);
    };
  }

  onClientCount(handler: ClientCountHandler) {
    this.clientCountHandlers.push(handler);
    return () => {
      const index = this.clientCountHandlers.indexOf(handler);
      if (index > -1) this.clientCountHandlers.splice(index, 1);
    };
  }

  getConnectionStatus(): boolean {
    return this.isConnected;
  }

  getSocketId(): string | undefined {
    return this.socket?.id;
  }

  getSocket(): typeof this.socket {
    return this.socket;
  }
}

// Singleton Export
export const socketService = new SocketService();
export default socketService;
