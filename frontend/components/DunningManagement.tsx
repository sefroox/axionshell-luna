
import React, { useState, useEffect, useMemo } from 'react';
import { Invoice, InvoiceStatus, DunningRecord, DunningSettings, CompanySettings, Contact } from '../types';
import { 
    AlertTriangle, Send, FileText, Clock, Scale, Mail, 
    CheckCircle, XCircle, AlertCircle, ChevronDown, ChevronUp,
    Calendar, Euro, User, Building2, Filter, Download, Eye,
    Play, Pause, Settings, RefreshCw, Printer, History, Save, FileSpreadsheet
} from 'lucide-react';
import { exportToCSV, exportToExcel } from '../services/exportService';

interface DunningManagementProps {
    invoices: Invoice[];
    contacts: Contact[];
    companySettings?: CompanySettings;
    onUpdateInvoice: (invoice: Invoice) => void;
    onUpdateSettings?: (settings: CompanySettings) => void;
    onSendDunningEmail?: (invoiceId: string, level: string, email: string) => Promise<boolean>;
}

const DEFAULT_DUNNING_SETTINGS: DunningSettings = {
    enabled: true,
    reminderDaysAfterDue: 1,
    dunning1DaysAfterReminder: 7,
    dunning2DaysAfterDunning1: 7,
    legalDaysAfterDunning2: 7,
    reminderFee: 0,
    dunning1Fee: 5,
    dunning2Fee: 10,
    autoSendEmails: false,
    lawyerEmail: '',
    lawyerName: ''
};

const DunningManagement: React.FC<DunningManagementProps> = ({
    invoices,
    contacts,
    companySettings,
    onUpdateInvoice,
    onUpdateSettings,
    onSendDunningEmail
}) => {
    const [activeTab, setActiveTab] = useState<'overview' | 'pending' | 'history' | 'settings'>('overview');
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [isSendModalOpen, setIsSendModalOpen] = useState(false);
    const [dunningSettings, setDunningSettings] = useState<DunningSettings>(DEFAULT_DUNNING_SETTINGS);
    const [filter, setFilter] = useState<'all' | 'reminder' | 'dunning1' | 'dunning2' | 'legal'>('all');
    const [processing, setProcessing] = useState<string | null>(null);
    const [successMsg, setSuccessMsg] = useState<string | null>(null);
    const [settingsChanged, setSettingsChanged] = useState(false);

    // Einstellungen aus companySettings laden
    useEffect(() => {
        if (companySettings?.dunningSettings) {
            setDunningSettings(companySettings.dunningSettings);
        }
    }, [companySettings]);

    // Einstellungen speichern
    const handleSaveSettings = () => {
        if (onUpdateSettings && companySettings) {
            onUpdateSettings({
                ...companySettings,
                dunningSettings: dunningSettings
            });
            setSuccessMsg('Einstellungen gespeichert!');
            setSettingsChanged(false);
            setTimeout(() => setSuccessMsg(null), 3000);
        }
    };

    // Settings ändern mit Tracking
    const updateSetting = <K extends keyof DunningSettings>(key: K, value: DunningSettings[K]) => {
        setDunningSettings(prev => ({ ...prev, [key]: value }));
        setSettingsChanged(true);
    };

    // Nur Ausgangsrechnungen die nicht bezahlt sind
    const outgoingInvoices = useMemo(() => 
        invoices.filter(inv => 
            inv.type === 'outgoing' && 
            inv.status !== InvoiceStatus.PAID &&
            inv.status !== InvoiceStatus.DRAFT
        ), [invoices]
    );

    // Berechne Mahnstufe basierend auf Fälligkeit
    const calculateDunningLevel = (inv: Invoice): { level: number; daysOverdue: number; nextAction: string } => {
        if (!inv.dueDate) return { level: 0, daysOverdue: 0, nextAction: 'Kein Fälligkeitsdatum' };
        
        const today = new Date();
        const dueDate = new Date(inv.dueDate);
        const daysOverdue = Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
        
        if (daysOverdue <= 0) return { level: 0, daysOverdue: 0, nextAction: 'Noch nicht fällig' };
        
        const currentLevel = inv.dunningLevel || 0;
        const { reminderDaysAfterDue, dunning1DaysAfterReminder, dunning2DaysAfterDunning1, legalDaysAfterDunning2 } = dunningSettings;
        
        // Berechne welche Stufe basierend auf Tagen
        let suggestedLevel = 0;
        let nextAction = '';
        
        if (daysOverdue >= reminderDaysAfterDue) {
            suggestedLevel = 1;
            nextAction = 'Zahlungserinnerung senden';
        }
        if (daysOverdue >= reminderDaysAfterDue + dunning1DaysAfterReminder) {
            suggestedLevel = 2;
            nextAction = '1. Mahnung senden';
        }
        if (daysOverdue >= reminderDaysAfterDue + dunning1DaysAfterReminder + dunning2DaysAfterDunning1) {
            suggestedLevel = 3;
            nextAction = '2. Mahnung (letzte Warnung) senden';
        }
        if (daysOverdue >= reminderDaysAfterDue + dunning1DaysAfterReminder + dunning2DaysAfterDunning1 + legalDaysAfterDunning2) {
            suggestedLevel = 4;
            nextAction = 'An Anwalt/Inkasso übergeben';
        }
        
        // Nur vorschlagen wenn höher als aktuelle Stufe
        if (suggestedLevel <= currentLevel) {
            nextAction = currentLevel === 4 ? 'Beim Anwalt' : 'Warten auf Reaktion';
        }
        
        return { level: Math.max(currentLevel, suggestedLevel), daysOverdue, nextAction };
    };

    // Kategorisiere Rechnungen nach Mahnstufe
    const categorizedInvoices = useMemo(() => {
        const result = {
            notDue: [] as Invoice[],
            overdue: [] as Invoice[],
            reminder: [] as Invoice[],
            dunning1: [] as Invoice[],
            dunning2: [] as Invoice[],
            legal: [] as Invoice[]
        };

        outgoingInvoices.forEach(inv => {
            if (inv.dunningBlocked) return; // Gesperrte überspringen
            
            const { level, daysOverdue } = calculateDunningLevel(inv);
            const currentLevel = inv.dunningLevel || 0;
            
            if (daysOverdue <= 0) {
                result.notDue.push(inv);
            } else if (currentLevel === 0 && level >= 1) {
                result.overdue.push(inv);
            } else if (currentLevel === 1 || inv.status === InvoiceStatus.REMINDER) {
                result.reminder.push(inv);
            } else if (currentLevel === 2 || inv.status === InvoiceStatus.DUNNING_1) {
                result.dunning1.push(inv);
            } else if (currentLevel === 3 || inv.status === InvoiceStatus.DUNNING_2) {
                result.dunning2.push(inv);
            } else if (currentLevel === 4 || inv.status === InvoiceStatus.LEGAL) {
                result.legal.push(inv);
            } else if (daysOverdue > 0) {
                result.overdue.push(inv);
            }
        });

        return result;
    }, [outgoingInvoices, dunningSettings]);

    // Statistiken
    const stats = useMemo(() => ({
        total: outgoingInvoices.length,
        totalAmount: outgoingInvoices.reduce((sum, inv) => sum + (inv.amount - (inv.paidAmount || 0)), 0),
        overdue: categorizedInvoices.overdue.length,
        overdueAmount: categorizedInvoices.overdue.reduce((sum, inv) => sum + (inv.amount - (inv.paidAmount || 0)), 0),
        reminder: categorizedInvoices.reminder.length,
        reminderAmount: categorizedInvoices.reminder.reduce((sum, inv) => sum + (inv.amount - (inv.paidAmount || 0)), 0),
        dunning1: categorizedInvoices.dunning1.length,
        dunning1Amount: categorizedInvoices.dunning1.reduce((sum, inv) => sum + (inv.amount - (inv.paidAmount || 0)), 0),
        dunning2: categorizedInvoices.dunning2.length,
        dunning2Amount: categorizedInvoices.dunning2.reduce((sum, inv) => sum + (inv.amount - (inv.paidAmount || 0)), 0),
        legal: categorizedInvoices.legal.length,
        legalAmount: categorizedInvoices.legal.reduce((sum, inv) => sum + (inv.amount - (inv.paidAmount || 0)), 0),
    }), [outgoingInvoices, categorizedInvoices]);

    // Gefilterte Liste
    const filteredInvoices = useMemo(() => {
        switch (filter) {
            case 'reminder': return categorizedInvoices.reminder;
            case 'dunning1': return categorizedInvoices.dunning1;
            case 'dunning2': return categorizedInvoices.dunning2;
            case 'legal': return categorizedInvoices.legal;
            default: return [
                ...categorizedInvoices.overdue,
                ...categorizedInvoices.reminder,
                ...categorizedInvoices.dunning1,
                ...categorizedInvoices.dunning2,
                ...categorizedInvoices.legal
            ];
        }
    }, [filter, categorizedInvoices]);

    // Mahnung senden
    const handleSendDunning = async (inv: Invoice, level: 1 | 2 | 3 | 4) => {
        setProcessing(inv.id);
        
        const levelNames = ['', 'Zahlungserinnerung', '1. Mahnung', '2. Mahnung', 'Inkasso-Ankündigung'];
        const levelStatuses = [InvoiceStatus.SENT, InvoiceStatus.REMINDER, InvoiceStatus.DUNNING_1, InvoiceStatus.DUNNING_2, InvoiceStatus.LEGAL];
        const fees = [0, dunningSettings.reminderFee, dunningSettings.dunning1Fee, dunningSettings.dunning2Fee, 0];
        
        // E-Mail-Adresse finden
        const contact = contacts.find(c => 
            c.companyName === inv.customer || c.name === inv.customer || 
            c.company === inv.customer || c.id === inv.contactId
        );
        let toEmail = contact?.email || '';
        
        if (!toEmail) {
            const inputEmail = prompt(`E-Mail-Adresse für "${inv.customer}" eingeben:`);
            if (!inputEmail) {
                setProcessing(null);
                return;
            }
            toEmail = inputEmail;
        }
        
        // E-Mail-Vorlage zusammenbauen
        const ds = dunningSettings;
        const replacePlaceholders = (text: string) => {
            return text
                .replace(/\{kunde\}/g, inv.customer || '')
                .replace(/\{rechnungsnummer\}/g, inv.number || '')
                .replace(/\{betrag\}/g, Number(inv.amount || 0).toFixed(2))
                .replace(/\{fälligkeitsdatum\}/g, inv.dueDate || '')
                .replace(/\{firma\}/g, companySettings?.name || '')
                .replace(/\{mahngebühr\}/g, fees[level].toFixed(2));
        };
        
        let subject = '', body = '';
        if (level === 1) {
            subject = replacePlaceholders(ds.reminderSubject || 'Zahlungserinnerung - Rechnung {rechnungsnummer}');
            body = replacePlaceholders(ds.reminderText || 'Sehr geehrte Damen und Herren,\n\nwir möchten Sie freundlich daran erinnern, dass die Rechnung {rechnungsnummer} über €{betrag} am {fälligkeitsdatum} fällig war.\n\nMit freundlichen Grüßen\n{firma}');
        } else if (level === 2) {
            subject = replacePlaceholders(ds.dunning1Subject || '1. Mahnung - Rechnung {rechnungsnummer}');
            body = replacePlaceholders(ds.dunning1Text || 'Sehr geehrte Damen und Herren,\n\ntrotz unserer Zahlungserinnerung konnten wir für die Rechnung {rechnungsnummer} über €{betrag} keinen Zahlungseingang feststellen.\n\nWir bitten Sie, den Betrag zuzüglich €{mahngebühr} Mahngebühr innerhalb von 7 Tagen zu begleichen.\n\nMit freundlichen Grüßen\n{firma}');
        } else if (level === 3) {
            subject = replacePlaceholders(ds.dunning2Subject || '2. Mahnung - LETZTE ZAHLUNGSAUFFORDERUNG - Rechnung {rechnungsnummer}');
            body = replacePlaceholders(ds.dunning2Text || 'Sehr geehrte Damen und Herren,\n\nwir fordern Sie hiermit letztmalig auf, den offenen Betrag der Rechnung {rechnungsnummer} über €{betrag} zuzüglich €{mahngebühr} Mahngebühren innerhalb von 7 Tagen zu begleichen.\n\nMit freundlichen Grüßen\n{firma}');
        }
        
        // E-Mail über Backend senden
        let emailSent = false;
        if (level <= 3) {
            try {
                const token = localStorage.getItem('authToken');
                const emailConfig = companySettings?.emailAccounts?.find((a: any) => a.isDefault) || companySettings?.emailConfig;
                
                const response = await fetch(`${window.location.origin}/api/email/send`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify({
                        config: emailConfig,
                        to: toEmail,
                        subject,
                        text: body,
                        html: body.replace(/\n/g, '<br>')
                    })
                });
                const result = await response.json();
                emailSent = result.success === true;
                
                if (!emailSent) {
                    alert(`⚠️ E-Mail konnte nicht gesendet werden: ${result.error || 'Unbekannter Fehler'}\n\nDie Mahnstufe wurde trotzdem aktualisiert.`);
                }
            } catch (err: any) {
                alert(`⚠️ E-Mail-Versand fehlgeschlagen: ${err.message}\n\nDie Mahnstufe wurde trotzdem aktualisiert.`);
            }
        }

        const newRecord: DunningRecord = {
            id: `dun-${Date.now()}`,
            date: new Date().toISOString().split('T')[0],
            level: level === 1 ? 'reminder' : level === 2 ? 'dunning1' : level === 3 ? 'dunning2' : 'legal',
            sentVia: emailSent ? 'email' : 'manual',
            sentTo: toEmail,
            sentBy: 'System',
            emailSent
        };

        const updatedInvoice: Invoice = {
            ...inv,
            status: levelStatuses[level],
            dunningLevel: level as 0 | 1 | 2 | 3 | 4,
            lastDunningDate: new Date().toISOString().split('T')[0],
            dunningHistory: [...(inv.dunningHistory || []), newRecord],
            totalDunningFees: (inv.totalDunningFees || 0) + fees[level]
        };

        onUpdateInvoice(updatedInvoice);
        setProcessing(null);
        
        if (emailSent) {
            setSuccessMsg(`✅ ${levelNames[level]} für ${inv.number} per E-Mail an ${toEmail} gesendet!`);
        } else {
            setSuccessMsg(`⚠️ ${levelNames[level]} für ${inv.number} registriert (E-Mail nicht gesendet)`);
        }
        setTimeout(() => setSuccessMsg(null), 4000);
    };

    // Mahnung blockieren
    const handleBlockDunning = (inv: Invoice, reason: string) => {
        onUpdateInvoice({
            ...inv,
            dunningBlocked: true,
            dunningBlockReason: reason
        });
    };

    // Mahnung entsperren
    const handleUnblockDunning = (inv: Invoice) => {
        onUpdateInvoice({
            ...inv,
            dunningBlocked: false,
            dunningBlockReason: undefined
        });
    };

    // Farben für Mahnstufen
    const getLevelColor = (level: number) => {
        switch (level) {
            case 0: return 'bg-slate-100 text-slate-700';
            case 1: return 'bg-yellow-100 text-yellow-800 border-yellow-300';
            case 2: return 'bg-orange-100 text-orange-800 border-orange-300';
            case 3: return 'bg-red-100 text-red-800 border-red-300';
            case 4: return 'bg-red-200 text-red-900 border-red-400';
            default: return 'bg-slate-100 text-slate-700';
        }
    };

    const getLevelBadge = (level: number) => {
        switch (level) {
            case 0: return { text: 'Offen', color: 'bg-blue-100 text-blue-800' };
            case 1: return { text: 'Erinnerung', color: 'bg-yellow-100 text-yellow-800' };
            case 2: return { text: '1. Mahnung', color: 'bg-orange-100 text-orange-800' };
            case 3: return { text: '2. Mahnung', color: 'bg-red-100 text-red-800' };
            case 4: return { text: 'Inkasso', color: 'bg-red-200 text-red-900' };
            default: return { text: 'Unbekannt', color: 'bg-slate-100 text-slate-700' };
        }
    };

    return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 min-h-[600px]">
            {/* Header */}
            <div className="p-6 border-b border-slate-200">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-amber-100 rounded-lg">
                            <AlertTriangle className="w-6 h-6 text-amber-600" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold text-slate-900">Mahnwesen</h1>
                            <p className="text-sm text-slate-500">Offene Forderungen verwalten</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        {successMsg && (
                            <div className="px-4 py-2 bg-green-100 text-green-800 rounded-lg text-sm font-medium flex items-center gap-2">
                                <CheckCircle className="w-4 h-4" />
                                {successMsg}
                            </div>
                        )}
                        {/* Export Buttons */}
                        <div className="hidden md:flex items-center bg-slate-100 rounded-lg px-1 py-1">
                            <button
                                onClick={() => {
                                    const data = allDunningInvoices.map(inv => ({
                                        number: inv.number,
                                        customer: inv.customer,
                                        date: inv.date,
                                        dueDate: inv.dueDate,
                                        amount: inv.amount,
                                        status: inv.status,
                                        dunningLevel: inv.dunningLevel,
                                        totalDunningFees: inv.totalDunningFees,
                                        lastDunningDate: inv.lastDunningDate
                                    }));
                                    exportToCSV('dunning', data, `Mahnungen_${new Date().toISOString().slice(0, 10)}`);
                                }}
                                className="flex items-center px-3 py-1.5 text-green-700 hover:bg-green-50 rounded text-sm font-medium transition-colors"
                                title="Als CSV exportieren"
                            >
                                <FileSpreadsheet className="w-4 h-4 mr-1" /> CSV
                            </button>
                            <button
                                onClick={() => {
                                    const data = allDunningInvoices.map(inv => ({
                                        number: inv.number,
                                        customer: inv.customer,
                                        date: inv.date,
                                        dueDate: inv.dueDate,
                                        amount: inv.amount,
                                        status: inv.status,
                                        dunningLevel: inv.dunningLevel,
                                        totalDunningFees: inv.totalDunningFees,
                                        lastDunningDate: inv.lastDunningDate
                                    }));
                                    exportToExcel('dunning', data, `Mahnungen_${new Date().toISOString().slice(0, 10)}`, 'Mahnungen');
                                }}
                                className="flex items-center px-3 py-1.5 text-blue-700 hover:bg-blue-50 rounded text-sm font-medium transition-colors"
                                title="Als Excel exportieren"
                            >
                                <Download className="w-4 h-4 mr-1" /> Excel
                            </button>
                        </div>
                        <button 
                            onClick={() => setActiveTab('settings')}
                            className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                            title="Einstellungen"
                        >
                            <Settings className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex gap-1 mt-4 bg-slate-100 p-1 rounded-lg w-fit">
                    {[
                        { id: 'overview', label: 'Übersicht', icon: Eye },
                        { id: 'pending', label: 'Mahnungen', icon: AlertCircle },
                        { id: 'history', label: 'Verlauf', icon: History },
                        { id: 'settings', label: 'Einstellungen', icon: Settings }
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
                {/* ÜBERSICHT TAB */}
                {activeTab === 'overview' && (
                    <div className="space-y-6">
                        {/* Statistik-Karten */}
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                                <div className="text-sm text-slate-500 mb-1">Offene Rechnungen</div>
                                <div className="text-2xl font-bold text-slate-900">{stats.total}</div>
                                <div className="text-sm text-slate-600 mt-1">
                                    € {stats.totalAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                </div>
                            </div>
                            
                            <div className="bg-blue-50 p-4 rounded-xl border border-blue-200">
                                <div className="text-sm text-blue-600 mb-1">Überfällig</div>
                                <div className="text-2xl font-bold text-blue-700">{stats.overdue}</div>
                                <div className="text-sm text-blue-600 mt-1">
                                    € {stats.overdueAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                </div>
                            </div>
                            
                            <div className="bg-yellow-50 p-4 rounded-xl border border-yellow-200">
                                <div className="text-sm text-yellow-600 mb-1">Erinnerung</div>
                                <div className="text-2xl font-bold text-yellow-700">{stats.reminder}</div>
                                <div className="text-sm text-yellow-600 mt-1">
                                    € {stats.reminderAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                </div>
                            </div>
                            
                            <div className="bg-orange-50 p-4 rounded-xl border border-orange-200">
                                <div className="text-sm text-orange-600 mb-1">1. Mahnung</div>
                                <div className="text-2xl font-bold text-orange-700">{stats.dunning1}</div>
                                <div className="text-sm text-orange-600 mt-1">
                                    € {stats.dunning1Amount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                </div>
                            </div>
                            
                            <div className="bg-red-50 p-4 rounded-xl border border-red-200">
                                <div className="text-sm text-red-600 mb-1">2. Mahnung</div>
                                <div className="text-2xl font-bold text-red-700">{stats.dunning2}</div>
                                <div className="text-sm text-red-600 mt-1">
                                    € {stats.dunning2Amount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                </div>
                            </div>
                            
                            <div className="bg-red-100 p-4 rounded-xl border border-red-300">
                                <div className="text-sm text-red-700 mb-1">Inkasso/Anwalt</div>
                                <div className="text-2xl font-bold text-red-800">{stats.legal}</div>
                                <div className="text-sm text-red-700 mt-1">
                                    € {stats.legalAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                </div>
                            </div>
                        </div>

                        {/* Ampel-Übersicht */}
                        <div className="bg-slate-50 p-6 rounded-xl border border-slate-200">
                            <h3 className="text-lg font-semibold text-slate-900 mb-4">Eskalationsstufen</h3>
                            <div className="space-y-3">
                                {/* Stufe 1 */}
                                <div className="flex items-center gap-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                                    <div className="w-4 h-4 rounded-full bg-yellow-400"></div>
                                    <div className="flex-1">
                                        <div className="font-medium text-yellow-800">Zahlungserinnerung</div>
                                        <div className="text-sm text-yellow-600">Nach Fälligkeit - freundliche Erinnerung</div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-xl font-bold text-yellow-700">{stats.reminder}</div>
                                        <div className="text-sm text-yellow-600">Rechnungen</div>
                                    </div>
                                </div>

                                {/* Stufe 2 */}
                                <div className="flex items-center gap-4 p-3 bg-orange-50 border border-orange-200 rounded-lg">
                                    <div className="w-4 h-4 rounded-full bg-orange-400"></div>
                                    <div className="flex-1">
                                        <div className="font-medium text-orange-800">1. Mahnung</div>
                                        <div className="text-sm text-orange-600">+{dunningSettings.dunning1DaysAfterReminder} Tage - Formelle Mahnung</div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-xl font-bold text-orange-700">{stats.dunning1}</div>
                                        <div className="text-sm text-orange-600">Rechnungen</div>
                                    </div>
                                </div>

                                {/* Stufe 3 */}
                                <div className="flex items-center gap-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                                    <div className="w-4 h-4 rounded-full bg-red-500"></div>
                                    <div className="flex-1">
                                        <div className="font-medium text-red-800">2. Mahnung (Letzte Warnung)</div>
                                        <div className="text-sm text-red-600">+{dunningSettings.dunning2DaysAfterDunning1} Tage - Ankündigung rechtlicher Schritte</div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-xl font-bold text-red-700">{stats.dunning2}</div>
                                        <div className="text-sm text-red-600">Rechnungen</div>
                                    </div>
                                </div>

                                {/* Stufe 4 */}
                                <div className="flex items-center gap-4 p-3 bg-red-100 border border-red-300 rounded-lg">
                                    <div className="w-4 h-4 rounded-full bg-red-700"></div>
                                    <div className="flex-1">
                                        <div className="font-medium text-red-900">Inkasso / Anwalt</div>
                                        <div className="text-sm text-red-700">+{dunningSettings.legalDaysAfterDunning2} Tage - Übergabe an Rechtsanwalt</div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-xl font-bold text-red-800">{stats.legal}</div>
                                        <div className="text-sm text-red-700">Rechnungen</div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Handlungsbedarf */}
                        {(categorizedInvoices.overdue.length > 0 || 
                          categorizedInvoices.reminder.filter(i => calculateDunningLevel(i).level > 1).length > 0) && (
                            <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl">
                                <div className="flex items-center gap-2 text-amber-800 font-semibold mb-3">
                                    <AlertTriangle className="w-5 h-5" />
                                    Handlungsbedarf
                                </div>
                                <div className="space-y-2">
                                    {categorizedInvoices.overdue.slice(0, 5).map(inv => {
                                        const { daysOverdue, nextAction } = calculateDunningLevel(inv);
                                        return (
                                            <div key={inv.id} className="flex items-center justify-between p-3 bg-white rounded-lg border border-amber-200">
                                                <div>
                                                    <div className="font-medium text-slate-900">{inv.number} - {inv.customer}</div>
                                                    <div className="text-sm text-slate-500">{daysOverdue} Tage überfällig • {nextAction}</div>
                                                </div>
                                                <button
                                                    onClick={() => handleSendDunning(inv, 1)}
                                                    disabled={processing === inv.id}
                                                    className="px-3 py-1.5 bg-yellow-500 text-white rounded-lg text-sm font-medium hover:bg-yellow-600 disabled:opacity-50"
                                                >
                                                    {processing === inv.id ? 'Sende...' : 'Erinnerung senden'}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* MAHNUNGEN TAB */}
                {activeTab === 'pending' && (
                    <div className="space-y-4">
                        {/* Filter */}
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm text-slate-500">Filter:</span>
                            {[
                                { id: 'all', label: 'Alle', count: filteredInvoices.length },
                                { id: 'reminder', label: 'Erinnerung', count: stats.reminder, color: 'yellow' },
                                { id: 'dunning1', label: '1. Mahnung', count: stats.dunning1, color: 'orange' },
                                { id: 'dunning2', label: '2. Mahnung', count: stats.dunning2, color: 'red' },
                                { id: 'legal', label: 'Inkasso', count: stats.legal, color: 'red' }
                            ].map(f => (
                                <button
                                    key={f.id}
                                    onClick={() => setFilter(f.id as any)}
                                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                                        filter === f.id
                                            ? 'bg-brand-600 text-white'
                                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                >
                                    {f.label} ({f.count})
                                </button>
                            ))}
                        </div>

                        {/* Liste */}
                        <div className="space-y-2">
                            {filteredInvoices.length === 0 ? (
                                <div className="text-center py-12 text-slate-500">
                                    <CheckCircle className="w-12 h-12 mx-auto mb-3 text-green-500" />
                                    <div className="font-medium">Keine offenen Mahnungen</div>
                                    <div className="text-sm">Alle Rechnungen sind bezahlt oder noch nicht fällig.</div>
                                </div>
                            ) : (
                                filteredInvoices.map(inv => {
                                    const { level, daysOverdue, nextAction } = calculateDunningLevel(inv);
                                    const currentLevel = inv.dunningLevel || 0;
                                    const badge = getLevelBadge(currentLevel);
                                    const openAmount = inv.amount - (inv.paidAmount || 0);

                                    return (
                                        <div 
                                            key={inv.id} 
                                            className={`p-4 rounded-xl border-2 ${getLevelColor(currentLevel)} transition-all hover:shadow-md`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-4">
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <span className="font-bold text-lg">{inv.number}</span>
                                                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${badge.color}`}>
                                                                {badge.text}
                                                            </span>
                                                            {inv.dunningBlocked && (
                                                                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-200 text-slate-600">
                                                                    Gesperrt
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-sm mt-1">
                                                            <span className="font-medium">{inv.customer}</span>
                                                            {inv.dueDate && (
                                                                <span className="text-slate-500 ml-2">
                                                                    • Fällig: {new Date(inv.dueDate).toLocaleDateString('de-DE')}
                                                                    {daysOverdue > 0 && (
                                                                        <span className="text-red-600 font-medium"> ({daysOverdue} Tage überfällig)</span>
                                                                    )}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-4">
                                                    <div className="text-right">
                                                        <div className="text-lg font-bold">
                                                            € {openAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                                        </div>
                                                        {(inv.totalDunningFees || 0) > 0 && (
                                                            <div className="text-xs text-slate-500">
                                                                + € {inv.totalDunningFees?.toFixed(2)} Mahngebühren
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center gap-2">
                                                        {!inv.dunningBlocked && currentLevel < 4 && (
                                                            <button
                                                                onClick={() => handleSendDunning(inv, Math.min(currentLevel + 1, 4) as 1 | 2 | 3 | 4)}
                                                                disabled={processing === inv.id}
                                                                className={`px-3 py-2 rounded-lg text-sm font-medium text-white transition-colors ${
                                                                    currentLevel === 0 ? 'bg-yellow-500 hover:bg-yellow-600' :
                                                                    currentLevel === 1 ? 'bg-orange-500 hover:bg-orange-600' :
                                                                    currentLevel === 2 ? 'bg-red-500 hover:bg-red-600' :
                                                                    'bg-red-700 hover:bg-red-800'
                                                                } disabled:opacity-50`}
                                                            >
                                                                {processing === inv.id ? (
                                                                    <RefreshCw className="w-4 h-4 animate-spin" />
                                                                ) : (
                                                                    <>
                                                                        <Send className="w-4 h-4 inline mr-1" />
                                                                        {currentLevel === 0 ? 'Erinnerung' :
                                                                         currentLevel === 1 ? '1. Mahnung' :
                                                                         currentLevel === 2 ? '2. Mahnung' : 'An Anwalt'}
                                                                    </>
                                                                )}
                                                            </button>
                                                        )}
                                                        
                                                        <button
                                                            onClick={() => {
                                                                setSelectedInvoice(inv);
                                                                setIsDetailModalOpen(true);
                                                            }}
                                                            className="p-2 text-slate-500 hover:text-slate-700 hover:bg-white/50 rounded-lg"
                                                            title="Details"
                                                        >
                                                            <Eye className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Mahnhistorie kurz */}
                                            {inv.dunningHistory && inv.dunningHistory.length > 0 && (
                                                <div className="mt-3 pt-3 border-t border-current/20">
                                                    <div className="flex items-center gap-4 text-sm">
                                                        <History className="w-4 h-4" />
                                                        <span>Letzte Aktion: {inv.dunningHistory[inv.dunningHistory.length - 1].date}</span>
                                                        <span>•</span>
                                                        <span>{inv.dunningHistory.length} Mahnung(en) gesendet</span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                )}

                {/* VERLAUF TAB */}
                {activeTab === 'history' && (
                    <div className="space-y-4">
                        <h3 className="text-lg font-semibold text-slate-900">Mahnverlauf</h3>
                        
                        {outgoingInvoices
                            .filter(inv => inv.dunningHistory && inv.dunningHistory.length > 0)
                            .sort((a, b) => {
                                const dateA = a.dunningHistory?.[a.dunningHistory.length - 1]?.date || '';
                                const dateB = b.dunningHistory?.[b.dunningHistory.length - 1]?.date || '';
                                return dateB.localeCompare(dateA);
                            })
                            .map(inv => (
                                <div key={inv.id} className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                                    <div className="flex items-center justify-between mb-3">
                                        <div>
                                            <span className="font-bold">{inv.number}</span>
                                            <span className="text-slate-500 ml-2">• {inv.customer}</span>
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getLevelBadge(inv.dunningLevel || 0).color}`}>
                                            {getLevelBadge(inv.dunningLevel || 0).text}
                                        </span>
                                    </div>
                                    <div className="space-y-2">
                                        {inv.dunningHistory?.map((record, idx) => (
                                            <div key={record.id} className="flex items-center gap-3 text-sm">
                                                <div className={`w-2 h-2 rounded-full ${
                                                    record.level === 'reminder' ? 'bg-yellow-400' :
                                                    record.level === 'dunning1' ? 'bg-orange-400' :
                                                    record.level === 'dunning2' ? 'bg-red-400' : 'bg-red-700'
                                                }`}></div>
                                                <span className="text-slate-500">{record.date}</span>
                                                <span className="font-medium">
                                                    {record.level === 'reminder' ? 'Zahlungserinnerung' :
                                                     record.level === 'dunning1' ? '1. Mahnung' :
                                                     record.level === 'dunning2' ? '2. Mahnung' : 'Inkasso'}
                                                </span>
                                                <span className="text-slate-400">via {record.sentVia}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}

                        {outgoingInvoices.filter(inv => inv.dunningHistory && inv.dunningHistory.length > 0).length === 0 && (
                            <div className="text-center py-12 text-slate-500">
                                <History className="w-12 h-12 mx-auto mb-3 opacity-30" />
                                <div>Noch keine Mahnungen versendet</div>
                            </div>
                        )}
                    </div>
                )}

                {/* EINSTELLUNGEN TAB */}
                {activeTab === 'settings' && (
                    <div className="max-w-2xl space-y-6">
                        <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-slate-900">Mahnwesen Einstellungen</h3>
                            {settingsChanged && (
                                <span className="text-sm text-amber-600 flex items-center gap-1">
                                    <AlertCircle className="w-4 h-4" />
                                    Ungespeicherte Änderungen
                                </span>
                            )}
                        </div>
                        
                        {/* Zeiträume */}
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                            <h4 className="font-medium text-slate-900 mb-4">Eskalationszeiträume</h4>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">
                                        Tage nach Fälligkeit → Erinnerung
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={dunningSettings.reminderDaysAfterDue}
                                        onChange={(e) => updateSetting('reminderDaysAfterDue', Number(e.target.value))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">
                                        Tage nach Erinnerung → 1. Mahnung
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        value={dunningSettings.dunning1DaysAfterReminder}
                                        onChange={(e) => updateSetting('dunning1DaysAfterReminder', Number(e.target.value))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">
                                        Tage nach 1. Mahnung → 2. Mahnung
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        value={dunningSettings.dunning2DaysAfterDunning1}
                                        onChange={(e) => updateSetting('dunning2DaysAfterDunning1', Number(e.target.value))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">
                                        Tage nach 2. Mahnung → Inkasso
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        value={dunningSettings.legalDaysAfterDunning2}
                                        onChange={(e) => updateSetting('legalDaysAfterDunning2', Number(e.target.value))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Mahngebühren */}
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                            <h4 className="font-medium text-slate-900 mb-4">Mahngebühren (€)</h4>
                            <div className="grid grid-cols-3 gap-4">
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">Erinnerung</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.5"
                                        value={dunningSettings.reminderFee}
                                        onChange={(e) => updateSetting('reminderFee', Number(e.target.value))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">1. Mahnung</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.5"
                                        value={dunningSettings.dunning1Fee}
                                        onChange={(e) => updateSetting('dunning1Fee', Number(e.target.value))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">2. Mahnung</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.5"
                                        value={dunningSettings.dunning2Fee}
                                        onChange={(e) => updateSetting('dunning2Fee', Number(e.target.value))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Anwalt */}
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                            <h4 className="font-medium text-slate-900 mb-4">Anwalt / Inkasso</h4>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">Anwalt Name</label>
                                    <input
                                        type="text"
                                        value={dunningSettings.lawyerName || ''}
                                        onChange={(e) => updateSetting('lawyerName', e.target.value)}
                                        placeholder="RA Dr. Mustermann"
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm text-slate-600 mb-1">Anwalt E-Mail</label>
                                    <input
                                        type="email"
                                        value={dunningSettings.lawyerEmail || ''}
                                        onChange={(e) => updateSetting('lawyerEmail', e.target.value)}
                                        placeholder="anwalt@kanzlei.at"
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Auto-E-Mail */}
                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                            <label className="flex items-center gap-3 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={dunningSettings.autoSendEmails}
                                    onChange={(e) => updateSetting('autoSendEmails', e.target.checked)}
                                    className="w-5 h-5 rounded border-slate-300"
                                />
                                <div>
                                    <div className="font-medium text-slate-900">Automatische E-Mails</div>
                                    <div className="text-sm text-slate-500">
                                        Mahnungen werden automatisch per E-Mail versendet (erfordert E-Mail-Konfiguration)
                                    </div>
                                </div>
                            </label>
                        </div>

                        <button 
                            onClick={handleSaveSettings}
                            disabled={!settingsChanged}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                                settingsChanged 
                                    ? 'bg-brand-600 text-white hover:bg-brand-700' 
                                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                            }`}
                        >
                            <Save className="w-4 h-4" />
                            Einstellungen speichern
                        </button>
                    </div>
                )}
            </div>

            {/* Detail Modal */}
            {isDetailModalOpen && selectedInvoice && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                        <div className="p-6 border-b border-slate-200">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h2 className="text-xl font-bold text-slate-900">{selectedInvoice.number}</h2>
                                    <p className="text-slate-500">{selectedInvoice.customer}</p>
                                </div>
                                <button
                                    onClick={() => setIsDetailModalOpen(false)}
                                    className="p-2 hover:bg-slate-100 rounded-lg"
                                >
                                    <XCircle className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                        <div className="p-6 space-y-4">
                            {/* Rechnungsdetails */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <div className="text-sm text-slate-500">Rechnungsdatum</div>
                                    <div className="font-medium">{new Date(selectedInvoice.date).toLocaleDateString('de-DE')}</div>
                                </div>
                                <div>
                                    <div className="text-sm text-slate-500">Fälligkeitsdatum</div>
                                    <div className="font-medium">{selectedInvoice.dueDate ? new Date(selectedInvoice.dueDate).toLocaleDateString('de-DE') : '-'}</div>
                                </div>
                                <div>
                                    <div className="text-sm text-slate-500">Rechnungsbetrag</div>
                                    <div className="font-medium">€ {selectedInvoice.amount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</div>
                                </div>
                                <div>
                                    <div className="text-sm text-slate-500">Offener Betrag</div>
                                    <div className="font-medium text-red-600">
                                        € {(selectedInvoice.amount - (selectedInvoice.paidAmount || 0)).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                                    </div>
                                </div>
                            </div>

                            {/* Mahnhistorie */}
                            <div>
                                <h4 className="font-medium text-slate-900 mb-3">Mahnhistorie</h4>
                                {selectedInvoice.dunningHistory && selectedInvoice.dunningHistory.length > 0 ? (
                                    <div className="space-y-2">
                                        {selectedInvoice.dunningHistory.map(record => (
                                            <div key={record.id} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                                                <div className={`w-3 h-3 rounded-full ${
                                                    record.level === 'reminder' ? 'bg-yellow-400' :
                                                    record.level === 'dunning1' ? 'bg-orange-400' :
                                                    record.level === 'dunning2' ? 'bg-red-400' : 'bg-red-700'
                                                }`}></div>
                                                <div className="flex-1">
                                                    <div className="font-medium">
                                                        {record.level === 'reminder' ? 'Zahlungserinnerung' :
                                                         record.level === 'dunning1' ? '1. Mahnung' :
                                                         record.level === 'dunning2' ? '2. Mahnung' : 'Inkasso-Übergabe'}
                                                    </div>
                                                    <div className="text-sm text-slate-500">
                                                        {record.date} • {record.sentVia} • von {record.sentBy}
                                                    </div>
                                                </div>
                                                {record.emailSent && (
                                                    <Mail className="w-4 h-4 text-green-500" />
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-slate-500 text-sm">Noch keine Mahnungen versendet</div>
                                )}
                            </div>

                            {/* Aktionen */}
                            <div className="flex gap-3 pt-4 border-t border-slate-200">
                                {!selectedInvoice.dunningBlocked ? (
                                    <button
                                        onClick={() => {
                                            const reason = prompt('Grund für Sperrung:');
                                            if (reason) handleBlockDunning(selectedInvoice, reason);
                                        }}
                                        className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg font-medium hover:bg-slate-200"
                                    >
                                        <Pause className="w-4 h-4 inline mr-2" />
                                        Mahnung sperren
                                    </button>
                                ) : (
                                    <button
                                        onClick={() => handleUnblockDunning(selectedInvoice)}
                                        className="px-4 py-2 bg-green-100 text-green-700 rounded-lg font-medium hover:bg-green-200"
                                    >
                                        <Play className="w-4 h-4 inline mr-2" />
                                        Mahnung entsperren
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default DunningManagement;
