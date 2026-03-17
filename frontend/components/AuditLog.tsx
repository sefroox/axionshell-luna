
import React, { useState, useMemo } from 'react';
import { AuditLogEntry, SystemNotification, BackupInfo, EmailTemplate } from '../types';
import { 
    History, Shield, Download, Upload, Search, Filter, 
    User, FileText, FolderOpen, Users, Settings, Bell,
    AlertTriangle, CheckCircle, Info, XCircle, Trash2,
    Calendar, Clock, ChevronDown, RefreshCw, Database,
    Mail, Edit3, Save, Plus, Eye, Copy, FileSpreadsheet
} from 'lucide-react';
import { exportToCSV, exportToExcel } from '../services/exportService';
import { getApiUrl, authFetch } from '../services/apiService';

interface AuditLogProps {
    auditLogs: AuditLogEntry[];
    notifications: SystemNotification[];
    backups: BackupInfo[];
    emailTemplates: EmailTemplate[];
    currentUser?: { id: string; name: string; role?: string };
    userRole?: string;
    onCreateBackup: () => Promise<void>;
    onRestoreBackup: (backupId: string) => Promise<void>;
    onDeleteBackup: (backupId: string) => void;
    onMarkNotificationRead: (id: string) => void;
    onMarkAllNotificationsRead: () => void;
    onDeleteNotification: (id: string) => void;
    onSaveEmailTemplate: (template: EmailTemplate) => void;
    onDeleteEmailTemplate: (id: string) => void;
    onClearAuditLog?: () => void;
    prefix?: string;
}

const DEFAULT_TEMPLATES: Omit<EmailTemplate, 'id' | 'createdAt' | 'updatedAt'>[] = [
    {
        name: 'Zahlungserinnerung',
        type: 'dunning_reminder',
        subject: 'Freundliche Zahlungserinnerung - Rechnung {invoiceNumber}',
        body: `Sehr geehrte Damen und Herren,

wir möchten Sie freundlich daran erinnern, dass die Rechnung {invoiceNumber} vom {invoiceDate} über {amount} seit dem {dueDate} zur Zahlung fällig ist.

Sollte sich Ihre Zahlung mit diesem Schreiben überschnitten haben, betrachten Sie diese Erinnerung bitte als gegenstandslos.

Bei Fragen stehen wir Ihnen gerne zur Verfügung.

Mit freundlichen Grüßen
{companyName}`,
        isDefault: true
    },
    {
        name: '1. Mahnung',
        type: 'dunning_1',
        subject: '1. Mahnung - Rechnung {invoiceNumber}',
        body: `Sehr geehrte Damen und Herren,

trotz unserer Zahlungserinnerung konnten wir leider noch keinen Zahlungseingang für folgende Rechnung feststellen:

Rechnungsnummer: {invoiceNumber}
Rechnungsdatum: {invoiceDate}
Fällig seit: {dueDate}
Offener Betrag: {amount}
Mahngebühr: {dunningFee}
Gesamtbetrag: {totalAmount}

Wir bitten Sie, den ausstehenden Betrag innerhalb von 7 Tagen auf unser Konto zu überweisen.

IBAN: {iban}
BIC: {bic}
Verwendungszweck: {invoiceNumber}

Mit freundlichen Grüßen
{companyName}`,
        isDefault: true
    },
    {
        name: '2. Mahnung (Letzte Warnung)',
        type: 'dunning_2',
        subject: 'DRINGEND: 2. Mahnung - Rechnung {invoiceNumber}',
        body: `Sehr geehrte Damen und Herren,

trotz unserer bisherigen Mahnungen ist die Rechnung {invoiceNumber} weiterhin unbezahlt.

Rechnungsnummer: {invoiceNumber}
Ursprünglicher Betrag: {originalAmount}
Mahngebühren: {totalDunningFees}
Gesamtforderung: {totalAmount}

Dies ist unsere letzte Mahnung vor Einleitung rechtlicher Schritte.

Bitte überweisen Sie den Gesamtbetrag innerhalb von 7 Tagen. Andernfalls werden wir die Forderung an unseren Rechtsanwalt bzw. ein Inkassounternehmen übergeben. Die dadurch entstehenden zusätzlichen Kosten gehen zu Ihren Lasten.

Mit freundlichen Grüßen
{companyName}`,
        isDefault: true
    },
    {
        name: 'Inkasso-Ankündigung',
        type: 'dunning_legal',
        subject: 'Übergabe an Rechtsanwalt - Rechnung {invoiceNumber}',
        body: `Sehr geehrte Damen und Herren,

da Sie trotz mehrfacher Mahnungen die Rechnung {invoiceNumber} nicht beglichen haben, sehen wir uns gezwungen, die Angelegenheit an unseren Rechtsanwalt zu übergeben.

Gesamtforderung inkl. Mahngebühren: {totalAmount}

Ab sofort werden alle weiteren Kosten (Anwalts- und Gerichtskosten) zu Ihrer Last berechnet.

Letzte Möglichkeit: Überweisen Sie den Gesamtbetrag innerhalb von 3 Werktagen, um die Übergabe noch abzuwenden.

{companyName}`,
        isDefault: true
    },
    {
        name: 'Zahlungserinnerung (vor Fälligkeit)',
        type: 'payment_reminder',
        subject: 'Erinnerung: Rechnung {invoiceNumber} wird in 3 Tagen fällig',
        body: `Sehr geehrte Damen und Herren,

wir möchten Sie daran erinnern, dass die Rechnung {invoiceNumber} über {amount} am {dueDate} zur Zahlung fällig wird.

Bankverbindung:
IBAN: {iban}
BIC: {bic}
Verwendungszweck: {invoiceNumber}

Vielen Dank für Ihre prompte Zahlung.

Mit freundlichen Grüßen
{companyName}`,
        isDefault: true
    }
];

const AuditLog: React.FC<AuditLogProps> = ({
    auditLogs,
    notifications,
    backups,
    emailTemplates,
    currentUser,
    userRole,
    onCreateBackup,
    onRestoreBackup,
    onDeleteBackup,
    onMarkNotificationRead,
    onMarkAllNotificationsRead,
    onDeleteNotification,
    onSaveEmailTemplate,
    onDeleteEmailTemplate,
    onClearAuditLog,
    prefix = 'nexgen_'
}) => {
    // Helper für API URLs mit Prefix
    const appendPrefix = (url: string) => {
        const separator = url.includes('?') ? '&' : '?';
        return `${url}${separator}prefix=${encodeURIComponent(prefix)}`;
    };

    const [activeTab, setActiveTab] = useState<'audit' | 'notifications' | 'backups' | 'templates'>('audit');
    const [searchQuery, setSearchQuery] = useState('');
    const [filterAction, setFilterAction] = useState<string>('all');
    const [filterEntity, setFilterEntity] = useState<string>('all');
    const [dateRange, setDateRange] = useState<'today' | 'week' | 'month' | 'all'>('week');
    const [isCreatingBackup, setIsCreatingBackup] = useState(false);
    const [exportProgress, setExportProgress] = useState<{received: number, phase: string} | null>(null);
    const [isRestoring, setIsRestoring] = useState<string | null>(null);
    const [uploadProgress, setUploadProgress] = useState<{current: number, total: number, phase: string} | null>(null);
    const [editingTemplate, setEditingTemplate] = useState<EmailTemplate | null>(null);
    const [showTemplateModal, setShowTemplateModal] = useState(false);
    const [isClearing, setIsClearing] = useState(false);

    // Audit-Log leeren (nur Admin)
    const handleClearAuditLog = async () => {
        if (!confirm(`Bist du sicher, dass du alle ${auditLogs.length} Audit-Log Einträge unwiderruflich löschen möchtest?`)) {
            return;
        }
        
        setIsClearing(true);
        try {
            const response = await authFetch(appendPrefix(`${getApiUrl()}/audit-logs/clear/all`), {
                method: 'DELETE'
            });
            
            if (response.ok) {
                const data = await response.json();
                alert(`✅ ${data.deleted} Audit-Log Einträge wurden gelöscht.`);
                if (onClearAuditLog) onClearAuditLog();
            } else {
                const err = await response.json();
                alert(`❌ Fehler: ${err.error}`);
            }
        } catch (error) {
            console.error('Fehler beim Leeren:', error);
            alert('❌ Fehler beim Leeren des Audit-Logs');
        }
        setIsClearing(false);
    };

    // Filter audit logs
    const filteredLogs = useMemo(() => {
        let logs = [...auditLogs];
        
        // Date filter
        const now = new Date();
        if (dateRange === 'today') {
            const today = now.toISOString().split('T')[0];
            logs = logs.filter(l => l.timestamp.startsWith(today));
        } else if (dateRange === 'week') {
            const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            logs = logs.filter(l => new Date(l.timestamp) >= weekAgo);
        } else if (dateRange === 'month') {
            const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            logs = logs.filter(l => new Date(l.timestamp) >= monthAgo);
        }
        
        // Action filter
        if (filterAction !== 'all') {
            logs = logs.filter(l => l.action === filterAction);
        }
        
        // Entity filter
        if (filterEntity !== 'all') {
            logs = logs.filter(l => l.entityType === filterEntity);
        }
        
        // Search
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            logs = logs.filter(l => 
                l.userName?.toLowerCase().includes(q) ||
                l.entityName?.toLowerCase().includes(q) ||
                l.entityId?.toLowerCase().includes(q)
            );
        }
        
        return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }, [auditLogs, dateRange, filterAction, filterEntity, searchQuery]);

    // Unread notifications count
    const unreadCount = notifications.filter(n => !n.read).length;

    // Get icon for entity type
    const getEntityIcon = (type: string) => {
        switch (type) {
            case 'invoice': return <FileText className="w-4 h-4" />;
            case 'contact': return <Users className="w-4 h-4" />;
            case 'project': return <FolderOpen className="w-4 h-4" />;
            case 'user': return <User className="w-4 h-4" />;
            case 'settings': return <Settings className="w-4 h-4" />;
            case 'dunning': return <AlertTriangle className="w-4 h-4" />;
            case 'backup': return <Database className="w-4 h-4" />;
            default: return <FileText className="w-4 h-4" />;
        }
    };

    // Get action color
    const getActionColor = (action: string) => {
        switch (action) {
            case 'create': return 'bg-green-100 text-green-800';
            case 'update': return 'bg-blue-100 text-blue-800';
            case 'delete': return 'bg-red-100 text-red-800';
            case 'login': return 'bg-purple-100 text-purple-800';
            case 'logout': return 'bg-slate-100 text-slate-800';
            case 'export': return 'bg-amber-100 text-amber-800';
            case 'email_sent': return 'bg-cyan-100 text-cyan-800';
            default: return 'bg-slate-100 text-slate-800';
        }
    };

    // Get notification icon
    const getNotificationIcon = (type: string) => {
        switch (type) {
            case 'success': return <CheckCircle className="w-5 h-5 text-green-500" />;
            case 'warning': return <AlertTriangle className="w-5 h-5 text-amber-500" />;
            case 'error': return <XCircle className="w-5 h-5 text-red-500" />;
            default: return <Info className="w-5 h-5 text-blue-500" />;
        }
    };

    // Handle backup creation - Download ZIP from server with progress
    const handleCreateBackup = async () => {
        setIsCreatingBackup(true);
        setExportProgress({ received: 0, phase: 'Backup wird erstellt...' });
        try {
            const token = localStorage.getItem('authToken');
            
            // Schritt 1: ZIP auf dem Server erstellen (schnell, kein Timeout)
            const createRes = await fetch(appendPrefix(`${getApiUrl()}/backup/create`), {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });
            
            if (!createRes.ok) {
                const err = await createRes.json();
                throw new Error(err.error || 'Backup-Erstellung fehlgeschlagen');
            }
            
            const { backupId, filename, size } = await createRes.json();
            const totalMb = (size / 1024 / 1024).toFixed(1);
            setExportProgress({ received: 0, phase: `Herunterladen... (${totalMb} MB)` });
            
            // Schritt 2: ZIP vom Server herunterladen
            const downloadRes = await fetch(appendPrefix(`${getApiUrl()}/backup/download/${backupId}`), {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            
            if (!downloadRes.ok) throw new Error('Download fehlgeschlagen');
            
            const reader = downloadRes.body?.getReader();
            if (reader) {
                const chunks: Uint8Array[] = [];
                let received = 0;
                
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    chunks.push(value);
                    received += value.length;
                    const mb = (received / 1024 / 1024).toFixed(1);
                    const pct = size > 0 ? Math.round((received / size) * 100) : 0;
                    setExportProgress({ received, phase: `${mb} / ${totalMb} MB (${pct}%)` });
                }
                
                setExportProgress({ received, phase: 'Speichern...' });
                const blob = new Blob(chunks, { type: 'application/zip' });
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                window.URL.revokeObjectURL(url);
                document.body.removeChild(a);
            }
            
            alert('Backup erfolgreich heruntergeladen!');
        } catch (err) {
            console.error('Backup error:', err);
            alert('Backup-Export fehlgeschlagen: ' + (err as Error).message);
        } finally {
            setIsCreatingBackup(false);
            setExportProgress(null);
        }
    };

    // Handle restore (nicht mehr verwendet, aber für Kompatibilität behalten)
    const handleRestore = async (backupId: string) => {
        if (!confirm('Sind Sie sicher? Alle aktuellen Daten werden durch das Backup ersetzt!')) return;
        setIsRestoring(backupId);
        try {
            await onRestoreBackup(backupId);
        } finally {
            setIsRestoring(null);
        }
    };

    // Initialize templates with defaults if empty
    const allTemplates = emailTemplates.length > 0 ? emailTemplates : DEFAULT_TEMPLATES.map((t, i) => ({
        ...t,
        id: `default-${i}`,
        createdAt: new Date().toISOString()
    }));

    // Save template
    const handleSaveTemplate = () => {
        if (!editingTemplate) return;
        onSaveEmailTemplate(editingTemplate);
        setEditingTemplate(null);
        setShowTemplateModal(false);
    };

    return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 min-h-[600px]">
            {/* Header */}
            <div className="p-6 border-b border-slate-200">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-100 rounded-lg">
                            <Shield className="w-6 h-6 text-indigo-600" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold text-slate-900">System & Audit</h1>
                            <p className="text-sm text-slate-500">Protokolle, Backups & Vorlagen</p>
                        </div>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex gap-1 mt-4 bg-slate-100 p-1 rounded-lg w-fit">
                    {[
                        { id: 'audit', label: 'Audit-Log', icon: History },
                        { id: 'notifications', label: `Benachrichtigungen ${unreadCount > 0 ? `(${unreadCount})` : ''}`, icon: Bell },
                        { id: 'backups', label: 'Backups', icon: Database },
                        { id: 'templates', label: 'E-Mail-Vorlagen', icon: Mail }
                    ].map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as any)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                                activeTab === tab.id
                                    ? 'bg-white text-brand-600 shadow-sm'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <tab.icon className="w-4 h-4" />
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Content */}
            <div className="p-6">
                {/* AUDIT LOG TAB */}
                {activeTab === 'audit' && (
                    <div className="space-y-4">
                        {/* Filters */}
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="relative flex-1 min-w-[200px]">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type="text"
                                    placeholder="Suchen..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg text-sm"
                                />
                            </div>
                            
                            <select
                                value={dateRange}
                                onChange={(e) => setDateRange(e.target.value as any)}
                                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                            >
                                <option value="today">Heute</option>
                                <option value="week">Letzte 7 Tage</option>
                                <option value="month">Letzte 30 Tage</option>
                                <option value="all">Alle</option>
                            </select>
                            
                            <select
                                value={filterAction}
                                onChange={(e) => setFilterAction(e.target.value)}
                                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                            >
                                <option value="all">Alle Aktionen</option>
                                <option value="create">Erstellt</option>
                                <option value="update">Geändert</option>
                                <option value="delete">Gelöscht</option>
                                <option value="login">Login</option>
                                <option value="export">Export</option>
                                <option value="email_sent">E-Mail</option>
                            </select>
                            
                            <select
                                value={filterEntity}
                                onChange={(e) => setFilterEntity(e.target.value)}
                                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                            >
                                <option value="all">Alle Bereiche</option>
                                <option value="invoice">Rechnungen</option>
                                <option value="contact">Kontakte</option>
                                <option value="project">Projekte</option>
                                <option value="offer">Angebote</option>
                                <option value="user">Benutzer</option>
                                <option value="settings">Einstellungen</option>
                                <option value="dunning">Mahnwesen</option>
                            </select>
                            
                            {/* Export Buttons */}
                            <div className="flex items-center bg-slate-100 rounded-lg px-1 py-1 ml-auto">
                                <button
                                    onClick={() => exportToCSV('audit_log', filteredLogs, `AuditLog_${new Date().toISOString().slice(0, 10)}`)}
                                    className="flex items-center px-3 py-1.5 text-green-700 hover:bg-green-50 rounded text-sm font-medium transition-colors"
                                    title="Als CSV exportieren"
                                >
                                    <FileSpreadsheet className="w-4 h-4 mr-1" /> CSV
                                </button>
                                <button
                                    onClick={() => exportToExcel('audit_log', filteredLogs, `AuditLog_${new Date().toISOString().slice(0, 10)}`, 'AuditLog')}
                                    className="flex items-center px-3 py-1.5 text-blue-700 hover:bg-blue-50 rounded text-sm font-medium transition-colors"
                                    title="Als Excel exportieren"
                                >
                                    <Download className="w-4 h-4 mr-1" /> Excel
                                </button>
                            </div>
                            
                            {/* Leeren Button - nur für Admin */}
                            {userRole === 'admin' && auditLogs.length > 0 && (
                                <button
                                    onClick={handleClearAuditLog}
                                    disabled={isClearing}
                                    className="flex items-center px-3 py-2 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                                    title="Audit-Log komplett leeren"
                                >
                                    {isClearing ? (
                                        <RefreshCw className="w-4 h-4 mr-1 animate-spin" />
                                    ) : (
                                        <Trash2 className="w-4 h-4 mr-1" />
                                    )}
                                    Leeren ({auditLogs.length})
                                </button>
                            )}
                        </div>

                        {/* Log List */}
                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                            <table className="w-full">
                                <thead className="bg-slate-50">
                                    <tr>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Zeitpunkt</th>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Benutzer</th>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Aktion</th>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Bereich</th>
                                        <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase">Details</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredLogs.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                                                Keine Einträge gefunden
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredLogs.slice(0, 50).map(log => (
                                            <tr key={log.id} className="hover:bg-slate-50">
                                                <td className="px-4 py-3">
                                                    <div className="text-sm text-slate-900">
                                                        {new Date(log.timestamp).toLocaleDateString('de-DE')}
                                                    </div>
                                                    <div className="text-xs text-slate-500">
                                                        {new Date(log.timestamp).toLocaleTimeString('de-DE')}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-7 h-7 rounded-full bg-slate-200 flex items-center justify-center">
                                                            <User className="w-4 h-4 text-slate-500" />
                                                        </div>
                                                        <span className="text-sm font-medium text-slate-900">{log.userName}</span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${getActionColor(log.action)}`}>
                                                        {log.action === 'create' ? 'Erstellt' :
                                                         log.action === 'update' ? 'Geändert' :
                                                         log.action === 'delete' ? 'Gelöscht' :
                                                         log.action === 'login' ? 'Angemeldet' :
                                                         log.action === 'logout' ? 'Abgemeldet' :
                                                         log.action === 'export' ? 'Exportiert' :
                                                         log.action === 'email_sent' ? 'E-Mail gesendet' : log.action}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-2 text-sm text-slate-600">
                                                        {getEntityIcon(log.entityType)}
                                                        <span className="capitalize">{log.entityType}</span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="text-sm text-slate-900">{log.entityName || log.entityId || '-'}</div>
                                                    {log.changes && log.changes.length > 0 && (
                                                        <div className="text-xs text-slate-500 mt-1">
                                                            {log.changes.slice(0, 2).map((c, i) => (
                                                                <span key={i}>
                                                                    {c.field}: {String(c.oldValue).substring(0, 20)} → {String(c.newValue).substring(0, 20)}
                                                                    {i < Math.min(log.changes!.length, 2) - 1 && ', '}
                                                                </span>
                                                            ))}
                                                            {log.changes.length > 2 && ` +${log.changes.length - 2} weitere`}
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                        
                        {filteredLogs.length > 50 && (
                            <p className="text-sm text-slate-500 text-center">
                                Zeige 50 von {filteredLogs.length} Einträgen
                            </p>
                        )}
                    </div>
                )}

                {/* NOTIFICATIONS TAB */}
                {activeTab === 'notifications' && (
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-slate-900">
                                Benachrichtigungen
                                {unreadCount > 0 && (
                                    <span className="ml-2 px-2 py-0.5 bg-red-100 text-red-700 rounded-full text-sm">
                                        {unreadCount} ungelesen
                                    </span>
                                )}
                            </h3>
                            {unreadCount > 0 && (
                                <button
                                    onClick={onMarkAllNotificationsRead}
                                    className="text-sm text-brand-600 hover:text-brand-700 font-medium"
                                >
                                    Alle als gelesen markieren
                                </button>
                            )}
                        </div>

                        <div className="space-y-2">
                            {notifications.length === 0 ? (
                                <div className="text-center py-12 text-slate-500">
                                    <Bell className="w-12 h-12 mx-auto mb-3 opacity-30" />
                                    <div>Keine Benachrichtigungen</div>
                                </div>
                            ) : (
                                notifications.map(notif => (
                                    <div 
                                        key={notif.id}
                                        className={`p-4 rounded-xl border transition-colors ${
                                            notif.read 
                                                ? 'bg-white border-slate-200' 
                                                : 'bg-blue-50 border-blue-200'
                                        }`}
                                    >
                                        <div className="flex items-start gap-3">
                                            {getNotificationIcon(notif.type)}
                                            <div className="flex-1">
                                                <div className="flex items-center justify-between">
                                                    <h4 className={`font-medium ${notif.read ? 'text-slate-700' : 'text-slate-900'}`}>
                                                        {notif.title}
                                                    </h4>
                                                    <span className="text-xs text-slate-500">
                                                        {new Date(notif.timestamp).toLocaleString('de-DE')}
                                                    </span>
                                                </div>
                                                <p className="text-sm text-slate-600 mt-1">{notif.message}</p>
                                                {notif.link && (
                                                    <a href={notif.link} className="text-sm text-brand-600 hover:underline mt-2 inline-block">
                                                        {notif.linkLabel || 'Details anzeigen'} →
                                                    </a>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1">
                                                {!notif.read && (
                                                    <button
                                                        onClick={() => onMarkNotificationRead(notif.id)}
                                                        className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded"
                                                        title="Als gelesen markieren"
                                                    >
                                                        <CheckCircle className="w-4 h-4" />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => onDeleteNotification(notif.id)}
                                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                                    title="Löschen"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                )}

                {/* BACKUPS TAB */}
                {activeTab === 'backups' && (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-lg font-semibold text-slate-900">Datensicherung</h3>
                                <p className="text-sm text-slate-500">Backup erstellen (Download) oder importieren (Upload)</p>
                            </div>
                        </div>

                        {/* Info Box */}
                        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                            <div className="flex items-start gap-3">
                                <Database className="w-5 h-5 text-blue-600 mt-0.5" />
                                <div>
                                    <h4 className="font-medium text-blue-800">Was wird gesichert?</h4>
                                    <p className="text-sm text-blue-700 mt-1">
                                        Alle Daten: Rechnungen, Kontakte, Projekte, Mitarbeiter, Einstellungen, sowie alle hochgeladenen Dokumente und Anhänge.
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Zwei Karten nebeneinander */}
                        <div className="grid md:grid-cols-2 gap-6">
                            {/* Backup Erstellen */}
                            <div className="bg-white border border-slate-200 rounded-xl p-6">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
                                        <Download className="w-6 h-6 text-green-600" />
                                    </div>
                                    <div>
                                        <h4 className="font-semibold text-slate-900">Backup erstellen</h4>
                                        <p className="text-sm text-slate-500">ZIP-Datei herunterladen</p>
                                    </div>
                                </div>
                                <p className="text-sm text-slate-600 mb-4">
                                    Erstellt ein vollständiges Backup aller Daten als ZIP-Datei, die auf deinem Computer gespeichert wird.
                                </p>
                                <button
                                    onClick={handleCreateBackup}
                                    disabled={isCreatingBackup}
                                    className="w-full flex flex-col items-center justify-center gap-2 px-4 py-3 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 disabled:opacity-50 transition-colors"
                                >
                                    {isCreatingBackup ? (
                                        <>
                                            <div className="flex items-center gap-2">
                                                <RefreshCw className="w-5 h-5 animate-spin" />
                                                {exportProgress ? exportProgress.phase : 'Backup wird erstellt...'}
                                            </div>
                                            {exportProgress && exportProgress.received > 0 && (
                                                <div className="w-full bg-green-400/30 rounded-full h-1.5">
                                                    <div className="bg-white h-1.5 rounded-full transition-all duration-300 animate-pulse" style={{ width: '100%' }} />
                                                </div>
                                            )}
                                        </>
                                    ) : (
                                        <div className="flex items-center gap-2">
                                            <Download className="w-5 h-5" />
                                            Backup herunterladen
                                        </div>
                                    )}
                                </button>
                            </div>

                            {/* Backup Importieren */}
                            <div className="bg-white border border-slate-200 rounded-xl p-6">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="w-12 h-12 bg-amber-100 rounded-xl flex items-center justify-center">
                                        <Upload className="w-6 h-6 text-amber-600" />
                                    </div>
                                    <div>
                                        <h4 className="font-semibold text-slate-900">Backup importieren</h4>
                                        <p className="text-sm text-slate-500">ZIP-Datei hochladen</p>
                                    </div>
                                </div>
                                <p className="text-sm text-slate-600 mb-4">
                                    Stellt alle Daten aus einer Backup-ZIP-Datei wieder her. <span className="text-amber-600 font-medium">Achtung: Überschreibt alle aktuellen Daten!</span>
                                </p>
                                <label className={`w-full flex flex-col items-center justify-center gap-2 px-4 py-6 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
                                    isRestoring ? 'border-amber-300 bg-amber-50' : 'border-slate-300 hover:border-amber-400 hover:bg-amber-50'
                                }`}>
                                    <input
                                        type="file"
                                        accept=".zip"
                                        className="hidden"
                                        disabled={!!isRestoring}
                                        onChange={async (e) => {
                                            const file = e.target.files?.[0];
                                            if (!file) return;
                                            
                                            if (!confirm('⚠️ ACHTUNG!\n\nAlle aktuellen Daten werden durch das Backup ersetzt!\n\nVorher wird automatisch eine Sicherheitskopie erstellt.\n\nFortfahren?')) {
                                                e.target.value = '';
                                                return;
                                            }
                                            
                                            setIsRestoring('importing');
                                            const token = localStorage.getItem('authToken');
                                            
                                            try {
                                                const CHUNK_SIZE = 4 * 1024 * 1024; // 4MB Chunks
                                                const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
                                                const uploadId = `backup_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
                                                
                                                console.log(`📦 Starte Chunked Upload: ${(file.size / 1024 / 1024).toFixed(1)} MB in ${totalChunks} Chunks`);
                                                setUploadProgress({ current: 0, total: totalChunks, phase: 'Hochladen' });
                                                
                                                // Phase 1: Chunks hochladen
                                                for (let i = 0; i < totalChunks; i++) {
                                                    const start = i * CHUNK_SIZE;
                                                    const end = Math.min(start + CHUNK_SIZE, file.size);
                                                    const chunk = file.slice(start, end);
                                                    
                                                    const formData = new FormData();
                                                    formData.append('chunk', chunk);
                                                    formData.append('uploadId', uploadId);
                                                    formData.append('chunkIndex', String(i));
                                                    formData.append('totalChunks', String(totalChunks));
                                                    formData.append('fileName', file.name);
                                                    
                                                    const chunkRes = await fetch(appendPrefix(`${getApiUrl()}/backup/upload-chunk`), {
                                                        method: 'POST',
                                                        headers: { 'Authorization': `Bearer ${token}` },
                                                        body: formData
                                                    });
                                                    
                                                    if (!chunkRes.ok) {
                                                        throw new Error(`Chunk ${i + 1} fehlgeschlagen`);
                                                    }
                                                    
                                                    setUploadProgress({ current: i + 1, total: totalChunks, phase: 'Hochladen' });
                                                }
                                                
                                                // Phase 2: Zusammensetzen und importieren
                                                setUploadProgress({ current: totalChunks, total: totalChunks, phase: 'Importiere...' });
                                                
                                                const assembleRes = await fetch(appendPrefix(`${getApiUrl()}/backup/assemble`), {
                                                    method: 'POST',
                                                    headers: {
                                                        'Authorization': `Bearer ${token}`,
                                                        'Content-Type': 'application/json'
                                                    },
                                                    body: JSON.stringify({ uploadId, totalChunks })
                                                });
                                                
                                                if (assembleRes.ok) {
                                                    const result = await assembleRes.json();
                                                    alert(`✅ Backup erfolgreich wiederhergestellt!\n\n${result.restored.dataFiles} Datendateien\n${result.restored.uploadFiles} Upload-Dateien\n\nSeite wird neu geladen...`);
                                                    window.location.reload();
                                                } else {
                                                    const error = await assembleRes.json();
                                                    alert(`❌ Fehler: ${error.error || 'Import fehlgeschlagen'}`);
                                                }
                                            } catch (err) {
                                                console.error('Import error:', err);
                                                alert('❌ Import fehlgeschlagen: ' + (err as Error).message);
                                            } finally {
                                                setIsRestoring(null);
                                                setUploadProgress(null);
                                                e.target.value = '';
                                            }
                                        }}
                                    />
                                    {isRestoring ? (
                                        <>
                                            <RefreshCw className="w-8 h-8 text-amber-500 animate-spin" />
                                            {uploadProgress ? (
                                                <div className="w-full space-y-1">
                                                    <span className="text-amber-600 font-medium">
                                                        {uploadProgress.phase} {uploadProgress.phase === 'Hochladen' ? `${uploadProgress.current}/${uploadProgress.total}` : ''}
                                                    </span>
                                                    <div className="w-full bg-amber-100 rounded-full h-2">
                                                        <div 
                                                            className="bg-amber-500 h-2 rounded-full transition-all duration-300" 
                                                            style={{ width: `${Math.round((uploadProgress.current / uploadProgress.total) * 100)}%` }} 
                                                        />
                                                    </div>
                                                    <span className="text-xs text-amber-500">{Math.round((uploadProgress.current / uploadProgress.total) * 100)}%</span>
                                                </div>
                                            ) : (
                                                <span className="text-amber-600 font-medium">Wird importiert...</span>
                                            )}
                                        </>
                                    ) : (
                                        <>
                                            <Upload className="w-8 h-8 text-slate-400" />
                                            <span className="text-slate-600 font-medium">ZIP-Datei auswählen oder hierher ziehen</span>
                                            <span className="text-xs text-slate-400">Nur .zip Dateien</span>
                                        </>
                                    )}
                                </label>
                            </div>
                        </div>

                        {/* Warnung */}
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                            <div className="flex items-start gap-3">
                                <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5" />
                                <div>
                                    <h4 className="font-medium text-amber-800">Wichtiger Hinweis</h4>
                                    <p className="text-sm text-amber-700 mt-1">
                                        Beim Import werden alle aktuellen Daten überschrieben. Es wird automatisch eine Sicherheitskopie 
                                        der aktuellen Daten im Server-Verzeichnis erstellt, bevor die Wiederherstellung beginnt.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* EMAIL TEMPLATES TAB */}
                {activeTab === 'templates' && (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-lg font-semibold text-slate-900">E-Mail-Vorlagen</h3>
                                <p className="text-sm text-slate-500">Vorlagen für Mahnungen und Benachrichtigungen</p>
                            </div>
                            <button
                                onClick={() => {
                                    setEditingTemplate({
                                        id: `custom-${Date.now()}`,
                                        name: 'Neue Vorlage',
                                        type: 'custom',
                                        subject: '',
                                        body: '',
                                        createdAt: new Date().toISOString()
                                    });
                                    setShowTemplateModal(true);
                                }}
                                className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg font-medium hover:bg-brand-700"
                            >
                                <Plus className="w-4 h-4" />
                                Neue Vorlage
                            </button>
                        </div>

                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                            <h4 className="font-medium text-slate-900 mb-2">Verfügbare Platzhalter</h4>
                            <div className="flex flex-wrap gap-2">
                                {[
                                    '{invoiceNumber}', '{invoiceDate}', '{dueDate}', '{amount}',
                                    '{originalAmount}', '{dunningFee}', '{totalDunningFees}', '{totalAmount}',
                                    '{customerName}', '{companyName}', '{iban}', '{bic}'
                                ].map(p => (
                                    <code key={p} className="px-2 py-1 bg-white border border-slate-200 rounded text-xs text-slate-600">
                                        {p}
                                    </code>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {allTemplates.map(template => (
                                <div key={template.id} className="bg-white border border-slate-200 rounded-xl p-4 hover:shadow-md transition-shadow">
                                    <div className="flex items-start justify-between mb-3">
                                        <div>
                                            <h4 className="font-medium text-slate-900">{template.name}</h4>
                                            <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                                                template.type === 'dunning_reminder' ? 'bg-yellow-100 text-yellow-700' :
                                                template.type === 'dunning_1' ? 'bg-orange-100 text-orange-700' :
                                                template.type === 'dunning_2' ? 'bg-red-100 text-red-700' :
                                                template.type === 'dunning_legal' ? 'bg-red-200 text-red-800' :
                                                template.type === 'payment_reminder' ? 'bg-blue-100 text-blue-700' :
                                                'bg-slate-100 text-slate-700'
                                            }`}>
                                                {template.type === 'dunning_reminder' ? 'Zahlungserinnerung' :
                                                 template.type === 'dunning_1' ? '1. Mahnung' :
                                                 template.type === 'dunning_2' ? '2. Mahnung' :
                                                 template.type === 'dunning_legal' ? 'Inkasso' :
                                                 template.type === 'payment_reminder' ? 'Vorab-Erinnerung' :
                                                 'Benutzerdefiniert'}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <button
                                                onClick={() => {
                                                    setEditingTemplate(template);
                                                    setShowTemplateModal(true);
                                                }}
                                                className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded"
                                                title="Bearbeiten"
                                            >
                                                <Edit3 className="w-4 h-4" />
                                            </button>
                                            {!template.isDefault && (
                                                <button
                                                    onClick={() => onDeleteEmailTemplate(template.id)}
                                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                                    title="Löschen"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <div className="text-sm text-slate-600">
                                        <div className="font-medium mb-1">Betreff:</div>
                                        <div className="text-slate-500 truncate">{template.subject}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* Template Edit Modal */}
            {showTemplateModal && editingTemplate && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                        <div className="p-6 border-b border-slate-200">
                            <h2 className="text-xl font-bold text-slate-900">E-Mail-Vorlage bearbeiten</h2>
                        </div>
                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Name</label>
                                <input
                                    type="text"
                                    value={editingTemplate.name}
                                    onChange={(e) => setEditingTemplate({...editingTemplate, name: e.target.value})}
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Typ</label>
                                <select
                                    value={editingTemplate.type}
                                    onChange={(e) => setEditingTemplate({...editingTemplate, type: e.target.value as any})}
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                >
                                    <option value="dunning_reminder">Zahlungserinnerung</option>
                                    <option value="dunning_1">1. Mahnung</option>
                                    <option value="dunning_2">2. Mahnung</option>
                                    <option value="dunning_legal">Inkasso-Ankündigung</option>
                                    <option value="payment_reminder">Vorab-Erinnerung</option>
                                    <option value="custom">Benutzerdefiniert</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Betreff</label>
                                <input
                                    type="text"
                                    value={editingTemplate.subject}
                                    onChange={(e) => setEditingTemplate({...editingTemplate, subject: e.target.value})}
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">Inhalt</label>
                                <textarea
                                    value={editingTemplate.body}
                                    onChange={(e) => setEditingTemplate({...editingTemplate, body: e.target.value})}
                                    rows={12}
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm"
                                />
                            </div>
                        </div>
                        <div className="p-6 border-t border-slate-200 flex justify-end gap-3">
                            <button
                                onClick={() => { setEditingTemplate(null); setShowTemplateModal(false); }}
                                className="px-4 py-2 text-slate-600 hover:text-slate-800"
                            >
                                Abbrechen
                            </button>
                            <button
                                onClick={handleSaveTemplate}
                                className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg font-medium hover:bg-brand-700"
                            >
                                <Save className="w-4 h-4" />
                                Speichern
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AuditLog;
