
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import Projects from './components/Projects';
import AIInbox from './components/AIInbox';
import Accounting from './components/Accounting';
import Invoices from './components/Invoices';
import OutgoingInvoices from './components/OutgoingInvoices';
import Tasks from './components/Tasks';
import System from './components/System';
import Banking from './components/Banking';
import Contacts from './components/Contacts';
import Loans from './components/Loans'; 
import Login from './components/Login';
import TaxConsultant from './components/TaxConsultant';
import AssetRegister from './components/AssetRegister';
// Chibi/KI-Widget entfernt
import Offers from './components/Offers'; // New Import
import DunningManagement from './components/DunningManagement';
import AuditLog from './components/AuditLog';
import DocumentArchive from './components/DocumentArchive';
import Payroll from './components/Payroll';
import { parseAgentCommand, AgentIntent, ConversationState, createInitialConversationState, HELP_TOPICS, NAVIGATION_TARGETS, DIALOG_DEFINITIONS, getNextDialogQuestion, processDialogResponse, isDataCompleteForAction, isSkipResponse, parseTimeReference, splitChainedCommands, isQuickStatsRequest } from './services/agentService';
import { generateCostCenterReport, generateInvoicePDF } from './services/pdfService';
import { checkBackendStatus, loadDataFromServer, saveDataToServer, getBackendBaseUrl, getApiUrl, authFetch } from './services/apiService';
import { socketService } from './services/socketService';
import { useLanguage } from './contexts/LanguageContext';
import { MOCK_INVOICES, MOCK_PROJECTS, MOCK_COST_CENTERS, INITIAL_CATEGORIES, MOCK_TASKS, MOCK_USERS, MOCK_BANK_ACCOUNTS, MOCK_TRANSACTIONS, INITIAL_COMPANY_SETTINGS, MOCK_CONTACTS, MOCK_LOANS, INITIAL_SERVICE_CATALOG } from './constants';
import { Invoice, Project, CostCenter, Task, InvoiceStatus, User, BankAccount, BankTransaction, CompanySettings, AgentMessage, Status, ApprovalData, InvoiceComment, PaymentRecord, Contact, Loan, Company, UserRole, Offer, Order, ServiceItem, AuditLogEntry, SystemNotification, BackupInfo, EmailTemplate, ArchiveDocument, ArchiveCategory, Employee, Payslip, Asset } from './types';

// Sync Status Context
interface SyncStatus {
  connected: boolean;
  clientCount: number;
  lastSync: Date | null;
}

const SyncStatusContext = React.createContext<SyncStatus>({ connected: false, clientCount: 0, lastSync: null });
export const useSyncStatus = () => React.useContext(SyncStatusContext);

// Generic hook for persistence with WebSocket sync - SERVER FIRST!
// Simplified persistent state - HTTP primary, WebSocket for realtime only
function usePersistentState<T>(key: string, initialValue: T, socketType?: string): [T, React.Dispatch<React.SetStateAction<T>>, (action: 'create' | 'update' | 'delete', data: any) => void] {
  const [state, setState] = useState<T>(initialValue);
  const [isLoaded, setIsLoaded] = useState(false);
  const isFirstRun = useRef(true);
  const saveTimeoutRef = useRef<any>(null);

  // Extract prefix from key (e.g., "nexgen_contacts" -> "nexgen_")
  const extractPrefix = (k: string): string => {
    const match = k.match(/^([a-zA-Z0-9]+_)/);
    return match ? match[1] : 'nexgen_';
  };

  // Load data on mount - HTTP only, Server ist einzige Wahrheit
  useEffect(() => {
    if (!isFirstRun.current) return;
    isFirstRun.current = false;

    const loadData = async () => {
      try {
        // Extract prefix from key for multi-tenant support
        const prefix = extractPrefix(key);
        // Server ist die einzige Wahrheit (Single Source of Truth)
        const serverData = await loadDataFromServer(prefix);
        if (serverData && serverData[key] !== undefined) {
          const incoming = serverData[key];
          console.log(`✅ ${key}: Server-Daten geladen (${Array.isArray(incoming) ? incoming.length + ' Einträge' : 'object'})`);
          setState(incoming);
          setIsLoaded(true);
          return;
        }
      } catch (e) {
        console.error(`❌ ${key}: Server nicht erreichbar - keine Daten geladen`);
      }
      
      setIsLoaded(true);
    };

    loadData();
    
    // WebSocket wird zentral verbunden (nicht pro Hook)
  }, [key]);

  // Listen for WebSocket full_sync - Server-Daten übernehmen
  useEffect(() => {
    const unsubFullSync = socketService.onFullSync((data) => {
      if (data && data[key] !== undefined) {
        const incoming = data[key];
        console.log(`🔄 ${key}: Server-Sync - ${Array.isArray(incoming) ? incoming.length + ' Einträge' : 'object'}`);
        setState(incoming);
      }
    });

    let unsubDataChange: (() => void) | undefined;
    if (socketType) {
      unsubDataChange = socketService.onDataChange(socketType, (payload) => {
        console.log(`📥 ${key}: Echtzeit-Update (${payload.action})`);
        setState((prev: any) => {
          let newState;
          if (Array.isArray(prev)) {
            if (payload.action === 'delete') {
              newState = prev.filter((item: any) => item.id !== payload.data.id);
            } else if (payload.action === 'bulk' && Array.isArray(payload.data)) {
              // Bulk-Import: Mehrere Items dedupliziert hinzufuegen
              const existingIds = new Set(prev.map((item: any) => item.id));
              const newItems = payload.data.filter((item: any) => !existingIds.has(item.id));
              newState = [...prev, ...newItems];
            } else {
              const exists = prev.some((item: any) => item.id === payload.data.id);
              newState = exists 
                ? prev.map((item: any) => item.id === payload.data.id ? payload.data : item)
                : [...prev, payload.data];
            }
          } else {
            newState = payload.data;
          }
          return newState;
        });
      });
    }

    return () => {
      unsubFullSync();
      if (unsubDataChange) unsubDataChange();
    };
  }, [key, socketType]);

  // Extract prefix from key for emitting changes
  const keyPrefix = useMemo(() => {
    const match = key.match(/^([a-zA-Z0-9_]+_)/);
    return match ? match[1] : 'nexgen_';
  }, [key]);

  // Emit change for WebSocket broadcast (mit prefix!)
  const emitChange = useCallback((action: 'create' | 'update' | 'delete', data: any) => {
    if (socketType) {
      socketService.emitDataChange(socketType, action, data, keyPrefix);
    }
  }, [socketType, keyPrefix]);

  return [state, setState, emitChange];
}

// Simplified sync hook - ALWAYS saves to server via HTTP
// WICHTIG: Nicht speichern wenn Daten noch nicht geladen wurden (alle Arrays leer)
const useGlobalServerSync = (allData: any, prefix: string = 'nexgen_') => {
  const prevDataRef = useRef<string>('');
  const saveTimeoutRef = useRef<any>(null);
  const initialLoadDone = useRef(false);
  const serverDataReceived = useRef(false);
  
  useEffect(() => {
    const dataStr = JSON.stringify(allData);
    
    // Skip if data hasn't changed
    if (dataStr === prevDataRef.current) return;
    
    // Check if this is still the initial empty state
    const arrayKeys = Object.keys(allData).filter(k => Array.isArray(allData[k]));
    const nonEmptyArrays = arrayKeys.filter(k => allData[k].length > 0);
    
    // SICHERHEIT: Nie speichern wenn ALLE Arrays leer sind (verhindert Datenverlust)
    if (nonEmptyArrays.length === 0) {
      console.log('⚠️ Save übersprungen: Alle Arrays leer — verhindere Datenverlust');
      return;
    }
    
    // Wait until at least some data is loaded
    if (!initialLoadDone.current && nonEmptyArrays.length < 2) {
      setTimeout(() => { initialLoadDone.current = true; }, 5000);
      return;
    }
    
    prevDataRef.current = dataStr;
    initialLoadDone.current = true;
    
    // Clear previous timeout
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    
    // Debounced save - always via HTTP for reliability
    saveTimeoutRef.current = setTimeout(async () => {
      try {
        console.log('💾 Speichere Daten zum Server...', `(${nonEmptyArrays.length} nicht-leere Module, prefix=${prefix})`);
        await saveDataToServer(allData, prefix);
        console.log('✅ Daten gespeichert');
      } catch (e) {
        console.warn('⚠️ Speichern fehlgeschlagen:', e);
      }
    }, 2000);
    
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [allData, prefix]);
};

// --- WORKSPACE COMPONENT (Contains the ERP Logic per Company) ---
interface WorkspaceProps {
    currentUser: User | null;
    onLogout: () => void;
    activeCompany: Company;
    companies: Company[];
    onChangeCompany: (id: string) => void;
    onCreateCompany: (name: string) => void;
    onDeleteCompany: (id: string) => void;
    onEditCompany: (id: string, name: string) => void;
    // User Management Props
    users: User[];
    onAddUser: (user: User) => void;
    onEditUser: (user: User) => void;
    onDeleteUser: (id: string) => void;
}

const Workspace: React.FC<WorkspaceProps> = ({ 
    currentUser, onLogout, activeCompany, companies, onChangeCompany, onCreateCompany, onDeleteCompany, onEditCompany,
    users, onAddUser, onEditUser, onDeleteUser
}) => {
  const [activePage, setActivePage] = useState('dashboard');
  const prefix = activeCompany.dbPrefix;
  
  // Browser History Navigation - Zurück/Vorwärts-Tasten navigieren innerhalb der App
  const navigateTo = React.useCallback((page: string, pushHistory = true) => {
    setActivePage(page);
    if (pushHistory) {
      window.history.pushState({ page }, '', `#${page}`);
    }
  }, []);

  useEffect(() => {
    // Initial state setzen
    window.history.replaceState({ page: 'dashboard' }, '', '#dashboard');
    
    const handlePopState = (event: PopStateEvent) => {
      const page = event.state?.page || 'dashboard';
      setActivePage(page);
    };
    
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  
  // Language Hook
  const { language } = useLanguage();
  
  const isDefault = prefix === 'nexgen_';

  // Sync Status
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ connected: false, clientCount: 0, lastSync: null });

  // State mit WebSocket Types für Echtzeit-Sync
  // WICHTIG: Starte mit leeren Arrays, Server-Daten werden geladen
  const [invoices, setInvoices, emitInvoiceChange] = usePersistentState<Invoice[]>(`${prefix}invoices`, [], 'invoice');
  const [projects, setProjects, emitProjectChange] = usePersistentState<Project[]>(`${prefix}projects`, [], 'project');
  const [costCenters, setCostCenters, emitCostCenterChange] = usePersistentState<CostCenter[]>(`${prefix}costCenters`, [], 'cost_center');
  const [categories, setCategories, emitCategoryChange] = usePersistentState<string[]>(`${prefix}categories`, INITIAL_CATEGORIES, 'category');
  const [tasks, setTasks, emitTaskChange] = usePersistentState<Task[]>(`${prefix}tasks`, [], 'task');
  const [companySettings, setCompanySettings, emitSettingsChange] = usePersistentState<CompanySettings>(`${prefix}settings`, { ...INITIAL_COMPANY_SETTINGS, name: activeCompany.name }, 'settings');
  const [bankAccounts, setBankAccounts, emitBankAccountChange] = usePersistentState<BankAccount[]>(`${prefix}bankAccounts`, [], 'bank_account');
  const [transactions, setTransactions, emitTransactionChange] = usePersistentState<BankTransaction[]>(`${prefix}transactions`, [], 'transaction');
  const [contacts, setContacts, emitContactChange] = usePersistentState<Contact[]>(`${prefix}contacts`, [], 'contact');
  const [loans, setLoans, emitLoanChange] = usePersistentState<Loan[]>(`${prefix}loans`, [], 'loan');
  
  // NEW STATES FOR OFFERS AND ORDERS & SERVICES
  const [offers, setOffers, emitOfferChange] = usePersistentState<Offer[]>(`${prefix}offers`, [], 'offer');
  const [orders, setOrders, emitOrderChange] = usePersistentState<Order[]>(`${prefix}orders`, [], 'order');
  const [serviceCatalog, setServiceCatalog, emitServiceChange] = usePersistentState<ServiceItem[]>(`${prefix}services`, INITIAL_SERVICE_CATALOG, 'service');

  // AUDIT LOG, NOTIFICATIONS, BACKUPS, EMAIL TEMPLATES
  const [auditLogs, setAuditLogs, emitAuditChange] = usePersistentState<AuditLogEntry[]>(`${prefix}audit_logs`, [], 'audit_log');
  const [notifications, setNotifications, emitNotificationChange] = usePersistentState<SystemNotification[]>(`${prefix}notifications`, [], 'notification');
  const [backups, setBackups, emitBackupChange] = usePersistentState<BackupInfo[]>(`${prefix}backups`, [], 'backup');
  const [emailTemplates, setEmailTemplates, emitTemplateChange] = usePersistentState<EmailTemplate[]>(`${prefix}email_templates`, [], 'email_template');
  const [archiveDocuments, setArchiveDocuments, emitArchiveChange] = usePersistentState<ArchiveDocument[]>(`${prefix}archive_documents`, [], 'archive_document');
  const [archiveCategories, setArchiveCategories, emitArchiveCategoryChange] = usePersistentState<ArchiveCategory[]>(`${prefix}archive_categories`, [], 'archive_category');

  // LOHNVERRECHNUNG
  const [employees, setEmployees, emitEmployeeChange] = usePersistentState<Employee[]>(`${prefix}employees`, [], 'employee');
  const [payslips, setPayslips, emitPayslipChange] = usePersistentState<Payslip[]>(`${prefix}payslips`, [], 'payslip');

  // ANLAGENVERZEICHNIS
  const [assets, setAssets, emitAssetChange] = usePersistentState<Asset[]>(`${prefix}assets`, [], 'asset');

  // Chibi/Agent States entfernt
  const [conversationState, setConversationState] = useState<ConversationState>(createInitialConversationState());

  // Berechne überfällige und heute fällige Rechnungen
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayEnd = new Date(today);
  todayEnd.setHours(23, 59, 59, 999);
  
  const openInvoices = invoices.filter(i => i.status !== 'Bezahlt' && i.status !== 'Entwurf');
  const overdueCount = openInvoices.filter(i => {
    const due = new Date(i.dueDate || i.date);
    return due < today;
  }).length;
  const todaysDueCount = openInvoices.filter(i => {
    const due = new Date(i.dueDate || i.date);
    return due >= today && due <= todayEnd;
  }).length;

  // WebSocket Connection Status - ZENTRAL nur einmal verbinden
  useEffect(() => {
    // Setze den aktiven Mandanten im socketService BEVOR connect
    socketService.setActivePrefix(prefix);
    
    // Verbinde WebSocket nur EINMAL pro Workspace
    socketService.connect().then(connected => {
      if (connected) {
        console.log('✅ WebSocket zentral verbunden');
        // Immer Full-Sync mit aktuellem Mandanten anfordern
        socketService.requestFullSync(prefix);
      }
    });
    
    const unsubConnection = socketService.onConnectionChange((connected) => {
      setSyncStatus(prev => ({ ...prev, connected, lastSync: connected ? new Date() : prev.lastSync }));
    });
    
    const unsubClientCount = socketService.onClientCount((count) => {
      setSyncStatus(prev => ({ ...prev, clientCount: count }));
    });

    // Spezielle Handler für Rechnungen (incoming/outgoing getrennt)
    const unsubInvoiceIncoming = socketService.onDataChange('invoice_incoming', (payload) => {
      // Nur Daten für den aktuellen Mandanten verarbeiten
      if (payload.prefix && payload.prefix !== prefix) return;
      
      console.log('📥 Eingangsrechnung Update:', payload.action);
      setInvoices(prev => {
        const invoiceData = { ...payload.data, type: 'incoming' };
        if (payload.action === 'delete') {
          return prev.filter(inv => inv.id !== payload.data.id);
        } else if (payload.action === 'create') {
          const exists = prev.some(inv => inv.id === payload.data.id);
          if (exists) return prev.map(inv => inv.id === payload.data.id ? invoiceData : inv);
          return [...prev, invoiceData];
        } else {
          return prev.map(inv => inv.id === payload.data.id ? invoiceData : inv);
        }
      });
    });

    const unsubInvoiceOutgoing = socketService.onDataChange('invoice_outgoing', (payload) => {
      // Nur Daten für den aktuellen Mandanten verarbeiten
      if (payload.prefix && payload.prefix !== prefix) return;
      
      console.log('📥 Ausgangsrechnung Update:', payload.action);
      setInvoices(prev => {
        const invoiceData = { ...payload.data, type: 'outgoing' };
        if (payload.action === 'delete') {
          return prev.filter(inv => inv.id !== payload.data.id);
        } else if (payload.action === 'create') {
          const exists = prev.some(inv => inv.id === payload.data.id);
          if (exists) return prev.map(inv => inv.id === payload.data.id ? invoiceData : inv);
          return [...prev, invoiceData];
        } else {
          return prev.map(inv => inv.id === payload.data.id ? invoiceData : inv);
        }
      });
    });

    return () => {
      unsubConnection();
      unsubClientCount();
      unsubInvoiceIncoming();
      unsubInvoiceOutgoing();
    };
  }, [prefix]);

  useEffect(() => {
      document.title = `${activeCompany.name} - ERP`;
  }, [activeCompany.name]);

  useGlobalServerSync({
      [`${prefix}invoices`]: invoices, [`${prefix}projects`]: projects, [`${prefix}costCenters`]: costCenters,
      [`${prefix}categories`]: categories, [`${prefix}tasks`]: tasks,
      [`${prefix}settings`]: companySettings, [`${prefix}bankAccounts`]: bankAccounts, 
      [`${prefix}transactions`]: transactions, [`${prefix}contacts`]: contacts, [`${prefix}loans`]: loans,
      [`${prefix}offers`]: offers, [`${prefix}orders`]: orders, [`${prefix}services`]: serviceCatalog,
      [`${prefix}audit_logs`]: auditLogs, [`${prefix}notifications`]: notifications, [`${prefix}backups`]: backups
  }, prefix);

  // Chibi/Agent entfernt

  // Audit-Log Funktion
  const addAuditLog = (action: AuditLogEntry['action'], entityType: AuditLogEntry['entityType'], entityId?: string, entityName?: string, changes?: AuditLogEntry['changes']) => {
    const entry: AuditLogEntry = {
      id: `audit-${Date.now()}`,
      timestamp: new Date().toISOString(),
      userId: currentUser?.id || 'unknown',
      userName: currentUser?.name || 'Unbekannt',
      action,
      entityType,
      entityId,
      entityName,
      changes
    };
    setAuditLogs(prev => [entry, ...prev.slice(0, 999)]); // Max 1000 Einträge
    emitAuditChange('create', entry); // Zum Backend senden
  };

  // Notification Funktionen
  const addNotification = (type: SystemNotification['type'], category: SystemNotification['category'], title: string, message: string, link?: string) => {
    const notif: SystemNotification = {
      id: `notif-${Date.now()}`,
      timestamp: new Date().toISOString(),
      type,
      category,
      title,
      message,
      link,
      read: false
    };
    setNotifications(prev => [notif, ...prev]);
    emitNotificationChange('create', notif);
  };

  const markNotificationRead = (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  };

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const deleteNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  // Backup Funktionen
  const createBackup = async () => {
    try {
      const response = await fetch(`${getBackendBaseUrl()}/api/backup`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('authToken')}` }
      });
      if (response.ok) {
        const backup = await response.json();
        setBackups(prev => [backup, ...prev]);
        addNotification('success', 'backup', 'Backup erstellt', `Backup ${backup.filename} wurde erfolgreich erstellt.`);
        addAuditLog('create', 'backup', backup.id, backup.filename);
      }
    } catch (error) {
      addNotification('error', 'backup', 'Backup fehlgeschlagen', 'Das Backup konnte nicht erstellt werden.');
    }
  };

  const restoreBackup = async (backupId: string) => {
    try {
      const response = await fetch(`${getBackendBaseUrl()}/api/backup/${backupId}/restore`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('authToken')}` }
      });
      if (response.ok) {
        addNotification('success', 'backup', 'Backup wiederhergestellt', 'Das System wurde erfolgreich wiederhergestellt. Seite wird neu geladen...');
        addAuditLog('update', 'backup', backupId, 'Wiederherstellung');
        setTimeout(() => window.location.reload(), 2000);
      }
    } catch (error) {
      addNotification('error', 'backup', 'Wiederherstellung fehlgeschlagen', 'Das Backup konnte nicht wiederhergestellt werden.');
    }
  };

  const deleteBackup = (backupId: string) => {
    setBackups(prev => prev.filter(b => b.id !== backupId));
  };

  // Email Template Funktionen
  const saveEmailTemplate = (template: EmailTemplate) => {
    const updated = { ...template, updatedAt: new Date().toISOString() };
    setEmailTemplates(prev => {
      const exists = prev.some(t => t.id === template.id);
      if (exists) {
        return prev.map(t => t.id === template.id ? updated : t);
      } else {
        return [...prev, { ...updated, createdAt: new Date().toISOString() }];
      }
    });
    emitTemplateChange(emailTemplates.some(t => t.id === template.id) ? 'update' : 'create', updated);
    addAuditLog('update', 'settings', template.id, `E-Mail-Vorlage: ${template.name}`);
  };

  const deleteEmailTemplate = (id: string) => {
    setEmailTemplates(prev => prev.filter(t => t.id !== id));
    emitTemplateChange('delete', { id });
  };

  // Archive Document Funktionen
  const uploadArchiveDocument = async (file: File, metadata: Partial<ArchiveDocument>) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('metadata', JSON.stringify(metadata));
    
    try {
      const response = await fetch(`${getBackendBaseUrl()}/api/archive/upload`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('authToken')}` },
        body: formData
      });
      
      if (response.ok) {
        const doc = await response.json();
        setArchiveDocuments(prev => [doc, ...prev]);
        emitArchiveChange('create', doc);
        addAuditLog('create', 'settings', doc.id, `Dokument: ${doc.originalName}`);
        addNotification('success', 'system', 'Dokument hochgeladen', `${doc.originalName} wurde erfolgreich archiviert.`);
      } else {
        throw new Error('Upload failed');
      }
    } catch (error) {
      console.error('Upload error:', error);
      addNotification('error', 'system', 'Upload fehlgeschlagen', 'Das Dokument konnte nicht hochgeladen werden.');
      throw error;
    }
  };

  const deleteArchiveDocument = (id: string) => {
    const doc = archiveDocuments.find(d => d.id === id);
    setArchiveDocuments(prev => prev.filter(d => d.id !== id));
    emitArchiveChange('delete', { id });
    if (doc) {
      addAuditLog('delete', 'settings', id, `Dokument: ${doc.originalName}`);
    }
  };

  const updateArchiveDocument = (doc: ArchiveDocument) => {
    setArchiveDocuments(prev => prev.map(d => d.id === doc.id ? doc : d));
    emitArchiveChange('update', doc);
    addAuditLog('update', 'settings', doc.id, `Dokument: ${doc.originalName}`);
  };

  const addArchiveCategory = (category: ArchiveCategory) => {
    setArchiveCategories(prev => [...prev, category]);
    emitArchiveCategoryChange('create', category);
    addAuditLog('create', 'category', category.id, `Archiv-Kategorie: ${category.name}`);
  };

  const deleteArchiveCategory = (id: string) => {
    const cat = archiveCategories.find(c => c.id === id);
    setArchiveCategories(prev => prev.filter(c => c.id !== id));
    emitArchiveCategoryChange('delete', { id });
    addAuditLog('delete', 'category', id, `Archiv-Kategorie: ${cat?.name || id}`);
  };

  // ... helpers ... (mit WebSocket Emit für Echtzeit-Sync)
  const addInvoice = (inv: Invoice) => { 
    setInvoices(prev => [inv, ...prev]); 
    // WebSocket emit basierend auf Typ (mit prefix für Multi-Tenant!)
    const socketType = inv.type === 'incoming' ? 'invoice_incoming' : 'invoice_outgoing';
    socketService.emitDataChange(socketType, 'create', inv, prefix);
    addAuditLog('create', 'invoice', inv.id, `${inv.type === 'incoming' ? 'ER' : 'AR'} ${inv.number}`);
  };
  const addInvoiceSilent = (inv: Invoice) => {
    // Für Stapelimport: Nur State updaten, WebSocket batch am Ende
    setInvoices(prev => [inv, ...prev]);
    const socketType = inv.type === 'incoming' ? 'invoice_incoming' : 'invoice_outgoing';
    socketService.emitDataChange(socketType, 'create', inv, prefix);
  };
  const updateInvoice = (updatedInv: Invoice) => { 
    setInvoices(prev => prev.map(i => i.id === updatedInv.id ? updatedInv : i)); 
    const socketType = updatedInv.type === 'incoming' ? 'invoice_incoming' : 'invoice_outgoing';
    socketService.emitDataChange(socketType, 'update', updatedInv, prefix);
    addAuditLog('update', 'invoice', updatedInv.id, `${updatedInv.type === 'incoming' ? 'ER' : 'AR'} ${updatedInv.number}`);
  };
  const deleteInvoice = (id: string) => { 
    const inv = invoices.find(i => i.id === id);
    setInvoices(prev => prev.filter(i => i.id !== id)); 
    if (inv) {
      const socketType = inv.type === 'incoming' ? 'invoice_incoming' : 'invoice_outgoing';
      socketService.emitDataChange(socketType, 'delete', { id }, prefix);
      addAuditLog('delete', 'invoice', id, `${inv.type === 'incoming' ? 'ER' : 'AR'} ${inv.number}`);
      
      // Entferne Zuweisungen aus allen Transaktionen die diese Rechnung referenzieren
      console.log('🗑️ Lösche Rechnung:', inv.number, '- Prüfe', transactions.length, 'Transaktionen');
      
      transactions.forEach(tx => {
        let needsUpdate = false;
        let updatedTx = { ...tx };
        
        console.log('   Transaktion:', tx.id, 'linkedInvoiceId:', tx.linkedInvoiceId, 'assignments:', tx.assignments?.length || 0);
        
        // Prüfe linkedInvoiceId
        if (tx.linkedInvoiceId === id) {
          console.log('   → linkedInvoiceId Match! Entferne...');
          updatedTx.linkedInvoiceId = null as any;
          updatedTx.relatedInvoiceId = null as any;
          updatedTx.isAutoAssigned = false;
          needsUpdate = true;
        }
        
        // Prüfe assignments Array
        if (tx.assignments && tx.assignments.some(a => a.invoiceId === id)) {
          console.log('   → assignments Match! Entferne...');
          updatedTx.assignments = tx.assignments.filter(a => a.invoiceId !== id);
          if (updatedTx.assignments.length === 0) {
            updatedTx.isAutoAssigned = false;
          }
          needsUpdate = true;
        }
        
        if (needsUpdate) {
          console.log('   → Update Transaktion:', tx.id);
          setTransactions(prev => prev.map(t => t.id === tx.id ? updatedTx : t));
          emitTransactionChange('update', updatedTx);
        }
      });
    }
  };
  const handleDeleteCostCenter = (id: string) => { 
    const cc = costCenters.find(c => c.id === id);
    setCostCenters(prev => prev.filter(c => c.id !== id)); 
    emitCostCenterChange('delete', { id }); 
    addAuditLog('delete', 'costcenter', id, cc?.name || id);
  };
  const handleApproveCostCenter = (id: string, approverName: string) => { 
    const costCenter = costCenters.find(c => c.id === id);
    if (costCenter) {
      const updated = { ...costCenter, approvedBy: approverName };
      setCostCenters(prev => prev.map(c => c.id === id ? updated : c)); 
      emitCostCenterChange('update', updated);
      addAuditLog('update', 'costcenter', id, `${costCenter.name} genehmigt von ${approverName}`);
    }
  };
  const updateInvoiceStatus = (id: string, status: InvoiceStatus) => { 
    setInvoices(prev => prev.map(i => i.id === id ? { ...i, status } : i)); 
    const inv = invoices.find(i => i.id === id);
    if (inv) {
      const socketType = inv.type === 'incoming' ? 'invoice_incoming' : 'invoice_outgoing';
      socketService.emitDataChange(socketType, 'update', { ...inv, status }, prefix);
      addAuditLog('update', 'invoice', id, `${inv.number} Status: ${status}`);
    }
  };
  const handleApproveInvoice = (id: string, approvalData: ApprovalData) => { 
    setInvoices(prev => prev.map(i => i.id === id ? { ...i, status: InvoiceStatus.APPROVED, approvalData } : i)); 
    const inv = invoices.find(i => i.id === id);
    if (inv) {
      const socketType = inv.type === 'incoming' ? 'invoice_incoming' : 'invoice_outgoing';
      socketService.emitDataChange(socketType, 'update', { ...inv, status: InvoiceStatus.APPROVED, approvalData }, prefix);
      addAuditLog('update', 'invoice', id, `${inv.number} genehmigt von ${approvalData.approvedBy}`);
    }
  };
  const handleAddInvoiceComment = (id: string, text: string) => { 
    const comment: InvoiceComment = { id: `c-${Date.now()}`, text, author: currentUser?.name || 'Admin', date: new Date().toISOString().split('T')[0] }; 
    setInvoices(prev => prev.map(i => i.id === id ? { ...i, comments: [...(i.comments || []), comment] } : i)); 
    const inv = invoices.find(i => i.id === id);
    if (inv) {
      const socketType = inv.type === 'incoming' ? 'invoice_incoming' : 'invoice_outgoing';
      socketService.emitDataChange(socketType, 'update', { ...inv, comments: [...(inv.comments || []), comment] }, prefix);
      addAuditLog('update', 'invoice', id, `${inv.number} Kommentar hinzugefügt`);
    }
  };
  const updateInvoicePayment = (id: string, date: string, totalPaidAmount: number) => { 
    const inv = invoices.find(i => i.id === id);
    setInvoices(prev => prev.map(i => { 
      if (i.id === id) { 
        const newStatus = totalPaidAmount >= i.amount - 0.02 ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;
        return { 
          ...i, 
          paidDate: newStatus === InvoiceStatus.PAID ? date : i.paidDate, 
          paidAmount: totalPaidAmount, 
          status: newStatus 
        }; 
      } 
      return i; 
    })); 
    if (inv) {
      addAuditLog('update', 'invoice', id, `${inv.number} Zahlung: ${totalPaidAmount.toFixed(2)}€`);
    }
  };
  const handleBatchPayInvoices = (invoiceIds: string[], accountId: string) => { 
    invoiceIds.forEach(id => { 
      const inv = invoices.find(i => i.id === id); 
      if (inv) updateInvoicePayment(id, new Date().toISOString().split('T')[0], inv.amount); 
    }); 
    addAuditLog('update', 'invoice', invoiceIds.join(','), `Batch-Zahlung: ${invoiceIds.length} Rechnungen`);
  };
  const handleImportTransactions = (newTxs: BankTransaction[]) => { 
    // Transaktionen wurden bereits per REST API gespeichert (in Banking.tsx)
    // Hier nur noch State aktualisieren
    setTransactions(prev => [...newTxs, ...prev]); 
    // WebSocket Events für andere Clients
    newTxs.forEach(tx => emitTransactionChange('create', tx));
    addAuditLog('create', 'transaction', newTxs.map(t => t.id).join(','), `${newTxs.length} Transaktionen importiert`);
  };
  
  const handleUpdateTransaction = async (updatedTx: BankTransaction) => {
    // Sofort State aktualisieren für reaktive UI
    setTransactions(prev => prev.map(t => t.id === updatedTx.id ? updatedTx : t));
    
    // Per REST API persistent speichern
    try {
      const token = localStorage.getItem('authToken');
      const response = await fetch(`${getApiUrl()}/bank/transactions/${updatedTx.id}?prefix=${prefix}`, {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(updatedTx)
      });
      
      if (!response.ok) {
        console.error('❌ Transaktion Update fehlgeschlagen:', await response.text());
      } else {
        // WebSocket Event für andere Clients
        emitTransactionChange('update', updatedTx);
      }
    } catch (err) {
      console.error('❌ Transaktion Update Fehler:', err);
    }
  };
  
  const handleAddBankAccount = (account: BankAccount) => {
    setBankAccounts(prev => [...prev, account]);
    emitBankAccountChange('create', account);
    addAuditLog('create', 'bank_account', account.id, account.name);
  };
  
  const handleUpdateBankAccount = (updatedAccount: BankAccount) => {
    setBankAccounts(prev => prev.map(a => a.id === updatedAccount.id ? updatedAccount : a));
    emitBankAccountChange('update', updatedAccount);
    addAuditLog('update', 'bank_account', updatedAccount.id, updatedAccount.name);
  };
  
  const handleDeleteBankAccount = (accountId: string) => {
    const account = bankAccounts.find(a => a.id === accountId);
    setBankAccounts(prev => prev.filter(a => a.id !== accountId));
    emitBankAccountChange('delete', { id: accountId });
    addAuditLog('delete', 'bank_account', accountId, account?.name || accountId);
  };
  
  const handleDeleteTask = (id: string) => { 
    const task = tasks.find(t => t.id === id);
    setTasks(prev => prev.filter(t => t.id !== id)); 
    emitTaskChange('delete', { id });
    addAuditLog('delete', 'task', id, task?.title || id);
  };
  const handleUpdateTask = (updatedTask: Task) => { 
    setTasks(prev => prev.map(t => t.id === updatedTask.id ? updatedTask : t)); 
    emitTaskChange('update', updatedTask);
    addAuditLog('update', 'task', updatedTask.id, updatedTask.title);
  };

  // === AUDIT-GELOGGTE HANDLER FÜR ALLE MODULE ===
  
  // Kontakte
  const handleAddContact = (c: Contact) => { 
    setContacts([...contacts, c]); 
    emitContactChange('create', c); 
    addAuditLog('create', 'contact', c.id, c.name);
  };
  const handleUpdateContact = (c: Contact) => { 
    setContacts(prev => prev.map(contact => contact.id === c.id ? c : contact)); 
    emitContactChange('update', c); 
    addAuditLog('update', 'contact', c.id, c.name);
  };
  const handleDeleteContact = (id: string) => { 
    const contact = contacts.find(c => c.id === id);
    setContacts(prev => prev.filter(c => c.id !== id)); 
    emitContactChange('delete', { id }); 
    addAuditLog('delete', 'contact', id, contact?.name || id);
  };

  // Projekte
  const handleAddProject = (p: Project) => { 
    setProjects([...projects, p]); 
    emitProjectChange('create', p); 
    addAuditLog('create', 'project', p.id, p.name);
  };
  const handleUpdateProject = (p: Project) => { 
    setProjects(prev => prev.map(proj => proj.id === p.id ? p : proj)); 
    emitProjectChange('update', p); 
    addAuditLog('update', 'project', p.id, p.name);
  };
  const handleDeleteProject = (id: string) => { 
    const project = projects.find(p => p.id === id);
    setProjects(prev => prev.filter(p => p.id !== id)); 
    emitProjectChange('delete', { id }); 
    addAuditLog('delete', 'project', id, project?.name || id);
  };

  // Aufgaben (für Projects-Komponente)
  const handleAddTask = (t: Task) => { 
    setTasks([...tasks, t]); 
    emitTaskChange('create', t); 
    addAuditLog('create', 'task', t.id, t.title);
  };
  const handleToggleTask = (id: string) => { 
    const task = tasks.find(t => t.id === id); 
    if (task) { 
      const updated = { ...task, completed: !task.completed }; 
      setTasks(prev => prev.map(t => t.id === id ? updated : t)); 
      emitTaskChange('update', updated); 
      addAuditLog('update', 'task', id, `${task.title} ${updated.completed ? 'erledigt' : 'offen'}`);
    }
  };

  // Darlehen
  const handleAddLoan = (l: Loan) => { 
    setLoans([...loans, l]); 
    emitLoanChange('create', l); 
    addAuditLog('create', 'loan', l.id, l.name || `Darlehen ${l.amount}€`);
  };
  const handleUpdateLoan = (l: Loan) => { 
    setLoans(prev => prev.map(loan => loan.id === l.id ? l : loan)); 
    emitLoanChange('update', l); 
    addAuditLog('update', 'loan', l.id, l.name || `Darlehen ${l.amount}€`);
  };
  const handleDeleteLoan = (id: string) => { 
    const loan = loans.find(l => l.id === id);
    setLoans(prev => prev.filter(l => l.id !== id)); 
    emitLoanChange('delete', { id }); 
    addAuditLog('delete', 'loan', id, loan?.name || id);
  };

  // Angebote
  const handleAddOffer = (o: Offer) => { 
    setOffers([...offers, o]); 
    emitOfferChange('create', o);
    addAuditLog('create', 'offer', o.id, `Angebot ${o.number}`);
    // Budget aktualisieren wenn Angebot einem Projekt zugewiesen
    if (o.projectId) {
      const projectOffers = [...offers, o].filter(off => off.projectId === o.projectId);
      const newBudget = projectOffers.reduce((sum, off) => sum + (off.grossAmount || 0), 0);
      const project = projects.find(p => p.id === o.projectId);
      if (project) {
        const updatedProject = { ...project, budgetTotal: newBudget, updatedAt: new Date().toISOString() };
        setProjects(prev => prev.map(p => p.id === o.projectId ? updatedProject : p));
        emitProjectChange('update', updatedProject);
      }
    }
  };
  const handleUpdateOffer = (o: Offer) => { 
    setOffers(prev => prev.map(offer => offer.id === o.id ? o : offer)); 
    emitOfferChange('update', o);
    addAuditLog('update', 'offer', o.id, `Angebot ${o.number}`);
    // Budget aktualisieren wenn Angebot einem Projekt zugewiesen
    if (o.projectId) {
      const updatedOffers = offers.map(offer => offer.id === o.id ? o : offer);
      const projectOffers = updatedOffers.filter(off => off.projectId === o.projectId);
      const newBudget = projectOffers.reduce((sum, off) => sum + (off.grossAmount || 0), 0);
      const project = projects.find(p => p.id === o.projectId);
      if (project) {
        const updatedProject = { ...project, budgetTotal: newBudget, updatedAt: new Date().toISOString() };
        setProjects(prev => prev.map(p => p.id === o.projectId ? updatedProject : p));
        emitProjectChange('update', updatedProject);
      }
    }
  };
  const handleDeleteOffer = (id: string) => { 
    const offer = offers.find(o => o.id === id);
    setOffers(prev => prev.filter(o => o.id !== id)); 
    emitOfferChange('delete', { id }); 
    addAuditLog('delete', 'offer', id, offer?.number || id);
  };

  // Aufträge
  const handleAddOrder = (o: Order) => { 
    setOrders([...orders, o]); 
    emitOrderChange('create', o); 
    addAuditLog('create', 'order', o.id, `Auftrag ${o.number}`);
  };
  const handleUpdateOrder = (o: Order) => { 
    setOrders(prev => prev.map(order => order.id === o.id ? o : order)); 
    emitOrderChange('update', o); 
    addAuditLog('update', 'order', o.id, `Auftrag ${o.number}`);
  };
  const handleDeleteOrder = (id: string) => { 
    const order = orders.find(o => o.id === id);
    setOrders(prev => prev.filter(o => o.id !== id)); 
    emitOrderChange('delete', { id }); 
    addAuditLog('delete', 'order', id, order?.number || id);
  };

  // Kostenstellen
  const handleAddCostCenter = (c: CostCenter) => { 
    setCostCenters([...costCenters, c]); 
    emitCostCenterChange('create', c); 
    addAuditLog('create', 'costcenter', c.id, c.name);
  };

  // Kategorien
  const handleAddCategory = (c: string) => { 
    setCategories([...categories, c]); 
    emitCategoryChange('create', { id: Date.now().toString(), name: c }); 
    addAuditLog('create', 'category', c, c);
  };
  const handleDeleteCategory = (cat: string) => { 
    setCategories(prev => prev.filter(c => c !== cat)); 
    emitCategoryChange('delete', { name: cat }); 
    addAuditLog('delete', 'category', cat, cat);
  };
  const handleUpdateCategory = (oldName: string, newName: string) => { 
    setCategories(prev => prev.map(c => c === oldName ? newName : c)); 
    emitCategoryChange('update', { oldName, newName }); 
    addAuditLog('update', 'category', oldName, `${oldName} → ${newName}`);
  };

  // Rechnungen in Accounting
  const handleAccountingUpdateInvoice = (inv: Invoice) => { 
    setInvoices(prev => prev.map(i => i.id === inv.id ? inv : i)); 
    emitInvoiceChange('update', inv); 
    addAuditLog('update', 'invoice', inv.id, `${inv.number} (Buchhaltung)`);
  };

  return (
    <Layout 
        activePage={activePage} 
        onNavigate={navigateTo} 
        invoices={invoices} 
        projects={projects}
        contacts={contacts}
        offers={offers}
        orders={orders}
        loans={loans}
        tasks={tasks}
        userRole={currentUser?.role} 
        onLogout={onLogout} 
        currentUser={currentUser} 
        companySettings={companySettings}
        companies={companies}
        currentCompany={activeCompany}
        onChangeCompany={onChangeCompany}
        onCreateCompany={onCreateCompany}
        onDeleteCompany={onDeleteCompany}
        onEditCompany={onEditCompany}
        unreadNotifications={notifications.filter(n => !n.read).length}
    >
      {activePage === 'dashboard' && <>
        {!companySettings.aiApiKey && <div className="mb-4 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-xl p-5">
          <div className="flex items-start gap-4">
            <div className="text-3xl">🤖</div>
            <div className="flex-1">
              <h3 className="font-bold text-amber-900 text-lg mb-1">KI-Funktionen aktivieren</h3>
              <p className="text-amber-800 text-sm mb-3">Bitte tragen Sie Ihren eigenen KI API-Key ein, um folgende Funktionen zu nutzen:</p>
              <ul className="text-sm text-amber-700 mb-4 space-y-1">
                <li>✦ <strong>Automatische KI-Erkennung</strong> — Eingangsrechnungen werden automatisch analysiert</li>
                <li>✦ <strong>Ausgangsrechnungen</strong> — KI-gestützte Rechnungserstellung</li>
                <li>✦ <strong>KI-Posteingang</strong> — Intelligente E-Mail-Verarbeitung</li>
              </ul>
              <button onClick={() => navigateTo('system')} className="px-4 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700">Einstellungen → KI-Key eintragen</button>
              <p className="text-xs text-amber-600 mt-2">Noch keinen Key? → <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" className="underline font-medium">Kostenlos bei Google AI Studio erstellen</a></p>
            </div>
          </div>
        </div>}
        <Dashboard invoices={invoices} projects={projects} onNavigate={navigateTo} allowedModules={currentUser?.allowedModules} />
      </>}
      {activePage === 'contacts' && <Contacts contacts={contacts} onAddContact={handleAddContact} onUpdateContact={handleUpdateContact} onDeleteContact={handleDeleteContact} />}
      {activePage === 'projects' && <Projects invoices={invoices} projects={projects} onAddProject={handleAddProject} onUpdateProject={handleUpdateProject} onDeleteProject={handleDeleteProject} tasks={tasks} onAddTask={handleAddTask} onToggleTask={handleToggleTask} companySettings={companySettings} categories={categories} contacts={contacts} offers={offers} prefix={prefix} />}
      {activePage === 'loans' && <Loans loans={loans} contacts={contacts} companySettings={companySettings} onAddLoan={handleAddLoan} onUpdateLoan={handleUpdateLoan} onDeleteLoan={handleDeleteLoan} prefix={prefix} />}
      
      {/* Banking gets updated props for reconciliation */}
      {activePage === 'banking' && <Banking 
        accounts={bankAccounts} 
        transactions={transactions} 
        invoices={invoices.filter(i => i.type === 'incoming')} 
        outgoingInvoices={invoices.filter(i => i.type === 'outgoing')}
        onPayInvoice={handleBatchPayInvoices} 
        onImportTransactions={handleImportTransactions} 
        onUpdateTransaction={handleUpdateTransaction}
        onUpdateInvoice={updateInvoice}
        onAddAccount={handleAddBankAccount}
        onUpdateAccount={handleUpdateBankAccount}
        onDeleteAccount={handleDeleteBankAccount}
        companySettings={companySettings}
        prefix={prefix}
        currentUser={currentUser ? { id: currentUser.id, name: currentUser.name, role: currentUser.role } : undefined}
      />}
      
      {activePage === 'inbox' && <AIInbox 
        onInvoiceCreated={addInvoice} 
        companySettings={companySettings} 
        onNavigate={navigateTo}
        addAuditLog={addAuditLog}
        dbPrefix={prefix}
        onUpdateCompanySettings={(settings) => {
          const withTimestamp = { ...settings, updatedAt: new Date().toISOString() };
          setCompanySettings(withTimestamp);
          emitSettingsChange('update', withTimestamp);
        }}
      />}
      
      {activePage === 'offers' && (
          <Offers 
              offers={offers}
              orders={orders}
              invoices={invoices}
              contacts={contacts}
              projects={projects}
              companySettings={companySettings}
              onUpdateCompanySettings={(settings) => { setCompanySettings(settings); emitSettingsChange('update', settings); }}
              serviceCatalog={serviceCatalog}
              onUpdateServiceCatalog={(catalog) => { setServiceCatalog(catalog); catalog.forEach(s => emitServiceChange('update', s)); addAuditLog('update', 'settings', 'serviceCatalog', 'Leistungskatalog aktualisiert'); }}
              onAddOffer={handleAddOffer}
              onUpdateOffer={handleUpdateOffer}
              onDeleteOffer={handleDeleteOffer}
              onAddOrder={handleAddOrder}
              onUpdateOrder={handleUpdateOrder}
              onDeleteOrder={handleDeleteOrder}
              onAddInvoice={addInvoice}
              prefix={prefix}
          />
      )}

      {activePage === 'invoices' && (
          <Invoices 
              invoices={invoices.filter(i => i.type === 'incoming')} 
              onAddInvoice={addInvoice} 
              onDeleteInvoice={deleteInvoice} 
              onUpdateStatus={updateInvoiceStatus} 
              onApproveInvoice={handleApproveInvoice} 
              onUpdatePayment={updateInvoicePayment} 
              onUpdateInvoice={updateInvoice} 
              onAddComment={handleAddInvoiceComment} 
              onAddContact={handleAddContact}
              costCenters={costCenters} 
              categories={categories} 
              projects={projects} 
              contacts={contacts} 
              userRole={currentUser?.role} 
              currentUser={currentUser} 
              companySettings={companySettings}
              transactions={transactions}
              prefix={prefix}
          />
      )}
      
      {activePage === 'outgoing' && (
          <OutgoingInvoices 
              invoices={invoices.filter(i => i.type === 'outgoing')} 
              projects={projects} 
              offers={offers}
              transactions={transactions}
              onAddInvoice={addInvoice} 
              onUpdateInvoice={updateInvoice} 
              onDeleteInvoice={deleteInvoice} 
              onUpdateOffer={handleUpdateOffer}
              companySettings={companySettings}
              onUpdateCompanySettings={(settings) => { setCompanySettings(settings); emitSettingsChange('update', settings); }}
              contacts={contacts}
              addAuditLog={addAuditLog}
              prefix={prefix}
              serviceCatalog={serviceCatalog}
          />
      )}
      
      {activePage === 'dunning' && (
          <DunningManagement
              invoices={invoices}
              contacts={contacts}
              companySettings={companySettings}
              onUpdateInvoice={updateInvoice}
              onUpdateSettings={(settings) => { 
                  setCompanySettings(settings); 
                  emitSettingsChange('update', settings); 
                  addAuditLog('update', 'settings', 'dunning', 'Mahnwesen-Einstellungen aktualisiert');
              }}
          />
      )}
      
      {activePage === 'accounting' && <Accounting 
        invoices={invoices} 
        costCenters={costCenters} 
        projects={projects} 
        onAddCostCenter={handleAddCostCenter} 
        onDeleteCostCenter={handleDeleteCostCenter} 
        onApproveCostCenter={handleApproveCostCenter} 
        categories={categories} 
        onAddCategory={handleAddCategory} 
        onDeleteCategory={handleDeleteCategory}
        onUpdateCategory={handleUpdateCategory}
        onUpdateInvoice={handleAccountingUpdateInvoice}
        currentUser={currentUser} 
      />}
      
      {activePage === 'tax' && (
          <TaxConsultant 
              invoices={invoices}
              assets={assets}
              employees={employees}
              payslips={payslips}
              companySettings={companySettings} 
          />
      )}

      {activePage === 'tasks' && <Tasks tasks={tasks} onAddTask={handleAddTask} onToggleTask={handleToggleTask} onDeleteTask={handleDeleteTask} onUpdateTask={handleUpdateTask} prefix={prefix} />}
      
      {activePage === 'archive' && (
          <DocumentArchive
              documents={archiveDocuments}
              categories={archiveCategories}
              invoices={invoices}
              costCenters={costCenters}
              contacts={contacts}
              offers={offers}
              orders={orders}
              onUploadDocument={uploadArchiveDocument}
              onDeleteDocument={deleteArchiveDocument}
              onUpdateDocument={updateArchiveDocument}
              onAddCategory={addArchiveCategory}
              onDeleteCategory={deleteArchiveCategory}
              dbPrefix={prefix}
          />
      )}

      {activePage === 'payroll' && (
          <Payroll
              employees={employees}
              payslips={payslips}
              costCenters={costCenters}
              companySettings={companySettings}
              onAddEmployee={(emp) => { setEmployees([...employees, emp]); emitEmployeeChange('create', emp); }}
              onUpdateEmployee={(emp) => { setEmployees(employees.map(e => e.id === emp.id ? emp : e)); emitEmployeeChange('update', emp); }}
              onDeleteEmployee={(id) => { setEmployees(employees.filter(e => e.id !== id)); emitEmployeeChange('delete', { id }); }}
              onAddPayslip={(ps) => { setPayslips([...payslips, ps]); emitPayslipChange('create', ps); }}
              onUpdatePayslip={(ps) => { setPayslips(payslips.map(p => p.id === ps.id ? ps : p)); emitPayslipChange('update', ps); }}
              onDeletePayslip={(id) => { setPayslips(payslips.filter(p => p.id !== id)); emitPayslipChange('delete', { id }); }}
              prefix={prefix}
          />
      )}

      {activePage === 'assets' && (
          <AssetRegister
              assets={assets}
              invoices={invoices}
              projects={projects}
              costCenters={costCenters}
              companySettings={companySettings}
              onAddAsset={(asset) => { setAssets([...assets, asset]); emitAssetChange('create', asset); }}
              onUpdateAsset={(asset) => { setAssets(assets.map(a => a.id === asset.id ? asset : a)); emitAssetChange('update', asset); }}
              onDeleteAsset={(id) => { setAssets(assets.filter(a => a.id !== id)); emitAssetChange('delete', { id }); }}
              prefix={prefix}
          />
      )}

      {activePage === 'audit' && (
          <AuditLog 
              auditLogs={auditLogs}
              notifications={notifications}
              backups={backups}
              emailTemplates={emailTemplates}
              currentUser={currentUser}
              userRole={currentUser?.role}
              onCreateBackup={createBackup}
              onRestoreBackup={restoreBackup}
              onDeleteBackup={deleteBackup}
              onMarkNotificationRead={markNotificationRead}
              onMarkAllNotificationsRead={markAllNotificationsRead}
              onDeleteNotification={deleteNotification}
              onSaveEmailTemplate={saveEmailTemplate}
              onDeleteEmailTemplate={deleteEmailTemplate}
              onClearAuditLog={() => setAuditLogs([])}
              prefix={prefix}
          />
      )}

      {/* WIRED SYSTEM COMPONENT */}
      {activePage === 'system' && (
          <System 
              onFactoryReset={() => { localStorage.clear(); window.location.reload(); }} 
              userRole={currentUser?.role} 
              companySettings={companySettings} 
              onUpdateCompanySettings={(settings) => { 
                const withTimestamp = { ...settings, updatedAt: new Date().toISOString() };
                setCompanySettings(withTimestamp); 
                emitSettingsChange('update', withTimestamp); 
              }} 
              users={users}
              companies={companies}
              onAddUser={onAddUser}
              onEditUser={onEditUser}
              onDeleteUser={onDeleteUser}
          />
      )}
      
      {/* Chibi/KI-Widget entfernt */}
    </Layout>
  );
}

// --- MAIN APP SHELL (Handles Auth & Company Selection) ---
export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  
  // GLOBAL USER STATE - mit WebSocket sync
  const [users, setUsers, emitUserChange] = usePersistentState<User[]>('global_users', MOCK_USERS, 'user');

  // Companies Management - mit WebSocket sync
  const [companies, setCompanies, emitCompanyChange] = usePersistentState<Company[]>('global_companies', [
      { id: 'default', name: 'Hauptfirma', dbPrefix: 'nexgen_', created: '2024-01-01' }
  ], 'company');
  const [activeCompanyId, setActiveCompanyId] = usePersistentState<string>('global_active_company_id', 'default');

  // ============================================
  // COMPANIES VOM SERVER LADEN (mit Berechtigungen)
  // ============================================
  useEffect(() => {
    const loadCompanies = async () => {
      if (!isAuthenticated) return;
      
      try {
        const response = await authFetch('/api/companies');
        if (response.ok) {
          const serverCompanies = await response.json();
          if (Array.isArray(serverCompanies) && serverCompanies.length > 0) {
            console.log(`🏢 ${serverCompanies.length} Firma(en) geladen (nur berechtigte)`);
            setCompanies(serverCompanies);
            
            // Prüfe ob aktive Firma noch in der Liste ist
            const activeStillAllowed = serverCompanies.some((c: Company) => c.id === activeCompanyId);
            if (!activeStillAllowed && serverCompanies.length > 0) {
              // Wechsle zur ersten erlaubten Firma
              console.log('⚠️ Aktive Firma nicht mehr erlaubt, wechsle zu:', serverCompanies[0].name);
              setActiveCompanyId(serverCompanies[0].id);
            }
          }
        }
      } catch (error) {
        console.error('❌ Fehler beim Laden der Firmen:', error);
      }
    };
    
    loadCompanies();
  }, [isAuthenticated, currentUser?.id]);

  useEffect(() => {
      const validateSession = async () => {
        // ── SSO CHECK: Token aus URL von SaaS//HQ Portal ──
        const urlParams = new URLSearchParams(window.location.search);
        const ssoToken = urlParams.get('sso_token');
        if (ssoToken) {
          window.history.replaceState({}, '', window.location.pathname + window.location.hash);
          try {
            const ssoRes = await fetch(`${getApiUrl()}/auth/sso`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sso_token: ssoToken })
            });
            if (ssoRes.ok) {
              const ssoData = await ssoRes.json();
              if (ssoData.token && ssoData.user) {
                localStorage.setItem('authToken', ssoData.token);
                localStorage.setItem('nexgen_session_user', JSON.stringify(ssoData.user));
                setCurrentUser(ssoData.user);
                setIsAuthenticated(true);
                if (ssoData.isFirstLogin || !ssoData.credentialsSetup) {
                  
                }
                console.log('🔐 SSO Login erfolgreich:', ssoData.user.name);
                return;
              }
            }
          } catch (err) {
            console.log('SSO validation failed, falling back to normal auth');
          }
        }

        // ── Normal session check ──
        const savedUser = localStorage.getItem('nexgen_session_user');
        if (savedUser) {
          try {
            // Validiere Session gegen Server
            const response = await fetch(`${getApiUrl()}/auth/validate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ user: JSON.parse(savedUser) })
            });
            
            if (response.ok) {
              const data = await response.json();
              if (data.valid) {
                setCurrentUser(JSON.parse(savedUser));
                setIsAuthenticated(true);
                return;
              }
            }
          } catch (err) {
            console.log('Session validation failed, requiring login');
          }
          // Session ungültig - entfernen und Login zeigen
          localStorage.removeItem('nexgen_session_user');
        }
        setIsAuthenticated(false);
      };
      
      validateSession();
  }, []);

  const handleLogin = (user: User) => {
      setCurrentUser(user);
      setIsAuthenticated(true);
      localStorage.setItem('nexgen_session_user', JSON.stringify(user));
  };

  const handleLogout = () => {
      setCurrentUser(null);
      setIsAuthenticated(false);
      localStorage.removeItem('nexgen_session_user');
  };

  // USER MANAGEMENT HANDLERS
  const handleAddUser = (newUser: User) => {
      setUsers(prev => [...prev, newUser]);
      emitUserChange('create', newUser);
  };

  const handleEditUser = (updatedUser: User) => {
      setUsers(prev => prev.map(u => u.id === updatedUser.id ? updatedUser : u));
      emitUserChange('update', updatedUser);
  };

  const handleDeleteUser = (userId: string) => {
      setUsers(prev => prev.filter(u => u.id !== userId));
      emitUserChange('delete', { id: userId });
  };

  const handleCreateCompany = (name: string) => {
      if (currentUser?.role !== 'admin') return alert("Nur Administratoren können Firmen anlegen.");
      
      const newId = `comp_${Date.now()}`;
      const newCompany: Company = {
          id: newId,
          name: name,
          dbPrefix: `tenant_${newId}_`,
          created: new Date().toISOString().split('T')[0]
      };
      
      setCompanies([...companies, newCompany]);
      emitCompanyChange('create', newCompany);
      setActiveCompanyId(newId);
  };

  const handleDeleteCompany = async (id: string) => {
      if (currentUser?.role !== 'admin') return alert("Nur Administratoren können Firmen löschen.");
      
      const company = companies.find(c => c.id === id);
      if (!company) return;
      
      // Hauptfirma (nexgen) darf nicht gelöscht werden
      if (company.dbPrefix === 'nexgen_') {
          return alert("Die Hauptfirma kann nicht gelöscht werden.");
      }
      
      try {
          const response = await authFetch(`/api/companies/${id}`, {
              method: 'DELETE'
          });
          
          if (response.ok) {
              // Aus State entfernen
              setCompanies(companies.filter(c => c.id !== id));
              
              // Wenn aktive Firma gelöscht wurde, zur Hauptfirma wechseln
              if (activeCompanyId === id) {
                  const mainCompany = companies.find(c => c.dbPrefix === 'nexgen_');
                  if (mainCompany) setActiveCompanyId(mainCompany.id);
              }
              
              alert(`Mandant "${company.name}" wurde vollständig gelöscht.`);
          } else {
              const data = await response.json();
              alert(`Fehler: ${data.error || 'Unbekannter Fehler'}`);
          }
      } catch (error) {
          console.error('Fehler beim Löschen:', error);
          alert('Fehler beim Löschen des Mandanten');
      }
  };

  const handleEditCompany = async (id: string, newName: string) => {
      if (currentUser?.role !== 'admin') return alert("Nur Administratoren können Firmennamen ändern.");
      
      const company = companies.find(c => c.id === id);
      if (!company) return;
      
      try {
          const response = await authFetch(`/api/companies/${id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...company, name: newName })
          });
          
          if (response.ok) {
              const updatedCompany = await response.json();
              setCompanies(companies.map(c => c.id === id ? updatedCompany : c));
              emitCompanyChange('update', updatedCompany);
          } else {
              const data = await response.json();
              alert(`Fehler: ${data.error || 'Unbekannter Fehler'}`);
          }
      } catch (error) {
          console.error('Fehler beim Bearbeiten:', error);
          alert('Fehler beim Bearbeiten des Firmennamens');
      }
  };

  const activeCompany = companies.find(c => c.id === activeCompanyId) || companies[0];

  if (!isAuthenticated) {
      return <Login users={users} onLogin={handleLogin} companyName="AxionShell" />;
  }

  return (
      <div className="app-root">
          <Workspace 
              key={activeCompanyId} 
              currentUser={currentUser}
              onLogout={handleLogout}
              activeCompany={activeCompany}
              companies={companies}
              onChangeCompany={setActiveCompanyId}
              onCreateCompany={handleCreateCompany}
              onDeleteCompany={handleDeleteCompany}
              onEditCompany={handleEditCompany}
              // PASS USER HANDLERS
              users={users}
              onAddUser={handleAddUser}
              onEditUser={handleEditUser}
              onDeleteUser={handleDeleteUser}
          />
      </div>
  );
}
