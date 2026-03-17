
import React, { useState, useEffect } from 'react';
import { NAV_ITEMS, MOCK_PROJECTS } from '../constants';
import { Invoice, UserRole, User, CompanySettings, Company, Project, Contact, Offer, Order, Loan, Task } from '../types';
import { Search, Bell, Menu, X, UserCircle, ChevronDown, ChevronUp, LogOut, Building2, Plus, Check, Home, FileText, FolderOpen, Mail, Settings, MoreHorizontal, ArrowLeft, Command, Trash2, Edit2 } from 'lucide-react';
import GlobalSearch from './GlobalSearch';
import { useLanguage } from '../contexts/LanguageContext';

interface LayoutProps {
  children: React.ReactNode;
  activePage: string;
  onNavigate: (page: string) => void;
  invoices: Invoice[];
  projects?: Project[];
  contacts?: Contact[];
  offers?: Offer[];
  orders?: Order[];
  loans?: Loan[];
  tasks?: Task[];
  userRole?: UserRole;
  onLogout?: () => void;
  currentUser?: User | null;
  companySettings?: CompanySettings;
  companies?: Company[];
  currentCompany?: Company;
  onChangeCompany?: (id: string) => void;
  onCreateCompany?: (name: string) => void;
  onDeleteCompany?: (id: string) => void;
  onEditCompany?: (id: string, name: string) => void;
  unreadNotifications?: number;
}

// Mobile Bottom Nav Items (most important modules)
const MOBILE_NAV_ITEMS = [
  { id: 'dashboard', label: 'Home', icon: Home },
  { id: 'invoices', label: 'Rechnungen', icon: FileText },
  { id: 'projects', label: 'Projekte', icon: FolderOpen },
  { id: 'inbox', label: 'Postfach', icon: Mail },
  { id: 'more', label: 'Mehr', icon: MoreHorizontal },
];

const Layout: React.FC<LayoutProps> = ({ 
    children, activePage, onNavigate, invoices, 
    projects = [], contacts = [], offers = [], orders = [], loans = [], tasks = [],
    userRole = 'admin', onLogout, currentUser, companySettings,
    companies = [], currentCompany, onChangeCompany, onCreateCompany, onDeleteCompany, onEditCompany,
    unreadNotifications = 0
}) => {
  const { t } = useLanguage();
  
  // Navigation Labels übersetzen
  const getNavLabel = (id: string): string => {
    const navTranslationMap: Record<string, string> = {
      'dashboard': 'nav.dashboard',
      'contacts': 'nav.contacts',
      'projects': 'nav.projects',
      'offers': 'nav.offers',
      'loans': 'nav.loans',
      'banking': 'nav.banking',
      'inbox': 'nav.email',
      'invoices': 'nav.invoicesIncoming',
      'outgoing': 'nav.invoicesOutgoing',
      'dunning': 'nav.dunning',
      'accounting': 'nav.accounting',
      'assets': 'nav.assets',
      'payroll': 'nav.payroll',
      'tax': 'nav.tax',
      'tasks': 'nav.tasks',
      'archive': 'nav.archive',
      'audit': 'nav.audit',
      'system': 'nav.settings',
    };
    return t(navTranslationMap[id] || `nav.${id}`) || id;
  };
  
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isCompanyMenuOpen, setIsCompanyMenuOpen] = useState(false);
  const [isNewCompanyModalOpen, setIsNewCompanyModalOpen] = useState(false);
  const [isEditCompanyModalOpen, setIsEditCompanyModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);

  // Keyboard shortcut for global search (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsGlobalSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Detect mobile
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    if (searchQuery.length > 1) {
      const lowerQ = searchQuery.toLowerCase();
      const invs = invoices.filter(i => i.number.toLowerCase().includes(lowerQ) || i.supplier?.toLowerCase().includes(lowerQ)).map(i => ({ ...i, type: 'Rechnung' }));
      const projs = MOCK_PROJECTS.filter(p => p.name.toLowerCase().includes(lowerQ)).map(p => ({ ...p, type: 'Projekt' }));
      setSearchResults([...invs, ...projs]);
    } else {
      setSearchResults([]);
    }
  }, [searchQuery, invoices]);

  const handleCreateCompanySubmit = () => {
      if (!newCompanyName.trim()) return;
      if (onCreateCompany) onCreateCompany(newCompanyName);
      setIsNewCompanyModalOpen(false);
      setNewCompanyName('');
      setIsCompanyMenuOpen(false);
  };

  const visibleNavItems = NAV_ITEMS.filter(item => {
      // Non-SSO admins (original Luna admin) see everything
      if (userRole === 'admin' && !currentUser?.isSsoUser) return true;
      // System & Settings always visible
      if (item.id === 'system' || item.id === 'dashboard') return true;
      if (!currentUser?.allowedModules || currentUser.allowedModules.length === 0) return true; 
      return currentUser.allowedModules.includes(item.id);
  });

  // Get current page title
  const currentPageTitle = getNavLabel(activePage);

  // Handle mobile nav click
  const handleMobileNav = (id: string) => {
    if (id === 'more') {
      setIsMoreMenuOpen(true);
    } else {
      onNavigate(id);
      setIsMoreMenuOpen(false);
    }
  };

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden font-sans">
      {/* Desktop Sidebar Overlay */}
      {isSidebarOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-40 md:hidden" onClick={() => setIsSidebarOpen(false)}></div>
      )}

      {/* Desktop Sidebar */}
      <aside className={`fixed md:static inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 transform transition-transform duration-200 ease-in-out ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 flex-col hidden md:flex`}>
        <div className="p-6 border-b border-slate-100 flex items-center justify-between h-20">
          {/* AxionShell Branding - Fixed */}
          <div className="flex items-center space-x-2 overflow-hidden">
              <img 
                src="/axionshell-logo.webp" 
                alt="AxionShell" 
                className="h-9 w-9 object-contain flex-shrink-0" 
              />
              <span className="text-lg font-bold text-slate-900 tracking-tight">
                  AxionShell
              </span>
          </div>
          <button onClick={() => setIsSidebarOpen(false)} className="md:hidden text-slate-500"><X size={20} /></button>
        </div>

        <nav className="flex-1 py-6 px-3 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => (
            <button
              key={item.id}
              onClick={() => { onNavigate(item.id); setIsSidebarOpen(false); }}
              className={`w-full flex items-center px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activePage === item.id ? 'bg-brand-50 text-brand-700 shadow-sm' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
            >
              <item.icon size={18} className={`mr-3 ${activePage === item.id ? 'text-brand-600' : 'text-slate-400'}`} />
              {getNavLabel(item.id)}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-100">
          <div 
            className={`flex items-center p-2 rounded-lg border transition-all cursor-pointer select-none relative ${isUserMenuOpen ? 'bg-slate-100 border-slate-300' : 'bg-slate-50 border-slate-100 hover:bg-slate-100'}`}
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
          >
            <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-slate-500"><UserCircle /></div>
            <div className="ml-3 overflow-hidden flex-1">
              <p className="text-sm font-medium text-slate-900 truncate">{currentUser?.name || 'User'}</p>
              <p className="text-xs text-slate-500 truncate capitalize">{userRole === 'admin' ? t('user.admin') : t('user.employee')}</p>
            </div>
            {isUserMenuOpen && (
              <div className="absolute bottom-full left-0 w-full mb-2 bg-white border border-slate-200 rounded-lg shadow-xl p-2 z-50 animate-fade-in" onClick={(e) => e.stopPropagation()}>
                 <button onClick={(e) => { e.stopPropagation(); onLogout && onLogout(); }} className="w-full text-left px-2 py-2 text-sm rounded flex items-center text-red-600 hover:bg-red-50 transition-colors"><LogOut className="w-4 h-4 mr-2" /> {t('user.logout')}</button>
              </div>
            )}
            {isUserMenuOpen ? <ChevronUp size={14} className="text-slate-500 ml-1" /> : <ChevronDown size={14} className="text-slate-400 ml-1" />}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-screen overflow-hidden relative">
        
        {/* Mobile Header */}
        <header className="h-14 md:h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 md:px-8 z-30 safe-area-top">
          {/* Mobile: Page Title */}
          <div className="flex items-center flex-1 md:hidden">
            <h1 className="text-lg font-bold text-slate-900 truncate">{currentPageTitle}</h1>
          </div>
          
          {/* Desktop: Company Selector & Search */}
          <div className="hidden md:flex items-center flex-1">
              {/* COMPANY SELECTOR */}
              <div className="relative mr-8">
                  <button 
                    onClick={() => setIsCompanyMenuOpen(!isCompanyMenuOpen)}
                    className="flex items-center space-x-2 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors text-slate-700"
                  >
                      <Building2 className="w-4 h-4 text-slate-500" />
                      <span className="font-bold text-sm">{currentCompany?.name || 'Firma wählen'}</span>
                      <ChevronDown className="w-3 h-3 text-slate-400" />
                  </button>
                  
                  {isCompanyMenuOpen && (
                      <div className="absolute top-full left-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden animate-slide-up">
                          <div className="p-3 border-b border-slate-100 bg-slate-50">
                              <p className="text-xs font-bold text-slate-500 uppercase">Mandant wechseln</p>
                          </div>
                          <div className="max-h-64 overflow-y-auto">
                              {companies.map(comp => (
                                  <div 
                                    key={comp.id}
                                    className="flex items-center justify-between border-b border-slate-50 last:border-0 hover:bg-slate-50 transition-colors group"
                                  >
                                      <button 
                                        onClick={() => { if(onChangeCompany) onChangeCompany(comp.id); setIsCompanyMenuOpen(false); }}
                                        className="flex-1 text-left px-4 py-3 flex items-center justify-between"
                                      >
                                          <span className={`text-sm font-medium ${currentCompany?.id === comp.id ? 'text-brand-600' : 'text-slate-700'}`}>
                                              {comp.name}
                                          </span>
                                          {currentCompany?.id === comp.id && <Check className="w-4 h-4 text-brand-600" />}
                                      </button>
                                      {/* Edit + Löschen Buttons - nur für Admin */}
                                      {userRole === 'admin' && (
                                          <div className="flex items-center opacity-0 group-hover:opacity-100 transition-all">
                                              {/* Bearbeiten */}
                                              <button
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setEditingCompany(comp);
                                                  setNewCompanyName(comp.name);
                                                  setIsEditCompanyModalOpen(true);
                                                  setIsCompanyMenuOpen(false);
                                                }}
                                                className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                                                title="Namen bearbeiten"
                                              >
                                                  <Edit2 className="w-4 h-4" />
                                              </button>
                                              {/* Löschen - nur wenn nicht Hauptfirma */}
                                              {comp.dbPrefix !== 'nexgen_' && onDeleteCompany && (
                                                  <button
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      if (confirm(`⚠️ ACHTUNG!\n\nMöchten Sie den Mandanten "${comp.name}" wirklich ENDGÜLTIG löschen?\n\nDabei werden ALLE Daten gelöscht:\n• Alle Rechnungen\n• Alle Kontakte\n• Alle Projekte\n• Alle Dokumente\n• Alle E-Mails\n\nDieser Vorgang kann NICHT rückgängig gemacht werden!`)) {
                                                        onDeleteCompany(comp.id);
                                                        setIsCompanyMenuOpen(false);
                                                      }
                                                    }}
                                                    className="p-2 mr-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                                                    title="Mandant löschen"
                                                  >
                                                      <Trash2 className="w-4 h-4" />
                                                  </button>
                                              )}
                                          </div>
                                      )}
                                  </div>
                              ))}
                          </div>
                          {(userRole === 'admin' || currentUser?.canCreateCompanies) && (
                              <div className="p-2 border-t border-slate-100 bg-slate-50">
                                  <button 
                                    onClick={() => { setIsNewCompanyModalOpen(true); setIsCompanyMenuOpen(false); }}
                                    className="w-full flex items-center justify-center px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 transition-colors"
                                  >
                                      <Plus className="w-3 h-3 mr-1" /> Neue Firma anlegen
                                  </button>
                              </div>
                          )}
                      </div>
                  )}
              </div>

              {/* Global Search Button */}
              <button
                onClick={() => setIsGlobalSearchOpen(true)}
                className="flex items-center gap-2 w-80 px-4 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-400 hover:bg-white hover:border-slate-300 transition-all text-sm"
              >
                <Search className="h-4 w-4" />
                <span className="flex-1 text-left">Suche in allen Modulen...</span>
                <kbd className="hidden sm:flex items-center gap-1 px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-xs">
                  <Command className="w-3 h-3" />K
                </kbd>
              </button>
          </div>
          
          {/* Right Side Actions */}
          <div className="flex items-center space-x-2 md:space-x-4">
            {/* Mobile: Company switcher compact */}
            <button 
              onClick={() => setIsCompanyMenuOpen(!isCompanyMenuOpen)}
              className="md:hidden p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              <Building2 size={20} />
            </button>
            
            {/* Desktop Role Badge */}
            <div className={`hidden md:block px-3 py-1 rounded-full text-xs font-bold border transition-colors ${userRole === 'admin' ? 'bg-purple-100 text-purple-700 border-purple-200' : 'bg-blue-100 text-blue-700 border-blue-200'}`}>
              {userRole === 'admin' ? t('user.admin') : t('user.employee')}
            </div>
            
            {/* Notifications */}
            <button className="relative p-2 text-slate-400 hover:text-slate-600 transition-colors">
              <Bell size={20} />
              <span className="absolute top-1.5 right-1.5 block h-2 w-2 rounded-full bg-red-500 ring-2 ring-white"></span>
            </button>
            
            {/* Mobile: User Menu */}
            <button 
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              className="md:hidden p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              <UserCircle size={20} />
            </button>
          </div>
        </header>
        
        {/* Main Content */}
        <main className="flex-1 overflow-auto p-4 md:p-8 pb-20 md:pb-8 relative">{children}</main>
        
        {/* Mobile Bottom Navigation */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-40 bottom-nav safe-area-bottom">
          <div className="flex justify-around items-center h-16">
            {MOBILE_NAV_ITEMS.filter(item => {
              if (item.id === 'more' || item.id === 'dashboard') return true;
              if (userRole === 'admin' && !currentUser?.isSsoUser) return true;
              if (!currentUser?.allowedModules || currentUser.allowedModules.length === 0) return true;
              return currentUser.allowedModules.includes(item.id);
            }).map((item) => {
              const isActive = item.id === 'more' ? isMoreMenuOpen : activePage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleMobileNav(item.id)}
                  className={`flex flex-col items-center justify-center flex-1 h-full py-2 transition-colors touch-target ${isActive ? 'text-brand-600' : 'text-slate-400'}`}
                >
                  <item.icon size={22} className={isActive ? 'text-brand-600' : 'text-slate-400'} />
                  <span className={`text-[10px] mt-1 font-medium ${isActive ? 'text-brand-600' : 'text-slate-500'}`}>{getNavLabel(item.id)}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Mobile "More" Menu Overlay */}
      {isMoreMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setIsMoreMenuOpen(false)}></div>
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl shadow-xl animate-slide-up safe-area-bottom">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Weitere Module</h3>
              <button onClick={() => setIsMoreMenuOpen(false)} className="p-2 text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>
            <div className="p-4 grid grid-cols-4 gap-4 max-h-[60vh] overflow-y-auto">
              {visibleNavItems.filter(item => !['dashboard', 'invoices', 'projects', 'inbox'].includes(item.id)).map((item) => (
                <button
                  key={item.id}
                  onClick={() => { onNavigate(item.id); setIsMoreMenuOpen(false); }}
                  className={`flex flex-col items-center justify-center p-4 rounded-xl transition-colors ${activePage === item.id ? 'bg-brand-50 text-brand-600' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'}`}
                >
                  <item.icon size={24} className={activePage === item.id ? 'text-brand-600' : 'text-slate-400'} />
                  <span className="text-xs mt-2 font-medium text-center leading-tight">{getNavLabel(item.id)}</span>
                </button>
              ))}
            </div>
            
            {/* User Info in More Menu */}
            <div className="p-4 border-t border-slate-100 bg-slate-50">
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <div className="w-10 h-10 rounded-full bg-slate-200 flex items-center justify-center text-slate-500">
                    <UserCircle size={24} />
                  </div>
                  <div className="ml-3">
                    <p className="font-medium text-slate-900">{currentUser?.name || 'User'}</p>
                    <p className="text-xs text-slate-500">{userRole === 'admin' ? t('user.admin') : t('user.employee')}</p>
                  </div>
                </div>
                <button 
                  onClick={() => { onLogout && onLogout(); setIsMoreMenuOpen(false); }}
                  className="px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium flex items-center"
                >
                  <LogOut size={16} className="mr-2" /> {t('user.logout')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile User Menu */}
      {isUserMenuOpen && isMobile && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setIsUserMenuOpen(false)}></div>
          <div className="absolute top-14 right-4 bg-white rounded-xl shadow-xl border border-slate-200 w-56 animate-fade-in">
            <div className="p-4 border-b border-slate-100">
              <p className="font-medium text-slate-900">{currentUser?.name || 'User'}</p>
              <p className="text-xs text-slate-500">{currentUser?.email}</p>
            </div>
            <div className="p-2">
              <button 
                onClick={() => { onLogout && onLogout(); setIsUserMenuOpen(false); }}
                className="w-full text-left px-3 py-2.5 text-sm rounded-lg flex items-center text-red-600 hover:bg-red-50 transition-colors"
              >
                <LogOut className="w-4 h-4 mr-2" /> {t('user.logout')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Company Menu */}
      {isCompanyMenuOpen && isMobile && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setIsCompanyMenuOpen(false)}></div>
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl shadow-xl animate-slide-up safe-area-bottom">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Firma wählen</h3>
              <button onClick={() => setIsCompanyMenuOpen(false)} className="p-2 text-slate-400">
                <X size={20} />
              </button>
            </div>
            <div className="max-h-[50vh] overflow-y-auto">
              {companies.map(comp => (
                <button 
                  key={comp.id}
                  onClick={() => { if(onChangeCompany) onChangeCompany(comp.id); setIsCompanyMenuOpen(false); }}
                  className="w-full text-left px-4 py-4 hover:bg-slate-50 flex items-center justify-between border-b border-slate-100 last:border-0 transition-colors"
                >
                  <div className="flex items-center">
                    <div className="w-10 h-10 bg-brand-100 rounded-lg flex items-center justify-center text-brand-600 font-bold mr-3">
                      {comp.name.substring(0,1).toUpperCase()}
                    </div>
                    <span className={`font-medium ${currentCompany?.id === comp.id ? 'text-brand-600' : 'text-slate-700'}`}>
                      {comp.name}
                    </span>
                  </div>
                  {currentCompany?.id === comp.id && <Check className="w-5 h-5 text-brand-600" />}
                </button>
              ))}
            </div>
            {(userRole === 'admin' || currentUser?.canCreateCompanies) && (
              <div className="p-4 border-t border-slate-100 bg-slate-50">
                <button 
                  onClick={() => { setIsNewCompanyModalOpen(true); setIsCompanyMenuOpen(false); }}
                  className="w-full flex items-center justify-center px-4 py-3 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800 transition-colors"
                >
                  <Plus className="w-4 h-4 mr-2" /> Neue Firma anlegen
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* NEW COMPANY MODAL */}
      {isNewCompanyModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden">
                  <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                      <h3 className="font-bold text-slate-800">Neuen Mandanten anlegen</h3>
                      <button onClick={() => setIsNewCompanyModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
                  </div>
                  <div className="p-6">
                      <div className="mb-4">
                          <label className="block text-xs font-medium text-slate-500 mb-1">Firmenname</label>
                          <input 
                            type="text" 
                            autoFocus
                            className="w-full rounded-lg border-slate-300 text-base" 
                            placeholder="z.B. Tochterfirma GmbH"
                            value={newCompanyName}
                            onChange={(e) => setNewCompanyName(e.target.value)}
                          />
                          <p className="text-[10px] text-slate-400 mt-2">
                              Es wird ein komplett isolierter Arbeitsbereich für diese Firma erstellt.
                          </p>
                      </div>
                      <div className="flex justify-end space-x-2">
                          <button onClick={() => setIsNewCompanyModalOpen(false)} className="px-4 py-2.5 text-slate-500 hover:bg-slate-100 rounded-lg text-sm">Abbrechen</button>
                          <button onClick={handleCreateCompanySubmit} className="px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-bold hover:bg-brand-700">Erstellen</button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {/* Edit Company Modal */}
      {isEditCompanyModalOpen && editingCompany && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden">
                  <div className="bg-blue-50 px-6 py-4 border-b border-blue-200 flex justify-between items-center">
                      <h3 className="font-bold text-slate-800 flex items-center">
                          <Edit2 className="w-4 h-4 mr-2 text-blue-600" />
                          Firmennamen bearbeiten
                      </h3>
                      <button onClick={() => { setIsEditCompanyModalOpen(false); setEditingCompany(null); }}>
                          <X className="w-5 h-5 text-slate-400" />
                      </button>
                  </div>
                  <div className="p-6">
                      <div className="mb-4">
                          <label className="block text-xs font-medium text-slate-500 mb-1">Firmenname</label>
                          <input 
                            type="text" 
                            autoFocus
                            className="w-full rounded-lg border-slate-300 text-base" 
                            value={newCompanyName}
                            onChange={(e) => setNewCompanyName(e.target.value)}
                          />
                          {editingCompany.dbPrefix === 'nexgen_' && (
                              <p className="text-[10px] text-blue-600 mt-2 flex items-center">
                                  <Building2 className="w-3 h-3 mr-1" />
                                  Dies ist Ihre Hauptfirma
                              </p>
                          )}
                      </div>
                      <div className="flex justify-end space-x-2">
                          <button 
                            onClick={() => { setIsEditCompanyModalOpen(false); setEditingCompany(null); }} 
                            className="px-4 py-2.5 text-slate-500 hover:bg-slate-100 rounded-lg text-sm"
                          >
                            Abbrechen
                          </button>
                          <button 
                            onClick={() => {
                              if (newCompanyName.trim() && onEditCompany) {
                                onEditCompany(editingCompany.id, newCompanyName.trim());
                                setIsEditCompanyModalOpen(false);
                                setEditingCompany(null);
                                setNewCompanyName('');
                              }
                            }} 
                            className="px-4 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-bold hover:bg-blue-700"
                          >
                            Speichern
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {/* Global Search Modal */}
      <GlobalSearch
        invoices={invoices}
        projects={projects}
        contacts={contacts}
        offers={offers}
        orders={orders}
        loans={loans}
        tasks={tasks}
        onNavigate={onNavigate}
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
      />
    </div>
  );
};

export default Layout;
