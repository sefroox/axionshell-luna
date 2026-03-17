import React, { useState, useEffect } from 'react';
import { Save, RefreshCw, Database, Server, Users, UserPlus, Trash2, CheckCircle, X, Building2, Upload, AlertTriangle, Bot, BrainCircuit, Smartphone, QrCode, Cloud, Download, FileJson, FileCode, FileType, LayoutTemplate, Mail, Edit2, FolderArchive, Package, ListChecks, Send, Activity, Landmark, Keyboard, ShieldCheck, Globe, Phone, Briefcase, Lock, Plug, Languages, Plus, Star, Info, FileSignature, Palette, Eye } from 'lucide-react';
import { User, UserRole, CompanySettings, FinApiConfig, EmailAccount, Company } from '../types';
import { testAIConnection } from '../services/geminiService';  // Geht jetzt über Backend
import { checkBackendStatus, authFetch, getApiUrl } from '../services/apiService';
import { getServerJsContent } from '../utils/serverTemplate';
import { NAV_ITEMS } from '../constants';
import { useLanguage } from '../contexts/LanguageContext';
import { generateInvoiceHTML } from '../services/invoiceTemplates';

interface SystemProps {
  users?: User[];
  companies?: Company[];
  onAddUser?: (user: User) => void;
  onEditUser?: (user: User) => void;
  onDeleteUser?: (id: string) => void;
  onUpdateUserRole?: (id: string, role: UserRole) => void;
  userRole?: UserRole;
  companySettings?: CompanySettings;
  onUpdateCompanySettings?: (settings: CompanySettings) => void;
  onFactoryReset?: () => void;
}

const System: React.FC<SystemProps> = ({ users = [], companies = [], onAddUser, onDeleteUser, onEditUser, onUpdateUserRole, userRole = 'admin', companySettings, onUpdateCompanySettings, onFactoryReset }) => {
  const [activeTab, setActiveTab] = useState<'reset' | 'users' | 'company' | 'server' | 'mail' | 'finapi' | 'language' | 'apiusers' | 'dunning'>('company');
  const prefix = localStorage.getItem('dbPrefix') || 'nexgen_';
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  
  // Language Hook
  const { language, setLanguage, t, languages } = useLanguage();
  
  // User Form State
  const [userData, setUserData] = useState<Partial<User>>({ role: 'user', allowedModules: NAV_ITEMS.map(i => i.id), canApprove: false, canCreateCompanies: false, allowedCompanies: [] });
  
  // API-Benutzer States
  const [isApiUserModalOpen, setIsApiUserModalOpen] = useState(false);
  const [apiUserData, setApiUserData] = useState<Partial<User>>({ 
    name: '', 
    email: '', 
    role: 'user', 
    allowedCompanies: [], 
    isApiUser: true,
    modulePermissions: {},
    canApprove: false
  });
  const [generatedApiKey, setGeneratedApiKey] = useState<string | null>(null);
  const [isGeneratingKey, setIsGeneratingKey] = useState(false);
  
  // Module für KI-Berechtigungen
  const API_MODULES = [
    { id: 'invoices_incoming', label: 'Eingangsrechnungen', icon: '📥' },
    { id: 'invoices_outgoing', label: 'Ausgangsrechnungen', icon: '📤' },
    { id: 'contacts', label: 'Kontakte', icon: '👥' },
    { id: 'projects', label: 'Projekte', icon: '📁' },
    { id: 'offers', label: 'Angebote', icon: '📋' },
    { id: 'tasks', label: 'Aufgaben', icon: '✅' },
    { id: 'banking', label: 'Banking', icon: '🏦' },
    { id: 'employees', label: 'Mitarbeiter', icon: '👤' },
    { id: 'documents', label: 'Dokumente', icon: '📄' }
  ];
  
  const [testStatus, setTestStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [testMessage, setTestMessage] = useState('');
  const [isRealBackend, setIsRealBackend] = useState(false);
  // WhatsApp States entfernt
  const [settingsForm, setSettingsForm] = useState<CompanySettings>(companySettings || {
      name: '', address: '', street: '', houseNumber: '', stairDoor: '', zip: '', city: '', email: '', phone: '', website: '', uid: '', taxNumber: '', taxOffice: 'Finanzamt Österreich', fn: '', court: '', bankName: '', iban: '', bic: '', owner: '', aiProvider: 'google', aiModel: 'gemini-2.5-flash', whatsappConnected: false,
      legalForm: 'einzelunternehmen', isSmallBusiness: false, foundingDate: '', shareCapital: 0, fiscalYearStart: '01-01'
  });

  // E-Mail-Konto Modal States
  const [isEmailAccountModalOpen, setIsEmailAccountModalOpen] = useState(false);
  const [editingEmailAccount, setEditingEmailAccount] = useState<EmailAccount | null>(null);
  const [emailAccountForm, setEmailAccountForm] = useState<Partial<EmailAccount>>({
    name: '',
    email: '',
    incomingHost: '',
    incomingPort: '993',
    incomingUser: '',
    incomingPass: '',
    incomingSecure: true,
    outgoingHost: '',
    outgoingPort: '587',
    outgoingUser: '',
    outgoingPass: '',
    outgoingSecure: true,
    senderName: '',
    isDefault: false
  });
  const [emailTestStatus, setEmailTestStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [emailTestMessage, setEmailTestMessage] = useState('');

  // WhatsApp Pairing States entfernt

  useEffect(() => {
      checkBackendStatus().then(connected => {
          setIsRealBackend(connected);
      });
  }, []);

  useEffect(() => { if (companySettings) setSettingsForm(companySettings); }, [companySettings]);

  // WhatsApp QR-Polling useEffect entfernt

  const openAddUserModal = () => { 
      setIsEditMode(false); 
      setUserData({ 
          role: 'user', 
          allowedModules: NAV_ITEMS.map(i => i.id), // Default all
          canApprove: false,
          canCreateCompanies: false,
          allowedCompanies: [], // Leer = alle Firmen erlaubt
          password: ''
      }); 
      setIsUserModalOpen(true); 
  };
  
  const openEditUserModal = (user: User) => { 
      setIsEditMode(true); 
      setUserData({ ...user, password: '' }); 
      setIsUserModalOpen(true); 
  };
  
  const handleSaveUser = () => {
      if (!userData.name || !userData.email) return alert("Bitte Name und Email angeben.");
      
      const finalUser: User = {
          id: userData.id || `u-${Date.now()}`,
          name: userData.name!,
          email: userData.email!,
          role: userData.role || 'user',
          lastLogin: userData.lastLogin || 'Noch nie',
          password: userData.password || '123456', // In real app, handle logic to keep old pw if empty
          allowedModules: userData.allowedModules || [],
          canApprove: userData.canApprove || false,
          canCreateCompanies: userData.canCreateCompanies || false,
          allowedCompanies: userData.allowedCompanies || []
      };

      // Keep existing password if not changed in edit mode
      if (isEditMode && !userData.password) {
          const existingUser = users.find(u => u.id === userData.id);
          if (existingUser) finalUser.password = existingUser.password;
      }

      if (isEditMode && onEditUser) {
          onEditUser(finalUser);
          setSuccessMsg(`Benutzer '${finalUser.name}' erfolgreich aktualisiert.`);
      } else if (onAddUser) {
          onAddUser(finalUser);
          setSuccessMsg("Benutzer erfolgreich angelegt.");
      }
      
      setIsUserModalOpen(false);
      // Clear toast after 3s
      setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleDeleteUserWrapper = (id: string) => {
      if (onDeleteUser && confirm("Diesen Benutzer wirklich löschen?")) {
          onDeleteUser(id);
          setSuccessMsg("Benutzer wurde gelöscht.");
          setTimeout(() => setSuccessMsg(null), 3000);
      }
  };

  const toggleModule = (moduleId: string) => {
      const current = userData.allowedModules || [];
      if (current.includes(moduleId)) {
          setUserData({ ...userData, allowedModules: current.filter(id => id !== moduleId) });
      } else {
          setUserData({ ...userData, allowedModules: [...current, moduleId] });
      }
  };

  const toggleCompany = (companyId: string) => {
      const current = userData.allowedCompanies || [];
      if (current.includes(companyId)) {
          setUserData({ ...userData, allowedCompanies: current.filter(id => id !== companyId) });
      } else {
          setUserData({ ...userData, allowedCompanies: [...current, companyId] });
      }
  };

  // ============================================
  // API-BENUTZER FUNKTIONEN
  // ============================================
  const toggleApiUserCompany = (companyId: string) => {
      const current = apiUserData.allowedCompanies || [];
      if (current.includes(companyId)) {
          setApiUserData({ ...apiUserData, allowedCompanies: current.filter(id => id !== companyId) });
      } else {
          setApiUserData({ ...apiUserData, allowedCompanies: [...current, companyId] });
      }
  };

  const openApiUserModal = () => {
      setApiUserData({ 
        name: '', 
        email: '', 
        role: 'user', 
        allowedCompanies: [], 
        isApiUser: true,
        modulePermissions: {},
        canApprove: false
      });
      setGeneratedApiKey(null);
      setIsApiUserModalOpen(true);
  };

  const setModulePermission = (moduleId: string, permission: 'none' | 'read' | 'readwrite') => {
    const current = apiUserData.modulePermissions || {};
    if (permission === 'none') {
      const { [moduleId]: _, ...rest } = current;
      setApiUserData({ ...apiUserData, modulePermissions: rest });
    } else {
      setApiUserData({ ...apiUserData, modulePermissions: { ...current, [moduleId]: permission } });
    }
  };

  const handleCreateApiUser = async () => {
      if (!apiUserData.name) return alert("Bitte einen Namen für den KI-Benutzer angeben.");
      
      // Prüfe ob mindestens ein Modul-Recht vergeben wurde
      const hasPermissions = Object.keys(apiUserData.modulePermissions || {}).length > 0;
      if (!hasPermissions) {
          return alert("Bitte mindestens ein Modul-Recht vergeben (Lesen oder Lesen+Schreiben).");
      }
      
      try {
          // Erstelle User mit generierter ID
          const newUser = {
              id: `api_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
              name: apiUserData.name,
              email: apiUserData.email || `${apiUserData.name?.toLowerCase().replace(/\s+/g, '-')}@api.local`,
              password: Math.random().toString(36).substring(2, 15), // Zufälliges Passwort (wird nicht verwendet)
              role: 'user' as const,
              isApiUser: true,
              modulePermissions: apiUserData.modulePermissions || {},
              canApprove: apiUserData.canApprove || false,
              allowedCompanies: apiUserData.allowedCompanies || [],
              allowedModules: NAV_ITEMS.map(i => i.id) // Alle Module für Navigation (Rechte separat geprüft)
          };
          
          if (onAddUser) {
              onAddUser(newUser as User);
          }
          
          setSuccessMsg(`KI-Benutzer "${apiUserData.name}" erstellt. Generiere jetzt einen API-Key.`);
          setIsApiUserModalOpen(false);
          setTimeout(() => setSuccessMsg(null), 5000);
      } catch (error) {
          console.error('Fehler beim Erstellen des API-Benutzers:', error);
          alert("Fehler beim Erstellen des API-Benutzers");
      }
  };

  const generateApiKey = async (userId: string) => {
      if (!userId) {
          alert("Fehler: Benutzer-ID fehlt. Bitte Seite neu laden und erneut versuchen.");
          return;
      }
      setIsGeneratingKey(true);
      try {
          const response = await authFetch(`/api/users/${userId}/generate-api-key`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' }
          });
          
          if (response.ok) {
              const data = await response.json();
              setGeneratedApiKey(data.apiKey);
              setSuccessMsg("API-Key wurde generiert! Kopiere ihn jetzt - er wird nur einmal angezeigt.");
              setTimeout(() => setSuccessMsg(null), 10000);
          } else {
              const error = await response.json();
              alert(`Fehler: ${error.error}`);
          }
      } catch (error) {
          console.error('API-Key Generierung fehlgeschlagen:', error);
          alert("Fehler beim Generieren des API-Keys. Prüfe die Konsole.");
      }
      setIsGeneratingKey(false);
  };

  const revokeApiKey = async (userId: string, userName: string) => {
      if (!confirm(`API-Key für "${userName}" wirklich deaktivieren? Die KI kann sich dann nicht mehr anmelden.`)) return;
      
      try {
          const response = await authFetch(`/api/users/${userId}/revoke-api-key`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' }
          });
          
          if (response.ok) {
              setSuccessMsg(`API-Key für "${userName}" wurde deaktiviert.`);
              setTimeout(() => setSuccessMsg(null), 3000);
              // User-Liste neu laden würde hier passieren via WebSocket
          } else {
              const error = await response.json();
              alert(`Fehler: ${error.error}`);
          }
      } catch (error) {
          alert("Fehler beim Deaktivieren des API-Keys");
      }
  };

  const copyToClipboard = (text: string) => {
      navigator.clipboard.writeText(text);
      setSuccessMsg("In Zwischenablage kopiert!");
      setTimeout(() => setSuccessMsg(null), 2000);
  };

  // Filter für API-Benutzer
  const apiUsers = users.filter(u => u.isApiUser);
  const regularUsers = users.filter(u => !u.isApiUser);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => { 
    if (e.target.files && e.target.files[0]) { 
      const file = e.target.files[0];
      
      // Logo als Datei zum Backend hochladen
      try {
        const formData = new FormData();
        formData.append('logo', file);
        
        const token = localStorage.getItem('authToken');
        const res = await fetch(`${getApiUrl()}/settings/logo?prefix=${encodeURIComponent(prefix)}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData
        });
        
        if (!res.ok) throw new Error('Upload fehlgeschlagen');
        const data = await res.json();
        
        // Settings mit Pfad aktualisieren (kein base64!)
        setSettingsForm(prev => ({ 
          ...prev, 
          logo: data.logoUrl,
          logoUrl: data.logoUrl
        }));
        setSuccessMsg('Logo hochgeladen!');
        setTimeout(() => setSuccessMsg(null), 2000);
        console.log(`📷 Logo hochgeladen: ${data.logoUrl} (${Math.round(data.size / 1024)}KB)`);
      } catch (err) {
        console.error('Logo Upload Fehler:', err);
        alert('Logo konnte nicht hochgeladen werden');
      }
    } 
  };
  
  const handleLogoDelete = async () => {
    try {
      const token = localStorage.getItem('authToken');
      await fetch(`${getApiUrl()}/settings/logo?prefix=${encodeURIComponent(prefix)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      setSettingsForm(prev => ({ ...prev, logo: '', logoUrl: '' }));
      setSuccessMsg('Logo entfernt!');
      setTimeout(() => setSuccessMsg(null), 2000);
    } catch (err) {
      console.error('Logo Löschen Fehler:', err);
    }
  };
  const handleSaveSettings = () => { if (onUpdateCompanySettings) { onUpdateCompanySettings(settingsForm); setSuccessMsg("Firmendaten erfolgreich gespeichert."); setTimeout(() => setSuccessMsg(null), 3000); } };
  
  // WhatsApp Actions entfernt

  // AI Actions
  const handleTestAI = async () => {
      setTestStatus('loading');
      const res = await testAIConnection(settingsForm);
      setTestStatus(res.success ? 'success' : 'error');
      setTestMessage(res.message);
  };

  // FinAPI Update Helper
  const updateFinApi = (key: keyof FinApiConfig, value: any) => {
      setSettingsForm(prev => ({
          ...prev,
          finApiConfig: {
              ...prev.finApiConfig || { clientId: '', clientSecret: '', sandbox: true },
              [key]: value
          }
      }));
  };

  return (
    <div className="space-y-6 animate-fade-in relative">
        {/* SUCCESS TOAST */}
        {successMsg && (
            <div className="fixed top-20 right-8 bg-green-100 border border-green-200 text-green-800 px-6 py-4 rounded-xl shadow-lg flex items-center z-[60] animate-slide-up">
                <CheckCircle className="w-6 h-6 mr-3 text-green-600" />
                <div>
                    <h4 className="font-bold">Erfolgreich</h4>
                    <p className="text-sm">{successMsg}</p>
                </div>
            </div>
        )}

       {/* Header */}
       <div className="flex flex-col md:flex-row justify-between items-center">
         <h1 className="text-2xl font-bold text-slate-800">System & Einstellungen</h1>
         <div className="flex bg-white p-1 rounded-lg border border-slate-200 overflow-x-auto mt-4 md:mt-0">
            {userRole === 'admin' && (
                <button onClick={() => setActiveTab('company')} className={`px-4 py-2 rounded text-sm font-medium whitespace-nowrap ${activeTab === 'company' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>Firma</button>
            )}
            <button onClick={() => setActiveTab('users')} className={`px-4 py-2 rounded text-sm font-medium whitespace-nowrap ${activeTab === 'users' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>Benutzer</button>
            {userRole === 'admin' && (
                <button onClick={() => setActiveTab('apiusers')} className={`px-4 py-2 rounded text-sm font-medium whitespace-nowrap flex items-center ${activeTab === 'apiusers' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>
                    <Bot className="w-4 h-4 mr-1.5" />KI-Zugang
                </button>
            )}
            <button onClick={() => setActiveTab('language')} className={`px-4 py-2 rounded text-sm font-medium whitespace-nowrap flex items-center ${activeTab === 'language' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>
                <Languages className="w-4 h-4 mr-1.5" />Sprache
            </button>
            <button onClick={() => setActiveTab('reset')} className={`px-4 py-2 rounded text-sm font-medium whitespace-nowrap ${activeTab === 'reset' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>Zurücksetzen</button>
            {userRole === 'admin' && (
                <>
                    <button onClick={() => setActiveTab('mail')} className={`px-4 py-2 rounded text-sm font-medium whitespace-nowrap ${activeTab === 'mail' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>E-Mail</button>
                    <button onClick={() => setActiveTab('dunning')} className={`px-4 py-2 rounded text-sm font-medium whitespace-nowrap ${activeTab === 'dunning' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>Mahnwesen</button>
                    <button onClick={() => setActiveTab('finapi')} className={`px-4 py-2 rounded text-sm font-medium whitespace-nowrap ${activeTab === 'finapi' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>FinAPI</button>
                </>
            )}
         </div>
       </div>

       {/* TABS */}
       
       {/* --- TAB: FIRMA (Restored Detailed Form) --- */}
       {activeTab === 'company' && (
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
               <div className="p-6 border-b border-slate-100 flex justify-between items-start bg-slate-50">
                   <div>
                       <h2 className="text-lg font-bold text-slate-800 flex items-center"><Building2 className="w-5 h-5 mr-2 text-brand-600"/> Firmendaten</h2>
                       <p className="text-sm text-slate-500 mt-1">Diese Daten erscheinen auf allen Rechnungen und Berichten.</p>
                   </div>
                   {(settingsForm.logo || settingsForm.logoUrl) && <img src={settingsForm.logo || settingsForm.logoUrl} alt="Logo" className="h-12 object-contain bg-white p-1 rounded border border-slate-200" />}
               </div>
               
               <div className="p-8 space-y-8">
                   {/* Logo Upload */}
                   <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-4">
                       <div className="flex items-center space-x-4">
                           <div className="flex-1">
                               <h3 className="text-sm font-bold text-slate-800">Firmenlogo</h3>
                               <p className="text-xs text-slate-500">Wird oben rechts auf Dokumenten angezeigt.</p>
                           </div>
                           {(settingsForm.logo || settingsForm.logoUrl) && (
                               <div className="flex items-center gap-2">
                                   <button onClick={handleLogoDelete} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded" title="Logo entfernen">
                                       <Trash2 className="w-4 h-4" />
                                   </button>
                               </div>
                           )}
                           <label className="cursor-pointer bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 flex items-center shadow-sm transition-colors">
                               <Upload className="w-4 h-4 mr-2" /> {(settingsForm.logo || settingsForm.logoUrl) ? 'Ändern' : 'Hochladen'}
                               <input type="file" className="hidden" accept="image/jpeg,image/png,image/svg+xml,image/webp" onChange={handleLogoUpload} />
                           </label>
                       </div>
                       {(settingsForm.logo || settingsForm.logoUrl) && (
                           <div className="space-y-3 pt-2 border-t border-slate-200">
                               <div className="flex items-center justify-between">
                                   <label className="text-xs font-medium text-slate-600">Logo-Größe auf Rechnungen</label>
                                   <span className="text-xs font-bold text-brand-600 bg-brand-50 px-2 py-0.5 rounded">{settingsForm.logoSize || 60}px</span>
                               </div>
                               <input 
                                   type="range" min="30" max="120" step="5"
                                   value={settingsForm.logoSize || 60}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, logoSize: parseInt(e.target.value) }))}
                                   className="w-full accent-brand-600"
                               />
                               <div className="flex justify-between text-[10px] text-slate-400"><span>Klein</span><span>Standard</span><span>Groß</span></div>
                               <div className="flex items-center justify-center bg-white rounded-lg border border-dashed border-slate-300 p-4">
                                   <img 
                                       src={settingsForm.logo || settingsForm.logoUrl} 
                                       alt="Logo Vorschau" 
                                       style={{ height: `${settingsForm.logoSize || 60}px` }}
                                       className="object-contain"
                                   />
                               </div>
                           </div>
                       )}
                   </div>

                   <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                       {/* Linke Spalte: Allgemein & Adresse */}
                       <div className="space-y-6">
                           <div className="space-y-4">
                               <h3 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center"><Briefcase className="w-4 h-4 mr-2"/> Stammdaten</h3>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Firmenname (Rechtsform)</label>
                                   <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm focus:ring-brand-500 focus:border-brand-500" value={settingsForm.name} onChange={e => setSettingsForm({...settingsForm, name: e.target.value})} placeholder="z.B. Muster GmbH" />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Geschäftsführer / Inhaber</label>
                                   <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.owner} onChange={e => setSettingsForm({...settingsForm, owner: e.target.value})} placeholder="Max Mustermann" />
                               </div>
                           </div>

                           <div className="space-y-4">
                               <h3 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center"><Activity className="w-4 h-4 mr-2"/> Anschrift</h3>
                               <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                   <div className="col-span-2">
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Straße</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.street || ''} onChange={e => setSettingsForm({...settingsForm, street: e.target.value, address: `${e.target.value} ${settingsForm.houseNumber || ''}`.trim()})} placeholder="Musterstraße" />
                                   </div>
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Hausnummer</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.houseNumber || ''} onChange={e => setSettingsForm({...settingsForm, houseNumber: e.target.value, address: `${settingsForm.street || ''} ${e.target.value}`.trim()})} placeholder="1" />
                                   </div>
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Stiege / Tür</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.stairDoor || ''} onChange={e => setSettingsForm({...settingsForm, stairDoor: e.target.value})} placeholder="Stiege 2 / Top 5" />
                                   </div>
                               </div>
                               <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                   <div className="col-span-1">
                                       <label className="block text-xs font-bold text-slate-500 mb-1">PLZ</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.zip} onChange={e => setSettingsForm({...settingsForm, zip: e.target.value})} placeholder="1010" />
                                   </div>
                                   <div className="col-span-2">
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Ort</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.city} onChange={e => setSettingsForm({...settingsForm, city: e.target.value})} placeholder="Wien" />
                                   </div>
                               </div>
                           </div>
                           
                           <div className="space-y-4">
                               <h3 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center"><Phone className="w-4 h-4 mr-2"/> Kommunikation</h3>
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">E-Mail</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.email} onChange={e => setSettingsForm({...settingsForm, email: e.target.value})} />
                                   </div>
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Telefon</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.phone} onChange={e => setSettingsForm({...settingsForm, phone: e.target.value})} />
                                   </div>
                                   <div className="col-span-2">
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Webseite</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.website} onChange={e => setSettingsForm({...settingsForm, website: e.target.value})} />
                                   </div>
                               </div>
                           </div>
                       </div>

                       {/* Rechte Spalte: Rechtliches & Bank */}
                       <div className="space-y-6">
                           <div className="space-y-4">
                               <h3 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center"><ShieldCheck className="w-4 h-4 mr-2"/> Rechtliche Daten</h3>
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">UID-Nummer</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.uid} onChange={e => setSettingsForm({...settingsForm, uid: e.target.value})} placeholder="ATU..." />
                                   </div>
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Steuernummer (für UVA/U30)</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.taxNumber || ''} onChange={e => setSettingsForm({...settingsForm, taxNumber: e.target.value})} placeholder="12/345/6789" />
                                   </div>
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Finanzamt</label>
                                   <select className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.taxOffice || 'Finanzamt Österreich'} onChange={e => setSettingsForm({...settingsForm, taxOffice: e.target.value})}>
                                       <option value="Finanzamt Österreich">Finanzamt Österreich</option>
                                       <option value="Finanzamt für Großbetriebe">Finanzamt für Großbetriebe</option>
                                   </select>
                               </div>
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Firmenbuchnummer (FN)</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.fn} onChange={e => setSettingsForm({...settingsForm, fn: e.target.value})} />
                                   </div>
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Firmenbuchgericht</label>
                                       <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.court} onChange={e => setSettingsForm({...settingsForm, court: e.target.value})} />
                                   </div>
                               </div>
                           </div>

                           {/* Rechtsform & Bilanzierung */}
                           <div className="space-y-4">
                               <h3 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center"><Briefcase className="w-4 h-4 mr-2"/> Rechtsform & Bilanzierung</h3>
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Rechtsform</label>
                                       <select 
                                         className="w-full border-slate-300 rounded-lg p-2.5 text-sm"
                                         value={settingsForm.legalForm || 'einzelunternehmen'}
                                         onChange={e => setSettingsForm({...settingsForm, legalForm: e.target.value as any})}
                                       >
                                           <option value="einzelunternehmen">Einzelunternehmen (e.U.)</option>
                                           <option value="gmbh">GmbH</option>
                                           <option value="kg">KG (Kommanditgesellschaft)</option>
                                           <option value="og">OG (Offene Gesellschaft)</option>
                                           <option value="ag">AG (Aktiengesellschaft)</option>
                                           <option value="gesnbr">GesbR (Gesellschaft bürgerlichen Rechts)</option>
                                           <option value="verein">Verein</option>
                                       </select>
                                   </div>
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Gründungsdatum</label>
                                       <input 
                                         type="date"
                                         className="w-full border-slate-300 rounded-lg p-2.5 text-sm" 
                                         value={settingsForm.foundingDate || ''} 
                                         onChange={e => setSettingsForm({...settingsForm, foundingDate: e.target.value})} 
                                       />
                                   </div>
                               </div>
                               
                               {(settingsForm.legalForm === 'gmbh' || settingsForm.legalForm === 'ag') && (
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Stammkapital / Grundkapital (€)</label>
                                       <input 
                                         type="number"
                                         className="w-full border-slate-300 rounded-lg p-2.5 text-sm" 
                                         value={settingsForm.shareCapital || ''} 
                                         onChange={e => setSettingsForm({...settingsForm, shareCapital: parseFloat(e.target.value) || 0})}
                                         placeholder={settingsForm.legalForm === 'gmbh' ? 'Min. 35.000 €' : 'Min. 70.000 €'}
                                       />
                                   </div>
                               )}
                               
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                   <div>
                                       <label className="block text-xs font-bold text-slate-500 mb-1">Wirtschaftsjahr-Beginn</label>
                                       <select 
                                         className="w-full border-slate-300 rounded-lg p-2.5 text-sm"
                                         value={settingsForm.fiscalYearStart || '01-01'}
                                         onChange={e => setSettingsForm({...settingsForm, fiscalYearStart: e.target.value})}
                                       >
                                           <option value="01-01">1. Januar (Kalenderjahr)</option>
                                           <option value="04-01">1. April</option>
                                           <option value="07-01">1. Juli</option>
                                           <option value="10-01">1. Oktober</option>
                                       </select>
                                   </div>
                                   <div className="flex items-center pt-6">
                                       <input 
                                         type="checkbox"
                                         id="isSmallBusiness"
                                         className="w-5 h-5 text-brand-600 rounded border-slate-300 mr-3"
                                         checked={settingsForm.isSmallBusiness || false}
                                         onChange={e => setSettingsForm({...settingsForm, isSmallBusiness: e.target.checked})}
                                       />
                                       <label htmlFor="isSmallBusiness" className="text-sm">
                                           <span className="font-bold text-slate-700">Kleinunternehmerregelung</span>
                                           <span className="block text-xs text-slate-500">§6 Abs.1 Z27 UStG - Umsatz unter € 35.000/Jahr</span>
                                       </label>
                                   </div>
                               </div>

                               {/* Info-Box für Rechtsform */}
                               <div className="bg-blue-50 p-3 rounded-lg border border-blue-200 text-xs text-blue-700">
                                   <strong>Hinweis:</strong> Die Rechtsform beeinflusst die Bilanzierung im Steuerberater-Modul:
                                   <ul className="mt-1 ml-4 list-disc">
                                       <li>Einzelunternehmen/GesbR: E/A-Rechnung oder Bilanzierung</li>
                                       <li>GmbH/AG: Doppelte Buchführung (Bilanzierungspflicht)</li>
                                       <li>OG/KG: Abhängig vom Umsatz</li>
                                   </ul>
                               </div>
                           </div>

                           {/* Fortlaufende Nummerierung */}
                           <div className="space-y-4">
                               <h3 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center"><ListChecks className="w-4 h-4 mr-2"/> Fortlaufende Nummerierung</h3>
                               
                               {/* Ausgangsrechnungen */}
                               <div className="bg-slate-50 p-4 rounded-lg">
                                   <h4 className="text-xs font-bold text-slate-700 mb-3 flex items-center"><Send className="w-3 h-3 mr-1"/> Ausgangsrechnungen</h4>
                                   <div className="grid grid-cols-3 gap-3">
                                       <div>
                                           <label className="block text-xs font-bold text-slate-500 mb-1">Präfix</label>
                                           <input 
                                             className="w-full border-slate-300 rounded-lg p-2 text-sm font-mono"
                                             placeholder="RE"
                                             value={settingsForm.invoiceNumberPrefix || ''}
                                             onChange={e => setSettingsForm({...settingsForm, invoiceNumberPrefix: e.target.value.toUpperCase()})}
                                           />
                                       </div>
                                       <div>
                                           <label className="block text-xs font-bold text-slate-500 mb-1">Stellen</label>
                                           <select 
                                             className="w-full border-slate-300 rounded-lg p-2 text-sm"
                                             value={settingsForm.invoiceNumberDigits || 4}
                                             onChange={e => setSettingsForm({...settingsForm, invoiceNumberDigits: parseInt(e.target.value)})}
                                           >
                                               <option value={3}>3 (001)</option>
                                               <option value={4}>4 (0001)</option>
                                               <option value={5}>5 (00001)</option>
                                               <option value={6}>6 (000001)</option>
                                           </select>
                                       </div>
                                       <div>
                                           <label className="block text-xs font-bold text-slate-500 mb-1">Nächste Nr.</label>
                                           <input 
                                             type="number"
                                             min="1"
                                             className="w-full border-slate-300 rounded-lg p-2 text-sm font-mono"
                                             placeholder="1"
                                             value={settingsForm.nextInvoiceNumber || ''}
                                             onChange={e => setSettingsForm({...settingsForm, nextInvoiceNumber: parseInt(e.target.value) || 1})}
                                           />
                                       </div>
                                   </div>
                                   <p className="text-xs text-slate-500 mt-2">
                                       Vorschau: <span className="font-mono font-bold text-brand-600">
                                           {settingsForm.invoiceNumberPrefix || 'RE'}-{new Date().getFullYear()}-{String(settingsForm.nextInvoiceNumber || 1).padStart(settingsForm.invoiceNumberDigits || 4, '0')}
                                       </span>
                                   </p>
                               </div>

                               {/* Angebote - Info */}
                               <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                                   <h4 className="text-xs font-bold text-blue-700 mb-2 flex items-center"><FileSignature className="w-3 h-3 mr-1"/> Angebote</h4>
                                   <p className="text-xs text-blue-600">
                                       Angebotsnummern werden <strong>automatisch</strong> generiert im Format:<br/>
                                       <span className="font-mono font-bold">{settingsForm.offerNumberPrefix || 'AN'}-{new Date().getFullYear()}{String(new Date().getMonth()+1).padStart(2,'0')}{String(new Date().getDate()).padStart(2,'0')}-XXX</span>
                                       <br/><span className="text-blue-500">(Präfix + Datum + Zufallszahl)</span>
                                   </p>
                                   <div className="mt-2">
                                       <label className="block text-xs font-bold text-blue-600 mb-1">Präfix anpassen:</label>
                                       <input 
                                         className="w-24 border-blue-300 rounded p-1.5 text-sm font-mono"
                                         placeholder="AN"
                                         value={settingsForm.offerNumberPrefix || ''}
                                         onChange={e => setSettingsForm({...settingsForm, offerNumberPrefix: e.target.value.toUpperCase()})}
                                       />
                                   </div>
                               </div>

                               {/* Aufträge */}
                               <div className="bg-slate-50 p-4 rounded-lg">
                                   <h4 className="text-xs font-bold text-slate-700 mb-3 flex items-center"><Package className="w-3 h-3 mr-1"/> Aufträge</h4>
                                   <div className="grid grid-cols-3 gap-3">
                                       <div>
                                           <label className="block text-xs font-bold text-slate-500 mb-1">Präfix</label>
                                           <input 
                                             className="w-full border-slate-300 rounded-lg p-2 text-sm font-mono"
                                             placeholder="AU"
                                             value={settingsForm.orderNumberPrefix || ''}
                                             onChange={e => setSettingsForm({...settingsForm, orderNumberPrefix: e.target.value.toUpperCase()})}
                                           />
                                       </div>
                                       <div>
                                           <label className="block text-xs font-bold text-slate-500 mb-1">Stellen</label>
                                           <select 
                                             className="w-full border-slate-300 rounded-lg p-2 text-sm"
                                             value={settingsForm.orderNumberDigits || 4}
                                             onChange={e => setSettingsForm({...settingsForm, orderNumberDigits: parseInt(e.target.value)})}
                                           >
                                               <option value={3}>3 (001)</option>
                                               <option value={4}>4 (0001)</option>
                                               <option value={5}>5 (00001)</option>
                                               <option value={6}>6 (000001)</option>
                                           </select>
                                       </div>
                                       <div>
                                           <label className="block text-xs font-bold text-slate-500 mb-1">Nächste Nr.</label>
                                           <input 
                                             type="number"
                                             min="1"
                                             className="w-full border-slate-300 rounded-lg p-2 text-sm font-mono"
                                             placeholder="1"
                                             value={settingsForm.nextOrderNumber || ''}
                                             onChange={e => setSettingsForm({...settingsForm, nextOrderNumber: parseInt(e.target.value) || 1})}
                                           />
                                       </div>
                                   </div>
                                   <p className="text-xs text-slate-500 mt-2">
                                       Vorschau: <span className="font-mono font-bold text-brand-600">
                                           {settingsForm.orderNumberPrefix || 'AU'}-{new Date().getFullYear()}-{String(settingsForm.nextOrderNumber || 1).padStart(settingsForm.orderNumberDigits || 4, '0')}
                                       </span>
                                   </p>
                               </div>

                               <div className="bg-amber-50 p-3 rounded-lg border border-amber-200 text-xs text-amber-700">
                                   <strong>💡 Tipp:</strong> Die Nummerierung wird automatisch hochgezählt wenn du eine neue Rechnung/Angebot/Auftrag erstellst. Das Jahr wird automatisch eingefügt.
                               </div>
                           </div>

                           {/* Rechnungsdesign Auswahl */}
                           <div className="space-y-4">
                               <h3 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center"><Palette className="w-4 h-4 mr-2"/> Rechnungsdesign</h3>
                               <p className="text-xs text-slate-500">Wähle ein Design für deine Ausgangsrechnungen.</p>
                               
                               <div className="grid grid-cols-2 gap-4">
                                   {/* Design 1: Modern */}
                                   <button
                                       onClick={() => setSettingsForm({...settingsForm, invoiceDesign: 'design_1'})}
                                       className={`relative p-4 rounded-xl border-2 transition-all text-left ${
                                           (!settingsForm.invoiceDesign || settingsForm.invoiceDesign === 'design_1')
                                               ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-200' 
                                               : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                                       }`}
                                   >
                                       <div className="flex gap-3">
                                           {/* Mini Preview Design 1 */}
                                           <div className="w-20 h-28 bg-white rounded border border-slate-200 shadow-sm overflow-hidden flex-shrink-0">
                                               <div className="w-full h-full p-1.5 text-[3px]">
                                                   <div className="flex justify-between mb-1">
                                                       <div className="font-bold text-[5px]">RECHNUNG</div>
                                                       <div className="w-3 h-1.5 bg-slate-200 rounded"></div>
                                                   </div>
                                                   <div className="h-1.5 bg-slate-100 rounded mb-1"></div>
                                                   <div className="h-1.5 bg-amber-100 rounded mb-1 border border-amber-200"></div>
                                                   <div className="h-5 bg-slate-50 border-t border-slate-200"></div>
                                                   <div className="flex justify-end mt-1">
                                                       <div className="w-6 h-2 bg-slate-200 rounded"></div>
                                                   </div>
                                               </div>
                                           </div>
                                           <div className="flex-1 min-w-0">
                                               <div className="font-bold text-slate-800 text-sm">Modern</div>
                                               <p className="text-[10px] text-slate-500 mt-1">Farbige Akzente, Fortschrittsbalken, QR-Code</p>
                                           </div>
                                       </div>
                                       {(!settingsForm.invoiceDesign || settingsForm.invoiceDesign === 'design_1') && (
                                           <div className="absolute top-2 right-2 w-5 h-5 bg-brand-500 rounded-full flex items-center justify-center">
                                               <CheckCircle className="w-3 h-3 text-white" />
                                           </div>
                                       )}
                                   </button>
                                   
                                   {/* Design 2: Klassisch */}
                                   <button
                                       onClick={() => setSettingsForm({...settingsForm, invoiceDesign: 'design_2'})}
                                       className={`relative p-4 rounded-xl border-2 transition-all text-left ${
                                           settingsForm.invoiceDesign === 'design_2'
                                               ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-200' 
                                               : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                                       }`}
                                   >
                                       <div className="flex gap-3">
                                           {/* Mini Preview Design 2 */}
                                           <div className="w-20 h-28 bg-white rounded border border-slate-200 shadow-sm overflow-hidden flex-shrink-0">
                                               <div className="w-full h-full p-1.5 text-[3px]">
                                                   <div className="flex justify-end mb-1">
                                                       <div className="w-4 h-2.5 bg-slate-300 rounded"></div>
                                                   </div>
                                                   <div className="text-[3px] border-b border-black mb-1 pb-0.5">Firma - Straße</div>
                                                   <div className="flex justify-between mb-1">
                                                       <div className="w-8 h-3 bg-slate-50"></div>
                                                       <div className="text-right text-[3px]">
                                                           <div>RE-Nr.</div>
                                                           <div>Datum</div>
                                                       </div>
                                                   </div>
                                                   <div className="font-bold italic text-[4px] mb-1">Rechnung Nr.</div>
                                                   <div className="h-4 border-t border-b border-black"></div>
                                                   <div className="text-right text-[3px] mt-1">Summe</div>
                                               </div>
                                           </div>
                                           <div className="flex-1 min-w-0">
                                               <div className="font-bold text-slate-800 text-sm">Klassisch</div>
                                               <p className="text-[10px] text-slate-500 mt-1">Traditionell, Arial-Schrift, 4-Spalten-Footer</p>
                                           </div>
                                       </div>
                                       {settingsForm.invoiceDesign === 'design_2' && (
                                           <div className="absolute top-2 right-2 w-5 h-5 bg-brand-500 rounded-full flex items-center justify-center">
                                               <CheckCircle className="w-3 h-3 text-white" />
                                           </div>
                                       )}
                                   </button>
                               </div>

                               {/* Live Vorschau Button */}
                               <button
                                   onClick={() => {
                                       const sampleInvoice = {
                                           id: 'preview',
                                           number: 'RE-2024-0001',
                                           date: new Date().toISOString(),
                                           dueDate: new Date(Date.now() + 14 * 86400000).toISOString(),
                                           customer: 'Musterfirma GmbH',
                                           customerAddress: 'Musterstraße 123\n1010 Wien\nÖsterreich',
                                           customerNumber: 'K-001',
                                           customerUID: 'ATU12345678',
                                           projectName: 'Beispielprojekt',
                                           locationAddress: 'Baustellenweg 45, 1020 Wien',
                                           introText: 'Sehr geehrte Damen und Herren,\nhiermit stellen wir Ihnen folgende Leistungen in Rechnung:',
                                           footerText: 'Bitte überweisen Sie den Betrag innerhalb von 14 Tagen auf das unten angegebene Konto.\nVielen Dank für Ihren Auftrag!',
                                           items: [
                                               { id: '1', description: 'Beratungsleistung Dezember 2024', quantity: 8, unitType: 'hours', unitPriceNet: 85, taxRate: 20, totalNet: 680, totalGross: 816 },
                                               { id: '2', description: 'Fahrtkosten pauschal', quantity: 1, unitType: 'flat', unitPriceNet: 45, taxRate: 20, totalNet: 45, totalGross: 54 },
                                               { id: '3', description: 'Materialkosten', quantity: 3, unitType: 'piece', unitPriceNet: 120, taxRate: 20, totalNet: 360, totalGross: 432 },
                                           ]
                                       };
                                       
                                       const html = generateInvoiceHTML(
                                           sampleInvoice as any, 
                                           settingsForm as any, 
                                           (settingsForm.invoiceDesign || 'design_1') as any
                                       );
                                       
                                       const previewWindow = window.open('', '_blank', 'width=800,height=1000');
                                       if (previewWindow) {
                                           previewWindow.document.write(html);
                                           previewWindow.document.close();
                                       }
                                   }}
                                   className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2.5 rounded-lg font-medium flex items-center justify-center gap-2 transition-colors"
                               >
                                   <Eye className="w-4 h-4" />
                                   Vorschau mit Beispieldaten öffnen
                               </button>
                           </div>

                           <div className="space-y-4">
                               <h3 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center"><Landmark className="w-4 h-4 mr-2"/> Bankverbindung</h3>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Bankname</label>
                                   <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm" value={settingsForm.bankName} onChange={e => setSettingsForm({...settingsForm, bankName: e.target.value})} />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">IBAN</label>
                                   <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm font-mono" value={settingsForm.iban} onChange={e => setSettingsForm({...settingsForm, iban: e.target.value})} placeholder="AT..." />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">BIC / SWIFT</label>
                                   <input className="w-full border-slate-300 rounded-lg p-2.5 text-sm font-mono" value={settingsForm.bic} onChange={e => setSettingsForm({...settingsForm, bic: e.target.value})} />
                               </div>
                           </div>
                       </div>
                   </div>
               </div>
               <div className="flex justify-end p-6 border-t border-slate-200 bg-slate-50">
                   <button onClick={handleSaveSettings} className="bg-brand-600 text-white px-8 py-3 rounded-lg font-bold shadow-lg hover:bg-brand-700 flex items-center transition-all transform hover:-translate-y-0.5"><Save className="w-5 h-5 mr-2" /> Änderungen speichern</button>
               </div>
           </div>
       )}

       {activeTab === 'reset' && (
           <div className="p-6 bg-white rounded-xl border border-slate-200">
               <h2 className="font-bold mb-4 text-red-600 flex items-center"><AlertTriangle className="w-5 h-5 mr-2"/> Datenbank Reset</h2>
               <p className="text-sm text-slate-600 mb-6">Achtung: Dies setzt die gesamte Anwendung auf den Auslieferungszustand zurück. Alle Daten gehen verloren.</p>
               <button onClick={onFactoryReset} className="bg-red-50 text-red-600 px-4 py-2 rounded border border-red-200 hover:bg-red-100 font-bold">Alles zurücksetzen</button>
           </div>
       )}

       {/* LANGUAGE TAB */}
       {activeTab === 'language' && (
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
               <div className="p-6 border-b border-slate-100 bg-slate-50">
                   <h2 className="text-lg font-bold text-slate-800 flex items-center">
                       <Languages className="w-5 h-5 mr-2 text-brand-600"/> 
                       Sprache / Language
                   </h2>
                   <p className="text-sm text-slate-500 mt-1">
                       Wähle die Sprache für die Benutzeroberfläche / Select your preferred language
                   </p>
               </div>
               
               <div className="p-8">
                   {/* Aktuelle Sprache */}
                   <div className="mb-8 p-4 bg-brand-50 border border-brand-200 rounded-lg">
                       <div className="flex items-center">
                           <span className="text-3xl mr-3">{languages.find(l => l.code === language)?.flag}</span>
                           <div>
                               <h3 className="font-bold text-brand-800">
                                   {languages.find(l => l.code === language)?.nativeName}
                               </h3>
                               <p className="text-sm text-brand-600">{t('settings.languageChanged')}</p>
                           </div>
                       </div>
                   </div>

                   {/* Sprachen Grid */}
                   <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                       {languages.map((lang) => (
                           <button
                               key={lang.code}
                               onClick={() => {
                                   setLanguage(lang.code);
                                   setSuccessMsg(`${lang.flag} ${lang.nativeName} - ${t('settings.languageChanged')}`);
                                   setTimeout(() => setSuccessMsg(null), 3000);
                               }}
                               className={`p-4 rounded-xl border-2 transition-all transform hover:scale-105 ${
                                   language === lang.code 
                                       ? 'border-brand-500 bg-brand-50 shadow-lg' 
                                       : 'border-slate-200 hover:border-brand-300 bg-white hover:bg-slate-50'
                               }`}
                           >
                               <div className="text-4xl mb-2">{lang.flag}</div>
                               <div className="font-bold text-slate-800">{lang.nativeName}</div>
                               <div className="text-sm text-slate-500">{lang.name}</div>
                               {language === lang.code && (
                                   <div className="mt-2">
                                       <CheckCircle className="w-5 h-5 text-brand-600 mx-auto" />
                                   </div>
                               )}
                           </button>
                       ))}
                   </div>

                   {/* Info */}
                   <div className="mt-8 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                       <h4 className="font-medium text-slate-700 mb-2 flex items-center">
                           <Globe className="w-4 h-4 mr-2" /> Hinweis
                       </h4>
                       <p className="text-sm text-slate-600">
                           Die Spracheinstellung wird lokal in deinem Browser gespeichert und gilt nur für dich.
                           Chibi, der KI-Assistent, wird ebenfalls in der gewählten Sprache antworten.
                       </p>
                   </div>
               </div>
           </div>
       )}

       {/* MAIL TAB */}
       {activeTab === 'mail' && (
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
               <div className="p-6 border-b border-slate-100 bg-slate-50">
                   <div className="flex items-center justify-between">
                       <div>
                           <h2 className="text-lg font-bold text-slate-800 flex items-center"><Mail className="w-5 h-5 mr-2 text-brand-600"/> E-Mail-Konten</h2>
                           <p className="text-sm text-slate-500 mt-1">Verwalte mehrere E-Mail-Konten für den KI-Posteingang.</p>
                       </div>
                       <button
                           onClick={() => {
                               setEditingEmailAccount(null);
                               setEmailAccountForm({
                                   name: '',
                                   email: '',
                                   incomingHost: '',
                                   incomingPort: '993',
                                   incomingUser: '',
                                   incomingPass: '',
                                   incomingSecure: true,
                                   outgoingHost: '',
                                   outgoingPort: '587',
                                   outgoingUser: '',
                                   outgoingPass: '',
                                   outgoingSecure: true,
                                   senderName: '',
                                   isDefault: (settingsForm.emailAccounts?.length || 0) === 0
                               });
                               setIsEmailAccountModalOpen(true);
                           }}
                           className="bg-brand-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-700 flex items-center"
                       >
                           <Plus className="w-4 h-4 mr-2" /> Konto hinzufügen
                       </button>
                   </div>
               </div>
               
               <div className="p-6 space-y-4">
                   {/* Migration-Hinweis wenn altes emailConfig existiert */}
                   {settingsForm.emailConfig?.incomingHost && (!settingsForm.emailAccounts || settingsForm.emailAccounts.length === 0) && (
                       <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                           <div className="flex items-start justify-between">
                               <div className="flex items-start">
                                   <Info className="w-5 h-5 text-blue-600 mr-2 mt-0.5 flex-shrink-0" />
                                   <div>
                                       <p className="text-sm font-medium text-blue-800">Bisheriges E-Mail-Konto gefunden</p>
                                       <p className="text-xs text-blue-600 mt-1">{settingsForm.emailConfig.incomingUser} kann zum neuen System migriert werden.</p>
                                   </div>
                               </div>
                               <button
                                   onClick={() => {
                                       const oldConfig = settingsForm.emailConfig!;
                                       const newAccount: EmailAccount = {
                                           id: `email-${Date.now()}`,
                                           name: 'Hauptkonto',
                                           email: oldConfig.incomingUser,
                                           incomingHost: oldConfig.incomingHost,
                                           incomingPort: oldConfig.incomingPort,
                                           incomingUser: oldConfig.incomingUser,
                                           incomingPass: oldConfig.incomingPass,
                                           incomingSecure: oldConfig.incomingSecure,
                                           outgoingHost: oldConfig.outgoingHost,
                                           outgoingPort: oldConfig.outgoingPort,
                                           outgoingUser: oldConfig.outgoingUser,
                                           outgoingPass: oldConfig.outgoingPass,
                                           outgoingSecure: oldConfig.outgoingSecure,
                                           senderName: oldConfig.senderName,
                                           signatures: oldConfig.signatures,
                                           defaultSignatureId: oldConfig.defaultSignatureId,
                                           isDefault: true,
                                           isActive: true
                                       };
                                       const updatedSettings = {
                                           ...settingsForm,
                                           emailAccounts: [newAccount],
                                           activeEmailAccountId: newAccount.id
                                       };
                                       setSettingsForm(updatedSettings);
                                       // Auto-Save
                                       if (onUpdateCompanySettings) {
                                           onUpdateCompanySettings(updatedSettings);
                                       }
                                       setSuccessMsg('E-Mail-Konto erfolgreich migriert!');
                                       setTimeout(() => setSuccessMsg(null), 3000);
                                   }}
                                   className="px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700"
                               >
                                   Jetzt migrieren
                               </button>
                           </div>
                       </div>
                   )}

                   {/* Liste der E-Mail-Konten */}
                   {(!settingsForm.emailAccounts || settingsForm.emailAccounts.length === 0) && !settingsForm.emailConfig?.incomingHost ? (
                       <div className="text-center py-12 text-slate-400">
                           <Mail className="w-16 h-16 mx-auto mb-4 opacity-30" />
                           <p className="font-medium">Noch keine E-Mail-Konten</p>
                           <p className="text-sm mt-1">Füge dein erstes E-Mail-Konto hinzu, um den KI-Posteingang zu nutzen.</p>
                       </div>
                   ) : (
                       <div className="space-y-3">
                           {settingsForm.emailAccounts?.map(account => (
                               <div 
                                   key={account.id}
                                   className={`p-4 border rounded-lg ${account.isDefault ? 'border-brand-300 bg-brand-50' : 'border-slate-200 bg-white'}`}
                               >
                                   <div className="flex items-start justify-between">
                                       <div className="flex items-start">
                                           <div className={`w-10 h-10 rounded-lg flex items-center justify-center mr-3 ${account.isDefault ? 'bg-brand-100' : 'bg-slate-100'}`}>
                                               <Mail className={`w-5 h-5 ${account.isDefault ? 'text-brand-600' : 'text-slate-500'}`} />
                                           </div>
                                           <div>
                                               <div className="flex items-center gap-2">
                                                   <span className="font-medium text-slate-800">{account.name}</span>
                                                   {account.isDefault && (
                                                       <span className="text-xs bg-brand-100 text-brand-700 px-2 py-0.5 rounded-full">Standard</span>
                                                   )}
                                               </div>
                                               <p className="text-sm text-slate-500">{account.email}</p>
                                               <div className="flex items-center gap-4 mt-2 text-xs text-slate-400">
                                                   <span className="flex items-center">
                                                       <Download className="w-3 h-3 mr-1" />
                                                       {account.incomingHost}:{account.incomingPort}
                                                   </span>
                                                   <span className="flex items-center">
                                                       <Send className="w-3 h-3 mr-1" />
                                                       {account.outgoingHost}:{account.outgoingPort}
                                                   </span>
                                               </div>
                                           </div>
                                       </div>
                                       <div className="flex items-center gap-1">
                                           {!account.isDefault && (
                                               <button
                                                   onClick={() => {
                                                       const updated = settingsForm.emailAccounts?.map(a => ({
                                                           ...a,
                                                           isDefault: a.id === account.id
                                                       }));
                                                       const updatedSettings = {
                                                           ...settingsForm,
                                                           emailAccounts: updated,
                                                           activeEmailAccountId: account.id
                                                       };
                                                       setSettingsForm(updatedSettings);
                                                       if (onUpdateCompanySettings) onUpdateCompanySettings(updatedSettings);
                                                   }}
                                                   className="p-2 text-slate-400 hover:text-yellow-600 hover:bg-yellow-50 rounded-lg"
                                                   title="Als Standard setzen"
                                               >
                                                   <Star className="w-4 h-4" />
                                               </button>
                                           )}
                                           <button
                                               onClick={() => {
                                                   setEditingEmailAccount(account);
                                                   setEmailAccountForm(account);
                                                   setIsEmailAccountModalOpen(true);
                                               }}
                                               className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                                               title="Bearbeiten"
                                           >
                                               <Edit2 className="w-4 h-4" />
                                           </button>
                                           <button
                                               onClick={() => {
                                                   if (!confirm(`E-Mail-Konto "${account.name}" wirklich löschen?`)) return;
                                                   const updated = settingsForm.emailAccounts?.filter(a => a.id !== account.id);
                                                   // Wenn gelöschtes Konto Standard war, erstes Konto zum Standard machen
                                                   if (account.isDefault && updated && updated.length > 0) {
                                                       updated[0].isDefault = true;
                                                   }
                                                   const updatedSettings = {
                                                       ...settingsForm,
                                                       emailAccounts: updated,
                                                       activeEmailAccountId: updated && updated.length > 0 ? updated[0].id : undefined
                                                   };
                                                   setSettingsForm(updatedSettings);
                                                   if (onUpdateCompanySettings) onUpdateCompanySettings(updatedSettings);
                                               }}
                                               className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                                               title="Löschen"
                                           >
                                               <Trash2 className="w-4 h-4" />
                                           </button>
                                       </div>
                                   </div>
                               </div>
                           ))}
                       </div>
                   )}

                   {/* Hilfe-Box */}
                   <div className="bg-blue-50 p-4 rounded-lg border border-blue-200 mt-6">
                       <h4 className="font-bold text-blue-800 text-sm mb-2">💡 Häufige Einstellungen</h4>
                       <div className="text-xs text-blue-700 space-y-1">
                           <p><strong>Gmail:</strong> IMAP: imap.gmail.com:993 | SMTP: smtp.gmail.com:587 (App-Passwort erforderlich)</p>
                           <p><strong>Outlook:</strong> IMAP: outlook.office365.com:993 | SMTP: smtp.office365.com:587</p>
                           <p><strong>GMX:</strong> IMAP: imap.gmx.net:993 | SMTP: mail.gmx.net:587</p>
                       </div>
                   </div>
               </div>

               <div className="flex justify-end p-6 border-t border-slate-200 bg-slate-50">
                   <button onClick={handleSaveSettings} className="bg-brand-600 text-white px-6 py-2 rounded-lg font-bold shadow hover:bg-brand-700 flex items-center">
                       <Save className="w-4 h-4 mr-2" /> Speichern
                   </button>
               </div>
           </div>
       )}

       {/* E-MAIL-KONTO MODAL */}
       {isEmailAccountModalOpen && (
           <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
               <div className="bg-white rounded-xl w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
                   <div className="flex items-center justify-between p-4 border-b bg-slate-50">
                       <h3 className="font-bold text-lg text-slate-800 flex items-center">
                           <Mail className="w-5 h-5 mr-2 text-brand-600" />
                           {editingEmailAccount ? 'E-Mail-Konto bearbeiten' : 'Neues E-Mail-Konto'}
                       </h3>
                       <button onClick={() => setIsEmailAccountModalOpen(false)} className="p-2 hover:bg-slate-200 rounded-lg">
                           <X className="w-5 h-5 text-slate-500" />
                       </button>
                   </div>
                   
                   <div className="flex-1 overflow-y-auto p-6 space-y-6">
                       {/* Konto-Infos */}
                       <div className="grid grid-cols-2 gap-4">
                           <div>
                               <label className="block text-xs font-bold text-slate-500 mb-1">Konto-Name</label>
                               <input
                                   className="w-full border border-slate-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                                   placeholder="z.B. Geschäftlich, Info, Privat"
                                   value={emailAccountForm.name || ''}
                                   onChange={e => setEmailAccountForm({...emailAccountForm, name: e.target.value})}
                               />
                           </div>
                           <div>
                               <label className="block text-xs font-bold text-slate-500 mb-1">E-Mail-Adresse</label>
                               <input
                                   className="w-full border border-slate-300 rounded-lg p-2.5 text-sm focus:ring-2 focus:ring-brand-500 outline-none"
                                   placeholder="deine@email.com"
                                   value={emailAccountForm.email || ''}
                                   onChange={e => setEmailAccountForm({...emailAccountForm, email: e.target.value})}
                               />
                           </div>
                       </div>

                       {/* IMAP */}
                       <div className="space-y-4">
                           <h4 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center">
                               <Download className="w-4 h-4 mr-2"/> Posteingang (IMAP)
                           </h4>
                           <div className="grid grid-cols-2 gap-4">
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">IMAP Server</label>
                                   <input
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="imap.gmail.com"
                                       value={emailAccountForm.incomingHost || ''}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, incomingHost: e.target.value})}
                                   />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Port</label>
                                   <input
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="993"
                                       value={emailAccountForm.incomingPort || '993'}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, incomingPort: e.target.value})}
                                   />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Benutzername</label>
                                   <input
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="deine@email.com"
                                       value={emailAccountForm.incomingUser || ''}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, incomingUser: e.target.value})}
                                   />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Passwort</label>
                                   <input
                                       type="password"
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="••••••••"
                                       value={emailAccountForm.incomingPass || ''}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, incomingPass: e.target.value})}
                                   />
                               </div>
                           </div>
                           <label className="flex items-center text-sm text-slate-600">
                               <input
                                   type="checkbox"
                                   className="w-4 h-4 text-brand-600 rounded mr-2"
                                   checked={emailAccountForm.incomingSecure ?? true}
                                   onChange={e => setEmailAccountForm({...emailAccountForm, incomingSecure: e.target.checked})}
                               />
                               SSL/TLS verwenden
                           </label>
                       </div>

                       {/* SMTP */}
                       <div className="space-y-4">
                           <h4 className="text-sm font-bold text-slate-900 border-b pb-2 uppercase tracking-wider flex items-center">
                               <Send className="w-4 h-4 mr-2"/> Postausgang (SMTP)
                           </h4>
                           <div className="grid grid-cols-2 gap-4">
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">SMTP Server</label>
                                   <input
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="smtp.gmail.com"
                                       value={emailAccountForm.outgoingHost || ''}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, outgoingHost: e.target.value})}
                                   />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Port</label>
                                   <input
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="587"
                                       value={emailAccountForm.outgoingPort || '587'}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, outgoingPort: e.target.value})}
                                   />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Benutzername</label>
                                   <input
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="deine@email.com"
                                       value={emailAccountForm.outgoingUser || ''}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, outgoingUser: e.target.value})}
                                   />
                               </div>
                               <div>
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Passwort</label>
                                   <input
                                       type="password"
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="••••••••"
                                       value={emailAccountForm.outgoingPass || ''}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, outgoingPass: e.target.value})}
                                   />
                               </div>
                               <div className="col-span-2">
                                   <label className="block text-xs font-bold text-slate-500 mb-1">Absendername</label>
                                   <input
                                       className="w-full border border-slate-300 rounded-lg p-2.5 text-sm"
                                       placeholder="Meine Firma GmbH"
                                       value={emailAccountForm.senderName || ''}
                                       onChange={e => setEmailAccountForm({...emailAccountForm, senderName: e.target.value})}
                                   />
                               </div>
                           </div>
                           <label className="flex items-center text-sm text-slate-600">
                               <input
                                   type="checkbox"
                                   className="w-4 h-4 text-brand-600 rounded mr-2"
                                   checked={emailAccountForm.outgoingSecure ?? true}
                                   onChange={e => setEmailAccountForm({...emailAccountForm, outgoingSecure: e.target.checked})}
                               />
                               STARTTLS verwenden
                           </label>
                       </div>

                       {/* Standard-Konto */}
                       <label className="flex items-center text-sm text-slate-700 bg-slate-50 p-3 rounded-lg">
                           <input
                               type="checkbox"
                               className="w-4 h-4 text-brand-600 rounded mr-2"
                               checked={emailAccountForm.isDefault ?? false}
                               onChange={e => setEmailAccountForm({...emailAccountForm, isDefault: e.target.checked})}
                           />
                           <span className="font-medium">Als Standard-Konto setzen</span>
                       </label>

                       {/* Test Result */}
                       {emailTestStatus !== 'idle' && (
                           <div className={`p-4 rounded-lg ${emailTestStatus === 'success' ? 'bg-green-50 border border-green-200' : emailTestStatus === 'error' ? 'bg-red-50 border border-red-200' : 'bg-blue-50 border border-blue-200'}`}>
                               <p className={`text-sm flex items-center ${emailTestStatus === 'success' ? 'text-green-700' : emailTestStatus === 'error' ? 'text-red-700' : 'text-blue-700'}`}>
                                   {emailTestStatus === 'loading' && <RefreshCw className="w-4 h-4 mr-2 animate-spin"/>}
                                   {emailTestStatus === 'success' && <CheckCircle className="w-4 h-4 mr-2"/>}
                                   {emailTestStatus === 'error' && <AlertTriangle className="w-4 h-4 mr-2"/>}
                                   {emailTestMessage}
                               </p>
                           </div>
                       )}
                   </div>

                   <div className="flex justify-between p-4 border-t bg-slate-50">
                       <button
                           onClick={async () => {
                               if (!emailAccountForm.incomingHost || !emailAccountForm.incomingUser) {
                                   return alert('Bitte IMAP-Server und E-Mail ausfüllen');
                               }
                               setEmailTestStatus('loading');
                               setEmailTestMessage('Teste Verbindung...');
                               try {
                                   const res = await authFetch(`/api/email/test`, {
                                       method: 'POST',
                                       headers: { 'Content-Type': 'application/json' },
                                       body: JSON.stringify({
                                           incomingHost: emailAccountForm.incomingHost,
                                           incomingPort: emailAccountForm.incomingPort,
                                           incomingUser: emailAccountForm.incomingUser,
                                           incomingPass: emailAccountForm.incomingPass,
                                           incomingSecure: emailAccountForm.incomingSecure
                                       })
                                   });
                                   const data = await res.json();
                                   if (data.success) {
                                       setEmailTestStatus('success');
                                       setEmailTestMessage(`Verbindung erfolgreich! ${data.messageCount || 0} E-Mails gefunden.`);
                                   } else {
                                       setEmailTestStatus('error');
                                       setEmailTestMessage(data.error || 'Verbindung fehlgeschlagen');
                                   }
                               } catch (e: any) {
                                   setEmailTestStatus('error');
                                   setEmailTestMessage(e.message || 'Verbindungsfehler');
                               }
                           }}
                           disabled={emailTestStatus === 'loading'}
                           className="bg-blue-100 text-blue-700 px-4 py-2 rounded-lg text-sm font-bold hover:bg-blue-200 flex items-center"
                       >
                           {emailTestStatus === 'loading' ? <RefreshCw className="w-4 h-4 mr-2 animate-spin"/> : <Activity className="w-4 h-4 mr-2"/>}
                           Verbindung testen
                       </button>
                       <div className="flex gap-2">
                           <button
                               onClick={() => {
                                   setIsEmailAccountModalOpen(false);
                                   setEmailTestStatus('idle');
                               }}
                               className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm"
                           >
                               Abbrechen
                           </button>
                           <button
                               onClick={() => {
                                   if (!emailAccountForm.name || !emailAccountForm.email || !emailAccountForm.incomingHost) {
                                       return alert('Bitte Name, E-Mail und IMAP-Server ausfüllen');
                                   }
                                   
                                   let updatedAccounts: EmailAccount[];
                                   const newAccount: EmailAccount = {
                                       id: editingEmailAccount?.id || `email-${Date.now()}`,
                                       name: emailAccountForm.name!,
                                       email: emailAccountForm.email!,
                                       incomingHost: emailAccountForm.incomingHost!,
                                       incomingPort: emailAccountForm.incomingPort || '993',
                                       incomingUser: emailAccountForm.incomingUser || emailAccountForm.email!,
                                       incomingPass: emailAccountForm.incomingPass || '',
                                       incomingSecure: emailAccountForm.incomingSecure ?? true,
                                       outgoingHost: emailAccountForm.outgoingHost || '',
                                       outgoingPort: emailAccountForm.outgoingPort || '587',
                                       outgoingUser: emailAccountForm.outgoingUser || emailAccountForm.email!,
                                       outgoingPass: emailAccountForm.outgoingPass || '',
                                       outgoingSecure: emailAccountForm.outgoingSecure ?? true,
                                       senderName: emailAccountForm.senderName || '',
                                       isDefault: emailAccountForm.isDefault ?? false,
                                       isActive: true
                                   };
                                   
                                   if (editingEmailAccount) {
                                       updatedAccounts = settingsForm.emailAccounts?.map(a => 
                                           a.id === editingEmailAccount.id ? newAccount : a
                                       ) || [newAccount];
                                   } else {
                                       updatedAccounts = [...(settingsForm.emailAccounts || []), newAccount];
                                   }
                                   
                                   // Wenn neues Konto Standard ist, andere auf nicht-Standard setzen
                                   if (newAccount.isDefault) {
                                       updatedAccounts = updatedAccounts.map(a => ({
                                           ...a,
                                           isDefault: a.id === newAccount.id
                                       }));
                                   }
                                   
                                   const updatedSettings = {
                                       ...settingsForm,
                                       emailAccounts: updatedAccounts,
                                       activeEmailAccountId: newAccount.isDefault ? newAccount.id : settingsForm.activeEmailAccountId
                                   };
                                   
                                   setSettingsForm(updatedSettings);
                                   
                                   // WICHTIG: Automatisch speichern!
                                   if (onUpdateCompanySettings) {
                                       onUpdateCompanySettings(updatedSettings);
                                   }
                                   
                                   setIsEmailAccountModalOpen(false);
                                   setEmailTestStatus('idle');
                                   setSuccessMsg('E-Mail-Konto erfolgreich gespeichert!');
                                   setTimeout(() => setSuccessMsg(null), 3000);
                               }}
                               className="px-6 py-2 bg-brand-600 text-white rounded-lg text-sm font-bold hover:bg-brand-700"
                           >
                               {editingEmailAccount ? 'Speichern' : 'Konto hinzufügen'}
                           </button>
                       </div>
                   </div>
               </div>
           </div>
       )}

       {/* FINAPI TAB */}
       {activeTab === 'dunning' && (
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
               <div className="p-6 border-b border-slate-100 bg-slate-50">
                   <h2 className="text-lg font-bold text-slate-800 flex items-center"><AlertTriangle className="w-5 h-5 mr-2 text-amber-600"/> Mahnwesen</h2>
                   <p className="text-sm text-slate-500 mt-1">Automatische Mahnungen und Anwaltsvorlagen konfigurieren</p>
               </div>
               <div className="p-6 space-y-6">
                   {/* Aktivierung */}
                   <div className="flex items-center justify-between p-4 bg-amber-50 rounded-lg border border-amber-200">
                       <div>
                           <h3 className="font-semibold text-slate-800">Automatisches Mahnwesen</h3>
                           <p className="text-sm text-slate-500">Zahlungserinnerungen und Mahnungen automatisch senden</p>
                       </div>
                       <label className="relative inline-flex items-center cursor-pointer">
                           <input type="checkbox" className="sr-only peer" checked={settingsForm.dunningSettings?.enabled || false}
                               onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings || {enabled:false,reminderDaysAfterDue:3,dunning1DaysAfterReminder:7,dunning2DaysAfterDunning1:14,legalDaysAfterDunning2:14,reminderFee:0,dunning1Fee:5,dunning2Fee:10,autoSendEmails:true}, enabled: e.target.checked } as any }))} />
                           <div className="w-11 h-6 bg-gray-200 peer-focus:ring-2 peer-focus:ring-amber-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                       </label>
                   </div>

                   {/* Zeiträume */}
                   <div>
                       <h3 className="font-semibold text-slate-800 mb-3">Eskalationszeiträume</h3>
                       <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">Erinnerung nach</label>
                               <div className="flex items-center gap-1">
                                   <input type="number" min="0" className="w-16 rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.reminderDaysAfterDue ?? 3}
                                       onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, reminderDaysAfterDue: parseInt(e.target.value) || 0 } }))} />
                                   <span className="text-sm text-slate-500">Tagen</span>
                               </div>
                           </div>
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">1. Mahnung nach</label>
                               <div className="flex items-center gap-1">
                                   <input type="number" min="1" className="w-16 rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.dunning1DaysAfterReminder ?? 7}
                                       onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, dunning1DaysAfterReminder: parseInt(e.target.value) || 7 } }))} />
                                   <span className="text-sm text-slate-500">Tagen</span>
                               </div>
                           </div>
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">2. Mahnung nach</label>
                               <div className="flex items-center gap-1">
                                   <input type="number" min="1" className="w-16 rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.dunning2DaysAfterDunning1 ?? 14}
                                       onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, dunning2DaysAfterDunning1: parseInt(e.target.value) || 14 } }))} />
                                   <span className="text-sm text-slate-500">Tagen</span>
                               </div>
                           </div>
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">Anwalt nach</label>
                               <div className="flex items-center gap-1">
                                   <input type="number" min="1" className="w-16 rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.legalDaysAfterDunning2 ?? 14}
                                       onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, legalDaysAfterDunning2: parseInt(e.target.value) || 14 } }))} />
                                   <span className="text-sm text-slate-500">Tagen</span>
                               </div>
                           </div>
                       </div>
                   </div>

                   {/* Mahngebühren */}
                   <div>
                       <h3 className="font-semibold text-slate-800 mb-3">Mahngebühren</h3>
                       <div className="grid grid-cols-3 gap-4">
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">Erinnerung</label>
                               <div className="flex items-center gap-1">
                                   <span className="text-sm text-slate-500">€</span>
                                   <input type="number" min="0" step="0.01" className="w-20 rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.reminderFee ?? 0}
                                       onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, reminderFee: parseFloat(e.target.value) || 0 } }))} />
                               </div>
                           </div>
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">1. Mahnung</label>
                               <div className="flex items-center gap-1">
                                   <span className="text-sm text-slate-500">€</span>
                                   <input type="number" min="0" step="0.01" className="w-20 rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.dunning1Fee ?? 5}
                                       onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, dunning1Fee: parseFloat(e.target.value) || 0 } }))} />
                               </div>
                           </div>
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">2. Mahnung</label>
                               <div className="flex items-center gap-1">
                                   <span className="text-sm text-slate-500">€</span>
                                   <input type="number" min="0" step="0.01" className="w-20 rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.dunning2Fee ?? 10}
                                       onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, dunning2Fee: parseFloat(e.target.value) || 0 } }))} />
                               </div>
                           </div>
                       </div>
                   </div>

                   {/* E-Mail Vorlagen */}
                   <div>
                       <h3 className="font-semibold text-slate-800 mb-1">E-Mail Vorlagen</h3>
                       <p className="text-xs text-slate-400 mb-3">Platzhalter: {'{kunde}'}, {'{rechnungsnummer}'}, {'{betrag}'}, {'{fälligkeitsdatum}'}, {'{firma}'}, {'{mahngebühr}'}</p>
                       
                       <div className="space-y-4">
                           <div className="border border-yellow-200 rounded-lg p-4 bg-yellow-50/50">
                               <h4 className="text-sm font-semibold text-yellow-800 mb-2">Zahlungserinnerung</h4>
                               <input type="text" placeholder="Betreff" className="w-full rounded-lg border-slate-300 text-sm mb-2" value={settingsForm.dunningSettings?.reminderSubject ?? 'Zahlungserinnerung - Rechnung {rechnungsnummer}'}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, reminderSubject: e.target.value } }))} />
                               <textarea rows={4} className="w-full rounded-lg border-slate-300 text-sm" placeholder="E-Mail Text..." value={settingsForm.dunningSettings?.reminderText ?? 'Sehr geehrte Damen und Herren,\n\nwir möchten Sie freundlich daran erinnern, dass die Rechnung {rechnungsnummer} über €{betrag} am {fälligkeitsdatum} fällig war.\n\nSollte sich Ihre Zahlung mit dieser Erinnerung überschneiden, betrachten Sie dieses Schreiben bitte als gegenstandslos.\n\nMit freundlichen Grüßen\n{firma}'}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, reminderText: e.target.value } }))} />
                           </div>

                           <div className="border border-orange-200 rounded-lg p-4 bg-orange-50/50">
                               <h4 className="text-sm font-semibold text-orange-800 mb-2">1. Mahnung</h4>
                               <input type="text" placeholder="Betreff" className="w-full rounded-lg border-slate-300 text-sm mb-2" value={settingsForm.dunningSettings?.dunning1Subject ?? '1. Mahnung - Rechnung {rechnungsnummer}'}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, dunning1Subject: e.target.value } }))} />
                               <textarea rows={4} className="w-full rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.dunning1Text ?? 'Sehr geehrte Damen und Herren,\n\ntrotz unserer Zahlungserinnerung konnten wir für die Rechnung {rechnungsnummer} über €{betrag} (fällig am {fälligkeitsdatum}) noch keinen Zahlungseingang feststellen.\n\nWir bitten Sie, den offenen Betrag zuzüglich €{mahngebühr} Mahngebühr innerhalb von 7 Tagen zu begleichen.\n\nMit freundlichen Grüßen\n{firma}'}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, dunning1Text: e.target.value } }))} />
                           </div>

                           <div className="border border-red-200 rounded-lg p-4 bg-red-50/50">
                               <h4 className="text-sm font-semibold text-red-800 mb-2">2. Mahnung</h4>
                               <input type="text" placeholder="Betreff" className="w-full rounded-lg border-slate-300 text-sm mb-2" value={settingsForm.dunningSettings?.dunning2Subject ?? '2. Mahnung - LETZTE ZAHLUNGSAUFFORDERUNG - Rechnung {rechnungsnummer}'}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, dunning2Subject: e.target.value } }))} />
                               <textarea rows={5} className="w-full rounded-lg border-slate-300 text-sm" value={settingsForm.dunningSettings?.dunning2Text ?? 'Sehr geehrte Damen und Herren,\n\nwir mussten leider feststellen, dass unsere bisherigen Zahlungsaufforderungen bezüglich Rechnung {rechnungsnummer} über €{betrag} erfolglos geblieben sind.\n\nWir fordern Sie hiermit letztmalig auf, den offenen Betrag zuzüglich €{mahngebühr} Mahngebühren innerhalb von 7 Tagen zu begleichen.\n\nSollte der Betrag nicht fristgerecht eingehen, sehen wir uns gezwungen, die Angelegenheit an unseren Rechtsanwalt zu übergeben. Die daraus entstehenden Kosten werden Ihnen in Rechnung gestellt.\n\nMit freundlichen Grüßen\n{firma}'}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, dunning2Text: e.target.value } }))} />
                           </div>
                       </div>
                   </div>

                   {/* Anwalts-Vorlage */}
                   <div>
                       <h3 className="font-semibold text-slate-800 mb-1">Anwalts-Vorlage</h3>
                       <p className="text-xs text-slate-400 mb-3">Zusätzliche Platzhalter: {'{kundenadresse}'}, {'{kundenuid}'}, {'{rechnungsdatum}'}, {'{firmenadresse}'}, {'{mahngebühren}'}, {'{gesamtforderung}'}, {'{mahnverlauf}'}</p>
                       
                       <div className="grid grid-cols-2 gap-4 mb-3">
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">Name des Anwalts</label>
                               <input type="text" className="w-full rounded-lg border-slate-300 text-sm" placeholder="RA Dr. Muster" value={settingsForm.dunningSettings?.lawyerName ?? ''}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, lawyerName: e.target.value } }))} />
                           </div>
                           <div>
                               <label className="block text-xs text-slate-500 mb-1">E-Mail des Anwalts</label>
                               <input type="email" className="w-full rounded-lg border-slate-300 text-sm" placeholder="anwalt@kanzlei.at" value={settingsForm.dunningSettings?.lawyerEmail ?? ''}
                                   onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, lawyerEmail: e.target.value } }))} />
                           </div>
                       </div>

                       <div className="border border-purple-200 rounded-lg p-4 bg-purple-50/50">
                           <h4 className="text-sm font-semibold text-purple-800 mb-2">Vorlage für Anwaltsschreiben</h4>
                           <input type="text" placeholder="Betreff" className="w-full rounded-lg border-slate-300 text-sm mb-2" value={settingsForm.dunningSettings?.lawyerSubject ?? 'Inkasso-Auftrag: {kunde} - Rechnung {rechnungsnummer}'}
                               onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, lawyerSubject: e.target.value } }))} />
                           <textarea rows={12} className="w-full rounded-lg border-slate-300 text-sm font-mono" value={settingsForm.dunningSettings?.lawyerText ?? `Sehr geehrte Damen und Herren,

hiermit beauftragen wir Sie mit der Geltendmachung unserer Forderung gegenüber folgendem Schuldner:

SCHULDNER:
{kunde}
{kundenadresse}
UID: {kundenuid}

GLÄUBIGER:
{firma}
{firmenadresse}

FORDERUNG:
Rechnungsnummer: {rechnungsnummer}
Rechnungsdatum: {rechnungsdatum}
Rechnungsbetrag: €{betrag}
Fälligkeitsdatum: {fälligkeitsdatum}
Aufgelaufene Mahngebühren: €{mahngebühren}
Gesamtforderung: €{gesamtforderung}

MAHNVERLAUF:
{mahnverlauf}

Trotz mehrfacher schriftlicher Mahnungen wurde die Forderung nicht beglichen. Wir bitten um Einleitung der erforderlichen rechtlichen Schritte.

Sämtliche relevanten Unterlagen (Rechnung, Mahnschreiben) sind dieser E-Mail beigefügt.

Mit freundlichen Grüßen
{firma}`}
                               onChange={e => setSettingsForm(prev => ({ ...prev, dunningSettings: { ...prev.dunningSettings as any, lawyerText: e.target.value } }))} />
                       </div>
                   </div>

                   <button onClick={handleSaveSettings} className="bg-brand-600 text-white px-6 py-2 rounded-lg font-bold shadow hover:bg-brand-700 flex items-center"><Save className="w-4 h-4 mr-2" /> Mahnwesen speichern</button>
               </div>
           </div>
       )}

       {activeTab === 'finapi' && (
           <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
               <div className="p-6 border-b border-slate-100 flex justify-between items-start bg-slate-50">
                   <div>
                       <h2 className="text-lg font-bold text-slate-800 flex items-center"><Plug className="w-5 h-5 mr-2 text-brand-600"/> FinAPI Verbindung</h2>
                       <p className="text-sm text-slate-500 mt-1">Konfiguration für die automatische Bankanbindung via PSD2.</p>
                   </div>
               </div>
               <div className="p-8 space-y-6">
                   <div className="bg-blue-50 p-4 rounded-lg border border-blue-100 text-sm text-slate-700 flex items-start mb-6">
                       <ShieldCheck className="w-5 h-5 mr-2 text-blue-600 flex-shrink-0 mt-0.5" />
                       <div>
                           <p className="font-bold">Sicherheits-Hinweis</p>
                           <p>Die Client-ID und das Client Secret erhalten Sie in Ihrem FinAPI Developer Portal. Diese Daten werden zur sicheren Kommunikation mit den Banken benötigt.</p>
                       </div>
                   </div>

                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                       <div>
                           <label className="block text-xs font-bold text-slate-500 mb-1">Client ID</label>
                           <input 
                                type="text" 
                                className="w-full border-slate-300 rounded-lg p-2.5 text-sm font-mono" 
                                value={settingsForm.finApiConfig?.clientId || ''} 
                                onChange={e => updateFinApi('clientId', e.target.value)} 
                                placeholder="Ihre Client-ID"
                           />
                       </div>
                       <div>
                           <label className="block text-xs font-bold text-slate-500 mb-1">Client Secret</label>
                           <div className="relative">
                               <input 
                                    type="password" 
                                    className="w-full border-slate-300 rounded-lg p-2.5 text-sm font-mono" 
                                    value={settingsForm.finApiConfig?.clientSecret || ''} 
                                    onChange={e => updateFinApi('clientSecret', e.target.value)} 
                                    placeholder="••••••••••••••••"
                               />
                               <Lock className="w-4 h-4 absolute right-3 top-3 text-slate-400" />
                           </div>
                       </div>
                   </div>

                   <div>
                       <label className="block text-xs font-bold text-slate-500 mb-1">Decryption Key (Data Decryption Key)</label>
                       <input 
                            type="text" 
                            className="w-full border-slate-300 rounded-lg p-2.5 text-sm font-mono" 
                            value={settingsForm.finApiConfig?.decryptionKey || ''} 
                            onChange={e => updateFinApi('decryptionKey', e.target.value)} 
                            placeholder="Ihr Decryption Key"
                       />
                       <p className="text-xs text-slate-500 mt-1">Wird für die Entschlüsselung sensibler Bankdaten benötigt.</p>
                   </div>

                   <div className="flex items-center">
                       <input 
                            type="checkbox" 
                            id="sandboxMode"
                            className="w-5 h-5 text-brand-600 rounded border-gray-300 focus:ring-brand-500 mr-3"
                            checked={settingsForm.finApiConfig?.sandbox !== false} // Default true
                            onChange={e => updateFinApi('sandbox', e.target.checked)}
                       />
                       <div>
                           <label htmlFor="sandboxMode" className="block text-sm font-medium text-slate-800">Sandbox Modus verwenden</label>
                           <p className="text-xs text-slate-500">Verwendet die FinAPI Testumgebung (keine echten Transaktionen).</p>
                       </div>
                   </div>

                   {/* Connection Status / Test */}
                   <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                       <div className="flex items-center justify-between">
                           <div>
                               <p className="font-medium text-slate-800">Verbindung testen</p>
                               <p className="text-xs text-slate-500">Prüft ob die FinAPI-Zugangsdaten korrekt sind.</p>
                           </div>
                           <button 
                               onClick={async () => {
                                   try {
                                       const res = await authFetch('/api/finapi/test', { method: 'POST' });
                                       const data = await res.json();
                                       if (data.success) {
                                           alert('✅ Verbindung erfolgreich!');
                                       } else {
                                           alert('❌ Fehler: ' + data.error);
                                       }
                                   } catch (e) {
                                       alert('❌ Verbindungsfehler');
                                   }
                               }}
                               disabled={!settingsForm.finApiConfig?.clientId || !settingsForm.finApiConfig?.clientSecret}
                               className="bg-brand-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-700 disabled:opacity-50"
                           >
                               Testen
                           </button>
                       </div>
                   </div>
               </div>
               <div className="flex justify-end p-6 border-t border-slate-200 bg-slate-50">
                   <button onClick={handleSaveSettings} className="bg-brand-600 text-white px-6 py-2 rounded-lg font-bold shadow hover:bg-brand-700 flex items-center"><Save className="w-4 h-4 mr-2" /> Konfiguration speichern</button>
               </div>
           </div>
       )}

       {/* WHATSAPP & KI TABS ENTFERNT - WhatsApp läuft über MCP/Moltbot */}


       {activeTab === 'users' && (
           <div className="bg-white rounded-xl border border-slate-200 animate-fade-in">
               <div className="p-4 border-b flex justify-between items-center bg-slate-50">
                   <h2 className="font-bold text-slate-800">Benutzerverwaltung</h2>
                   <button onClick={openAddUserModal} className="bg-brand-600 text-white px-3 py-1.5 rounded-lg text-sm hover:bg-brand-700 flex items-center"><UserPlus className="w-4 h-4 mr-2"/> Neuer Benutzer</button>
               </div>
               <table className="w-full text-sm text-left">
                   <thead className="bg-white border-b"><tr><th className="p-4">Name / Email</th><th className="p-4">Rolle</th><th className="p-4">Rechte</th><th className="p-4 text-right">Aktion</th></tr></thead>
                   <tbody>{regularUsers.map(u => (
                       <tr key={u.id} className="border-b last:border-0 hover:bg-slate-50">
                           <td className="p-4"><span className="font-medium text-slate-900">{u.name}</span><br/><span className="text-xs text-slate-500">{u.email}</span></td>
                           <td className="p-4 capitalize">{u.role === 'admin' ? <span className="bg-purple-100 text-purple-800 px-2 py-0.5 rounded text-xs font-bold">Administrator</span> : <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded text-xs">Mitarbeiter</span>}</td>
                           <td className="p-4">
                               <div className="flex flex-col space-y-1">
                                   <span className="text-xs text-slate-600">Zugriff: {u.allowedModules?.length || 'Alle'} Module</span>
                                   {u.canApprove && <span className="text-xs text-green-600 font-medium flex items-center"><CheckCircle className="w-3 h-3 mr-1"/> Darf freigeben</span>}
                                   {u.canCreateCompanies && <span className="text-xs text-purple-600 font-medium flex items-center"><Building2 className="w-3 h-3 mr-1"/> Darf Firmen erstellen</span>}
                                   {u.role !== 'admin' && (u.allowedCompanies?.length || 0) > 0 && (
                                       <span className="text-xs text-amber-600 font-medium flex items-center">
                                           <Building2 className="w-3 h-3 mr-1"/> {u.allowedCompanies?.length} Firma(en)
                                       </span>
                                   )}
                                   {u.role !== 'admin' && (!u.allowedCompanies || u.allowedCompanies.length === 0) && (
                                       <span className="text-xs text-slate-400">Alle Firmen</span>
                                   )}
                               </div>
                           </td>
                           <td className="p-4 text-right">
                               <button onClick={() => openEditUserModal(u)} className="mr-2 text-slate-400 hover:text-brand-600 p-2 hover:bg-slate-100 rounded" title="Bearbeiten"><Edit2 size={16}/></button>
                               <button onClick={() => handleDeleteUserWrapper(u.id)} className="text-slate-400 hover:text-red-500 p-2 hover:bg-slate-100 rounded" title="Löschen"><Trash2 size={16}/></button>
                           </td>
                       </tr>
                   ))}</tbody>
               </table>
           </div>
       )}

       {/* ============================================ */}
       {/* API-BENUTZER / KI-ZUGANG TAB */}
       {/* ============================================ */}
       {activeTab === 'apiusers' && (
           <div className="space-y-6 animate-fade-in">
               {/* Info Box */}
               <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-xl p-6 border border-purple-100">
                   <div className="flex items-start space-x-4">
                       <div className="bg-purple-100 p-3 rounded-lg">
                           <Bot className="w-8 h-8 text-purple-600" />
                       </div>
                       <div>
                           <h3 className="font-bold text-slate-800 text-lg">KI-Zugang / API-Benutzer</h3>
                           <p className="text-sm text-slate-600 mt-1">
                               Erstelle API-Benutzer für KI-Assistenten wie Claude, ChatGPT oder eigene Bots. 
                               Jeder KI-Benutzer erhält einen eindeutigen API-Key zur Authentifizierung.
                           </p>
                           <div className="mt-3 flex items-center space-x-4 text-xs">
                               <span className="bg-white px-2 py-1 rounded border flex items-center"><Globe className="w-3 h-3 mr-1 text-blue-500"/>MCP-Endpunkt: /api/mcp/</span>
                               <span className="bg-white px-2 py-1 rounded border flex items-center"><Lock className="w-3 h-3 mr-1 text-green-500"/>Header: X-API-Key</span>
                           </div>
                       </div>
                   </div>
               </div>

               {/* API-Benutzer Liste */}
               <div className="bg-white rounded-xl border border-slate-200">
                   <div className="p-4 border-b flex justify-between items-center bg-slate-50">
                       <h2 className="font-bold text-slate-800 flex items-center"><Bot className="w-5 h-5 mr-2 text-purple-600"/>KI-Benutzer</h2>
                       <button onClick={openApiUserModal} className="bg-purple-600 text-white px-3 py-1.5 rounded-lg text-sm hover:bg-purple-700 flex items-center">
                           <Plus className="w-4 h-4 mr-2"/> Neuer KI-Benutzer
                       </button>
                   </div>
                   
                   {apiUsers.length === 0 ? (
                       <div className="p-8 text-center">
                           <Bot className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                           <p className="text-slate-500">Noch keine KI-Benutzer angelegt.</p>
                           <p className="text-sm text-slate-400 mt-1">Erstelle einen KI-Benutzer um deinen Bot zu verbinden.</p>
                       </div>
                   ) : (
                       <table className="w-full text-sm text-left">
                           <thead className="bg-white border-b">
                               <tr>
                                   <th className="p-4">Name</th>
                                   <th className="p-4">API-Key</th>
                                   <th className="p-4">Firmen-Zugriff</th>
                                   <th className="p-4">Letzter Zugriff</th>
                                   <th className="p-4">IP-Bindung</th>
                                   <th className="p-4 text-right">Aktionen</th>
                               </tr>
                           </thead>
                           <tbody>
                               {apiUsers.map(u => (
                                   <tr key={u.id} className="border-b last:border-0 hover:bg-slate-50">
                                       <td className="p-4">
                                           <div className="flex items-center space-x-3">
                                               <div className="bg-purple-100 p-2 rounded-lg">
                                                   <Bot className="w-5 h-5 text-purple-600" />
                                               </div>
                                               <div>
                                                   <span className="font-medium text-slate-900">{u.name}</span>
                                                   <br/><span className="text-xs text-slate-400">{u.email}</span>
                                               </div>
                                           </div>
                                       </td>
                                       <td className="p-4">
                                           {u.apiKey ? (
                                               <div className="flex items-center space-x-2">
                                                   <code className="bg-slate-100 px-2 py-1 rounded text-xs font-mono">
                                                       {u.apiKey.substring(0, 12)}...
                                                   </code>
                                                   {u.apiKeyActive ? (
                                                       <span className="bg-green-100 text-green-700 px-2 py-0.5 rounded text-xs font-medium">Aktiv</span>
                                                   ) : (
                                                       <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded text-xs font-medium">Deaktiviert</span>
                                                   )}
                                               </div>
                                           ) : (
                                               <span className="text-slate-400 text-xs">Kein Key generiert</span>
                                           )}
                                       </td>
                                       <td className="p-4">
                                           {(u.allowedCompanies?.length || 0) > 0 ? (
                                               <span className="text-xs text-amber-600 font-medium">
                                                   {u.allowedCompanies?.length} Firma(en)
                                               </span>
                                           ) : (
                                               <span className="text-xs text-green-600">Alle Firmen</span>
                                           )}
                                       </td>
                                       <td className="p-4">
                                           {u.lastApiAccess ? (
                                               <span className="text-xs text-slate-500">
                                                   {new Date(u.lastApiAccess).toLocaleString('de-AT')}
                                               </span>
                                           ) : (
                                               <span className="text-xs text-slate-400">Noch nie</span>
                                           )}
                                       </td>
                                       <td className="p-4">
                                           {u.registeredIP ? (
                                               <div className="flex flex-col">
                                                   <code className="text-xs font-mono bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                                                       {u.registeredIP}
                                                   </code>
                                                   <span className="text-xs text-slate-400 mt-1">
                                                       🔒 Gebunden
                                                   </span>
                                               </div>
                                           ) : (
                                               <span className="text-xs text-amber-500">⏳ Wartet auf erste Verbindung</span>
                                           )}
                                       </td>
                                       <td className="p-4 text-right">
                                           <div className="flex justify-end space-x-1">
                                               {!u.apiKey || !u.apiKeyActive ? (
                                                   <button 
                                                       onClick={() => generateApiKey(u.id)} 
                                                       disabled={isGeneratingKey}
                                                       className="text-purple-600 hover:bg-purple-50 px-3 py-1.5 rounded text-xs font-medium flex items-center"
                                                   >
                                                       <Plug className="w-3 h-3 mr-1"/>
                                                       {isGeneratingKey ? 'Generiere...' : 'Key generieren'}
                                                   </button>
                                               ) : (
                                                   <>
                                                   <button 
                                                       onClick={() => {
                                                           if (!confirm(`API-Key für "${u.name}" neu generieren? Der alte Key wird ungültig.`)) return;
                                                           generateApiKey(u.id);
                                                       }} 
                                                       disabled={isGeneratingKey}
                                                       className="text-purple-600 hover:bg-purple-50 px-3 py-1.5 rounded text-xs font-medium flex items-center"
                                                   >
                                                       <RefreshCw className="w-3 h-3 mr-1"/>
                                                       {isGeneratingKey ? 'Generiere...' : 'Key rollen'}
                                                   </button>
                                                   <button 
                                                       onClick={() => revokeApiKey(u.id, u.name)} 
                                                       className="text-red-600 hover:bg-red-50 px-3 py-1.5 rounded text-xs font-medium flex items-center"
                                                   >
                                                       <X className="w-3 h-3 mr-1"/>Deaktivieren
                                                   </button>
                                                   </>
                                               )}
                                               <button 
                                                   onClick={() => handleDeleteUserWrapper(u.id)} 
                                                   className="text-slate-400 hover:text-red-500 p-2 hover:bg-slate-100 rounded" 
                                                   title="Löschen"
                                               >
                                                   <Trash2 size={16}/>
                                               </button>
                                           </div>
                                       </td>
                                   </tr>
                               ))}
                           </tbody>
                       </table>
                   )}
               </div>

               {/* API-Key wurde generiert - Anzeige */}
               {generatedApiKey && (
                   <div className="bg-green-50 border border-green-200 rounded-xl p-6">
                       <div className="flex items-start space-x-4">
                           <CheckCircle className="w-8 h-8 text-green-600 flex-shrink-0" />
                           <div className="flex-1">
                               <h4 className="font-bold text-green-800">API-Key erfolgreich generiert!</h4>
                               <p className="text-sm text-green-700 mt-1">
                                   Kopiere diesen Key jetzt - er wird aus Sicherheitsgründen <strong>nur einmal</strong> angezeigt!
                               </p>
                               <div className="mt-4 bg-white rounded-lg p-4 border border-green-200">
                                   <code className="text-sm font-mono text-slate-800 break-all block">{generatedApiKey}</code>
                               </div>
                               <div className="mt-4 flex space-x-3">
                                   <button 
                                       onClick={() => copyToClipboard(generatedApiKey)}
                                       className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-green-700 flex items-center"
                                   >
                                       <Keyboard className="w-4 h-4 mr-2"/>In Zwischenablage kopieren
                                   </button>
                                   <button 
                                       onClick={() => setGeneratedApiKey(null)}
                                       className="text-slate-600 px-4 py-2 rounded-lg text-sm hover:bg-slate-100"
                                   >
                                       Schließen
                                   </button>
                               </div>
                           </div>
                       </div>
                   </div>
               )}

               {/* Verwendung */}
               <div className="bg-slate-50 rounded-xl p-6 border border-slate-200">
                   <h4 className="font-bold text-slate-800 mb-4 flex items-center"><Info className="w-4 h-4 mr-2"/>So verwendest du den API-Key</h4>
                   <div className="space-y-3 text-sm">
                       <div className="bg-white p-3 rounded-lg border">
                           <p className="font-medium text-slate-700 mb-2">HTTP Header:</p>
                           <code className="text-xs bg-slate-100 px-2 py-1 rounded block">X-API-Key: axs_dein_key_hier</code>
                       </div>
                       <div className="bg-white p-3 rounded-lg border">
                           <p className="font-medium text-slate-700 mb-2">Oder als Bearer Token:</p>
                           <code className="text-xs bg-slate-100 px-2 py-1 rounded block">Authorization: Bearer axs_dein_key_hier</code>
                       </div>
                       <div className="bg-white p-3 rounded-lg border">
                           <p className="font-medium text-slate-700 mb-2">MCP Status testen:</p>
                           <code className="text-xs bg-slate-100 px-2 py-1 rounded block break-all">
                               curl -H "X-API-Key: axs_..." https://luna.axionshell.com/api/mcp/status
                           </code>
                       </div>
                   </div>
               </div>
           </div>
       )}

       {/* API-Benutzer Modal */}
       {isApiUserModalOpen && (
           <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm animate-fade-in">
               <div className="bg-white p-0 rounded-xl w-full max-w-lg shadow-2xl">
                   <div className="flex justify-between items-center p-6 border-b bg-purple-50">
                       <h3 className="font-bold text-xl text-slate-800 flex items-center">
                           <Bot className="w-6 h-6 mr-2 text-purple-600"/>Neuer KI-Benutzer
                       </h3>
                       <button onClick={() => setIsApiUserModalOpen(false)}><X className="text-slate-400 hover:text-slate-600"/></button>
                   </div>
                   
                   <div className="p-6 space-y-4">
                       <div>
                           <label className="block text-xs font-bold text-slate-500 mb-1">Name *</label>
                           <input 
                               className="w-full border border-slate-300 p-2.5 rounded-lg" 
                               placeholder="z.B. Claude Assistant, Luna Bot" 
                               value={apiUserData.name || ''} 
                               onChange={e => setApiUserData({...apiUserData, name: e.target.value})} 
                           />
                       </div>
                       
                       <div>
                           <label className="block text-xs font-bold text-slate-500 mb-1">Beschreibung / Email (optional)</label>
                           <input 
                               className="w-full border border-slate-300 p-2.5 rounded-lg" 
                               placeholder="claude@api.local" 
                               value={apiUserData.email || ''} 
                               onChange={e => setApiUserData({...apiUserData, email: e.target.value})} 
                           />
                       </div>

                       {/* Modul-Berechtigungen */}
                       <div>
                           <label className="block text-xs font-bold text-slate-500 mb-2">📋 Modul-Berechtigungen</label>
                           <div className="bg-blue-50 p-3 rounded-lg border border-blue-200 mb-3">
                               <p className="text-xs text-blue-700">
                                   Lege fest, auf welche Module die KI zugreifen darf und ob sie nur lesen oder auch schreiben kann.
                               </p>
                           </div>
                           <div className="bg-slate-50 p-3 rounded-lg border max-h-60 overflow-y-auto">
                               <table className="w-full text-sm">
                                   <thead>
                                       <tr className="text-xs text-slate-500 border-b">
                                           <th className="text-left pb-2">Modul</th>
                                           <th className="text-center pb-2">Kein Zugriff</th>
                                           <th className="text-center pb-2">🔍 Lesen</th>
                                           <th className="text-center pb-2">✏️ Lesen+Schreiben</th>
                                       </tr>
                                   </thead>
                                   <tbody>
                                       {API_MODULES.map(mod => (
                                           <tr key={mod.id} className="border-b last:border-0 hover:bg-white">
                                               <td className="py-2">
                                                   <span className="mr-2">{mod.icon}</span>
                                                   {mod.label}
                                               </td>
                                               <td className="text-center">
                                                   <input 
                                                       type="radio" 
                                                       name={`perm_${mod.id}`}
                                                       checked={!apiUserData.modulePermissions?.[mod.id]}
                                                       onChange={() => setModulePermission(mod.id, 'none')}
                                                       className="w-4 h-4 text-slate-400"
                                                   />
                                               </td>
                                               <td className="text-center">
                                                   <input 
                                                       type="radio" 
                                                       name={`perm_${mod.id}`}
                                                       checked={apiUserData.modulePermissions?.[mod.id] === 'read'}
                                                       onChange={() => setModulePermission(mod.id, 'read')}
                                                       className="w-4 h-4 text-blue-600"
                                                   />
                                               </td>
                                               <td className="text-center">
                                                   <input 
                                                       type="radio" 
                                                       name={`perm_${mod.id}`}
                                                       checked={apiUserData.modulePermissions?.[mod.id] === 'readwrite'}
                                                       onChange={() => setModulePermission(mod.id, 'readwrite')}
                                                       className="w-4 h-4 text-green-600"
                                                   />
                                               </td>
                                           </tr>
                                       ))}
                                   </tbody>
                               </table>
                           </div>
                       </div>

                       {/* Sonderrechte */}
                       <div>
                           <label className="block text-xs font-bold text-slate-500 mb-2">⚡ Sonderrechte</label>
                           <div className="bg-red-50 p-4 rounded-lg border border-red-200">
                               <label className="flex items-center space-x-3 cursor-pointer">
                                   <input 
                                       type="checkbox"
                                       checked={apiUserData.canApprove || false}
                                       onChange={e => setApiUserData({...apiUserData, canApprove: e.target.checked})}
                                       className="w-5 h-5 text-red-600 rounded"
                                   />
                                   <div>
                                       <span className="font-medium text-slate-800">Darf Rechnungen freigeben</span>
                                       <p className="text-xs text-slate-500">Ermöglicht der KI, Rechnungen aus dem Entwurf zu holen und freizugeben.</p>
                                   </div>
                               </label>
                           </div>
                       </div>

                       {companies.length > 1 && (
                           <div>
                               <label className="block text-xs font-bold text-slate-500 mb-2">🏢 Zugriff auf Firmen</label>
                               <div className="bg-amber-50 p-3 rounded-lg border border-amber-200 mb-3">
                                   <p className="text-xs text-amber-700">
                                       <strong>Keine Auswahl = Alle Firmen.</strong> Wähle Firmen aus um den Zugriff einzuschränken.
                                   </p>
                               </div>
                               <div className="grid grid-cols-1 gap-2 bg-slate-50 p-3 rounded-lg border max-h-40 overflow-y-auto">
                                   {companies.map(comp => (
                                       <label key={comp.id} className="flex items-center space-x-2 cursor-pointer p-2 rounded hover:bg-white">
                                           <input 
                                               type="checkbox" 
                                               className="w-4 h-4 text-purple-600 rounded"
                                               checked={apiUserData.allowedCompanies?.includes(comp.id) || false}
                                               onChange={() => toggleApiUserCompany(comp.id)}
                                           />
                                           <Building2 className="w-4 h-4 text-slate-400" />
                                           <span className="text-sm text-slate-700">{comp.name}</span>
                                       </label>
                                   ))}
                               </div>
                           </div>
                       )}
                   </div>

                   <div className="flex justify-end space-x-2 p-6 border-t bg-slate-50">
                       <button onClick={() => setIsApiUserModalOpen(false)} className="px-4 py-2 text-slate-500 hover:bg-white border border-transparent hover:border-slate-300 rounded-lg text-sm">Abbrechen</button>
                       <button onClick={handleCreateApiUser} className="bg-purple-600 text-white px-6 py-2 rounded-lg text-sm font-bold hover:bg-purple-700">Erstellen</button>
                   </div>
               </div>
           </div>
       )}

       {/* User Modal */}
       {isUserModalOpen && (
           <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm animate-fade-in">
               <div className="bg-white p-0 rounded-xl w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
                   <div className="flex justify-between items-center p-6 border-b bg-slate-50">
                       <h3 className="font-bold text-xl text-slate-800">{isEditMode ? 'Benutzer bearbeiten' : 'Neuer Benutzer'}</h3>
                       <button onClick={() => setIsUserModalOpen(false)}><X className="text-slate-400 hover:text-slate-600"/></button>
                   </div>
                   
                   <div className="p-6 overflow-y-auto">
                       <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                           <div className="col-span-2 md:col-span-1">
                               <label className="block text-xs font-bold text-slate-500 mb-1">Name</label>
                               <input className="w-full border border-slate-300 p-2.5 rounded-lg" placeholder="Max Mustermann" value={userData.name || ''} onChange={e => setUserData({...userData, name: e.target.value})} />
                           </div>
                           <div className="col-span-2 md:col-span-1">
                               <label className="block text-xs font-bold text-slate-500 mb-1">Email (Login)</label>
                               <input className="w-full border border-slate-300 p-2.5 rounded-lg" placeholder="email@firma.at" value={userData.email || ''} onChange={e => setUserData({...userData, email: e.target.value})} />
                           </div>
                           <div className="col-span-2 md:col-span-1">
                               <label className="block text-xs font-bold text-slate-500 mb-1">Passwort</label>
                               <input className="w-full border border-slate-300 p-2.5 rounded-lg" type="password" placeholder={isEditMode ? "Unverändert lassen" : "Vergeben"} value={userData.password || ''} onChange={e => setUserData({...userData, password: e.target.value})} />
                           </div>
                           <div className="col-span-2 md:col-span-1">
                               <label className="block text-xs font-bold text-slate-500 mb-1">Rolle</label>
                               <select className="w-full border border-slate-300 p-2.5 rounded-lg" value={userData.role} onChange={e => setUserData({...userData, role: e.target.value as UserRole})}>
                                   <option value="user">Mitarbeiter</option>
                                   <option value="admin">Administrator</option>
                               </select>
                           </div>
                       </div>

                       <div className="mt-8">
                           <h4 className="text-sm font-bold text-slate-800 mb-4 flex items-center border-b pb-2"><ShieldCheck className="w-4 h-4 mr-2 text-brand-600"/> 2.2 Berechtigungen & Zugriff</h4>
                           
                           {/* 2.1 Freigaberechte Checkbox */}
                           <div className="mb-4 bg-yellow-50 p-4 rounded-lg border border-yellow-200 flex items-start">
                               <input 
                                    type="checkbox" 
                                    id="canApprove"
                                    className="mt-1 mr-3 w-5 h-5 text-brand-600 rounded focus:ring-brand-500 border-gray-300"
                                    checked={userData.canApprove || false}
                                    onChange={(e) => setUserData({...userData, canApprove: e.target.checked})}
                               />
                               <label htmlFor="canApprove">
                                   <span className="font-bold text-sm text-slate-800 block">Freigaberechte erteilen</span>
                                   <span className="text-xs text-slate-600">Dieser Benutzer darf Rechnungen aus dem Entwurf holen, genehmigen und endgültig löschen.</span>
                               </label>
                           </div>

                           {/* 2.2 Firmen erstellen Checkbox */}
                           <div className="mb-6 bg-purple-50 p-4 rounded-lg border border-purple-200 flex items-start">
                               <input 
                                    type="checkbox" 
                                    id="canCreateCompanies"
                                    className="mt-1 mr-3 w-5 h-5 text-purple-600 rounded focus:ring-purple-500 border-gray-300"
                                    checked={userData.canCreateCompanies || false}
                                    onChange={(e) => setUserData({...userData, canCreateCompanies: e.target.checked})}
                               />
                               <label htmlFor="canCreateCompanies">
                                   <span className="font-bold text-sm text-slate-800 block">Firmen/Mandanten erstellen</span>
                                   <span className="text-xs text-slate-600">Dieser Benutzer darf neue Firmen (Mandanten) anlegen und verwalten.</span>
                               </label>
                           </div>

                           {/* Erlaubte Firmen */}
                           {companies.length > 1 && userData.role !== 'admin' && (
                               <div className="mb-6">
                                   <p className="text-xs font-bold text-slate-500 mb-3 uppercase flex items-center">
                                       <Building2 className="w-3 h-3 mr-1" /> Zugriff auf Firmen/Mandanten
                                   </p>
                                   <div className="bg-amber-50 p-3 rounded-lg border border-amber-200 mb-3">
                                       <p className="text-xs text-amber-700">
                                           <strong>Hinweis:</strong> Keine Auswahl = Zugriff auf ALLE Firmen. Wählen Sie spezifische Firmen aus, um den Zugriff einzuschränken.
                                       </p>
                                   </div>
                                   <div className="grid grid-cols-1 md:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-lg border">
                                       {companies.map(comp => (
                                           <label key={comp.id} className="flex items-center space-x-2 cursor-pointer select-none p-2 rounded hover:bg-white transition-colors">
                                               <input 
                                                    type="checkbox" 
                                                    className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500 border-gray-300"
                                                    checked={userData.allowedCompanies?.includes(comp.id) || false}
                                                    onChange={() => toggleCompany(comp.id)}
                                               />
                                               <Building2 className="w-4 h-4 text-slate-400" />
                                               <span className="text-sm text-slate-700">{comp.name}</span>
                                               {comp.dbPrefix === 'nexgen_' && <span className="text-xs bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded">Haupt</span>}
                                           </label>
                                       ))}
                                   </div>
                                   {(userData.allowedCompanies?.length || 0) > 0 && (
                                       <p className="text-xs text-slate-500 mt-2">
                                           ✓ Zugriff auf {userData.allowedCompanies?.length} von {companies.length} Firmen
                                       </p>
                                   )}
                               </div>
                           )}

                           <p className="text-xs font-bold text-slate-500 mb-3 uppercase">Modulzugriff (Checkboxen)</p>
                           <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                               {NAV_ITEMS.map(item => (
                                   <label key={item.id} className="flex items-center space-x-2 cursor-pointer select-none">
                                       <input 
                                            type="checkbox" 
                                            className="w-4 h-4 text-brand-600 rounded focus:ring-brand-500 border-gray-300"
                                            checked={userData.allowedModules?.includes(item.id)}
                                            onChange={() => toggleModule(item.id)}
                                       />
                                       <span className="text-sm text-slate-700">{item.label}</span>
                                   </label>
                               ))}
                           </div>
                       </div>
                   </div>

                   <div className="flex justify-end space-x-2 p-6 border-t bg-slate-50">
                       <button onClick={() => setIsUserModalOpen(false)} className="px-4 py-2 text-slate-500 hover:bg-white border border-transparent hover:border-slate-300 rounded-lg text-sm font-medium">Abbrechen</button>
                       <button onClick={handleSaveUser} className="bg-slate-900 text-white px-6 py-2 rounded-lg text-sm font-bold hover:bg-slate-800 shadow-lg">Speichern</button>
                   </div>
               </div>
           </div>
       )}
    </div>
  );
};

export default System;