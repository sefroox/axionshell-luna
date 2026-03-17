
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
    Search, X, FileText, FolderOpen, Users, Briefcase, 
    FileSignature, Banknote, CheckSquare, ArrowRight,
    Send, AlertTriangle, Building2, Clock
} from 'lucide-react';
import { Invoice, Project, Contact, Offer, Order, Loan, Task } from '../types';

interface GlobalSearchProps {
    invoices: Invoice[];
    projects: Project[];
    contacts: Contact[];
    offers: Offer[];
    orders: Order[];
    loans: Loan[];
    tasks: Task[];
    onNavigate: (page: string, itemId?: string) => void;
    isOpen: boolean;
    onClose: () => void;
}

interface SearchResult {
    id: string;
    type: 'invoice_in' | 'invoice_out' | 'project' | 'contact' | 'offer' | 'order' | 'loan' | 'task';
    title: string;
    subtitle: string;
    meta?: string;
    icon: React.ReactNode;
    page: string;
    color: string;
}

const GlobalSearch: React.FC<GlobalSearchProps> = ({
    invoices,
    projects,
    contacts,
    offers,
    orders,
    loans,
    tasks,
    onNavigate,
    isOpen,
    onClose
}) => {
    const [query, setQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const resultsRef = useRef<HTMLDivElement>(null);

    // Focus input when opened
    useEffect(() => {
        if (isOpen && inputRef.current) {
            inputRef.current.focus();
            setQuery('');
            setSelectedIndex(0);
        }
    }, [isOpen]);

    // Keyboard navigation
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!isOpen) return;
            
            if (e.key === 'Escape') {
                onClose();
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex(prev => Math.min(prev + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex(prev => Math.max(prev - 1, 0));
            } else if (e.key === 'Enter' && results.length > 0) {
                e.preventDefault();
                handleSelect(results[selectedIndex]);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, selectedIndex]);

    // Search logic
    const results = useMemo<SearchResult[]>(() => {
        if (query.length < 2) return [];
        
        const q = query.toLowerCase();
        const searchResults: SearchResult[] = [];

        // Search invoices (incoming)
        invoices.filter(i => i.type === 'incoming').forEach(inv => {
            if (
                inv.number?.toLowerCase().includes(q) ||
                inv.supplier?.toLowerCase().includes(q) ||
                inv.category?.toLowerCase().includes(q)
            ) {
                searchResults.push({
                    id: inv.id,
                    type: 'invoice_in',
                    title: inv.number || 'Ohne Nr.',
                    subtitle: inv.supplier || 'Unbekannter Lieferant',
                    meta: `€ ${inv.amount?.toLocaleString('de-DE')} • ${inv.status}`,
                    icon: <FileText className="w-4 h-4" />,
                    page: 'invoices',
                    color: 'text-red-600 bg-red-100'
                });
            }
        });

        // Search invoices (outgoing)
        invoices.filter(i => i.type === 'outgoing').forEach(inv => {
            if (
                inv.number?.toLowerCase().includes(q) ||
                inv.customer?.toLowerCase().includes(q)
            ) {
                searchResults.push({
                    id: inv.id,
                    type: 'invoice_out',
                    title: inv.number || 'Ohne Nr.',
                    subtitle: inv.customer || 'Unbekannter Kunde',
                    meta: `€ ${inv.amount?.toLocaleString('de-DE')} • ${inv.status}`,
                    icon: <Send className="w-4 h-4" />,
                    page: 'outgoing',
                    color: 'text-green-600 bg-green-100'
                });
            }
        });

        // Search projects
        projects.forEach(proj => {
            if (
                proj.name?.toLowerCase().includes(q) ||
                proj.number?.toLowerCase().includes(q) ||
                proj.client?.toLowerCase().includes(q)
            ) {
                searchResults.push({
                    id: proj.id,
                    type: 'project',
                    title: proj.name,
                    subtitle: proj.client || 'Kein Auftraggeber',
                    meta: `Budget: € ${proj.budgetTotal?.toLocaleString('de-DE')}`,
                    icon: <FolderOpen className="w-4 h-4" />,
                    page: 'projects',
                    color: 'text-blue-600 bg-blue-100'
                });
            }
        });

        // Search contacts
        contacts.forEach(contact => {
            if (
                contact.name?.toLowerCase().includes(q) ||
                contact.company?.toLowerCase().includes(q) ||
                contact.email?.toLowerCase().includes(q)
            ) {
                searchResults.push({
                    id: contact.id,
                    type: 'contact',
                    title: contact.name || contact.company || 'Unbenannt',
                    subtitle: contact.company || contact.email || '',
                    meta: contact.type,
                    icon: <Users className="w-4 h-4" />,
                    page: 'contacts',
                    color: 'text-purple-600 bg-purple-100'
                });
            }
        });

        // Search offers
        offers.forEach(offer => {
            if (
                offer.number?.toLowerCase().includes(q) ||
                offer.customerName?.toLowerCase().includes(q) ||
                offer.subject?.toLowerCase().includes(q)
            ) {
                searchResults.push({
                    id: offer.id,
                    type: 'offer',
                    title: offer.number || 'Ohne Nr.',
                    subtitle: offer.customerName || offer.subject || '',
                    meta: `€ ${offer.totalGross?.toLocaleString('de-DE')} • ${offer.status}`,
                    icon: <FileSignature className="w-4 h-4" />,
                    page: 'offers',
                    color: 'text-amber-600 bg-amber-100'
                });
            }
        });

        // Search orders
        orders.forEach(order => {
            if (
                order.number?.toLowerCase().includes(q) ||
                order.customerName?.toLowerCase().includes(q) ||
                order.subject?.toLowerCase().includes(q)
            ) {
                searchResults.push({
                    id: order.id,
                    type: 'order',
                    title: order.number || 'Ohne Nr.',
                    subtitle: order.customerName || order.subject || '',
                    meta: `€ ${order.totalGross?.toLocaleString('de-DE')} • ${order.status}`,
                    icon: <Briefcase className="w-4 h-4" />,
                    page: 'offers',
                    color: 'text-cyan-600 bg-cyan-100'
                });
            }
        });

        // Search loans
        loans.forEach(loan => {
            if (
                loan.name?.toLowerCase().includes(q) ||
                loan.lender?.toLowerCase().includes(q)
            ) {
                searchResults.push({
                    id: loan.id,
                    type: 'loan',
                    title: loan.name,
                    subtitle: loan.lender || '',
                    meta: `€ ${loan.principalAmount?.toLocaleString('de-DE')} • ${loan.interestRate}%`,
                    icon: <Banknote className="w-4 h-4" />,
                    page: 'loans',
                    color: 'text-emerald-600 bg-emerald-100'
                });
            }
        });

        // Search tasks
        tasks.forEach(task => {
            if (
                task.title?.toLowerCase().includes(q) ||
                task.description?.toLowerCase().includes(q)
            ) {
                searchResults.push({
                    id: task.id,
                    type: 'task',
                    title: task.title,
                    subtitle: task.description || '',
                    meta: task.completed ? 'Erledigt' : `Fällig: ${task.dueDate ? new Date(task.dueDate).toLocaleDateString('de-DE') : 'Kein Datum'}`,
                    icon: <CheckSquare className="w-4 h-4" />,
                    page: 'tasks',
                    color: 'text-slate-600 bg-slate-100'
                });
            }
        });

        return searchResults.slice(0, 20); // Limit results
    }, [query, invoices, projects, contacts, offers, orders, loans, tasks]);

    // Reset selection when results change
    useEffect(() => {
        setSelectedIndex(0);
    }, [results]);

    // Scroll selected item into view
    useEffect(() => {
        if (resultsRef.current && results.length > 0) {
            const selectedEl = resultsRef.current.children[selectedIndex] as HTMLElement;
            if (selectedEl) {
                selectedEl.scrollIntoView({ block: 'nearest' });
            }
        }
    }, [selectedIndex]);

    const handleSelect = (result: SearchResult) => {
        onNavigate(result.page, result.id);
        onClose();
    };

    const getTypeLabel = (type: SearchResult['type']) => {
        switch (type) {
            case 'invoice_in': return 'Eingangsrechnung';
            case 'invoice_out': return 'Ausgangsrechnung';
            case 'project': return 'Projekt';
            case 'contact': return 'Kontakt';
            case 'offer': return 'Angebot';
            case 'order': return 'Auftrag';
            case 'loan': return 'Darlehen';
            case 'task': return 'Aufgabe';
            default: return '';
        }
    };

    // Group results by type
    const groupedResults = useMemo(() => {
        const groups: Record<string, SearchResult[]> = {};
        results.forEach(r => {
            const label = getTypeLabel(r.type);
            if (!groups[label]) groups[label] = [];
            groups[label].push(r);
        });
        return groups;
    }, [results]);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 overflow-y-auto">
            {/* Backdrop */}
            <div 
                className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
                onClick={onClose}
            />
            
            {/* Modal */}
            <div className="relative min-h-screen flex items-start justify-center pt-16 sm:pt-24 px-4">
                <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden">
                    {/* Search Input */}
                    <div className="flex items-center border-b border-slate-200 px-4">
                        <Search className="w-5 h-5 text-slate-400" />
                        <input
                            ref={inputRef}
                            type="text"
                            placeholder="Suche in Rechnungen, Projekten, Kontakten, Angeboten..."
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            className="flex-1 px-4 py-4 text-lg outline-none placeholder-slate-400"
                        />
                        <button 
                            onClick={onClose}
                            className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Results */}
                    <div ref={resultsRef} className="max-h-[60vh] overflow-y-auto">
                        {query.length < 2 ? (
                            <div className="p-8 text-center text-slate-500">
                                <Search className="w-12 h-12 mx-auto mb-3 opacity-30" />
                                <p>Mindestens 2 Zeichen eingeben</p>
                                <p className="text-sm mt-2">
                                    Durchsucht: Rechnungen, Projekte, Kontakte, Angebote, Aufträge, Darlehen, Aufgaben
                                </p>
                            </div>
                        ) : results.length === 0 ? (
                            <div className="p-8 text-center text-slate-500">
                                <Search className="w-12 h-12 mx-auto mb-3 opacity-30" />
                                <p>Keine Ergebnisse für "{query}"</p>
                            </div>
                        ) : (
                            <div className="py-2">
                                {Object.entries(groupedResults).map(([groupName, items]) => (
                                    <div key={groupName}>
                                        <div className="px-4 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wider bg-slate-50">
                                            {groupName} ({items.length})
                                        </div>
                                        {items.map((result, idx) => {
                                            const globalIndex = results.findIndex(r => r.id === result.id && r.type === result.type);
                                            return (
                                                <button
                                                    key={`${result.type}-${result.id}`}
                                                    onClick={() => handleSelect(result)}
                                                    className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                                                        globalIndex === selectedIndex 
                                                            ? 'bg-brand-50 border-l-4 border-brand-500' 
                                                            : 'hover:bg-slate-50 border-l-4 border-transparent'
                                                    }`}
                                                >
                                                    <div className={`p-2 rounded-lg ${result.color}`}>
                                                        {result.icon}
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <div className="font-medium text-slate-900 truncate">
                                                            {result.title}
                                                        </div>
                                                        <div className="text-sm text-slate-500 truncate">
                                                            {result.subtitle}
                                                        </div>
                                                    </div>
                                                    {result.meta && (
                                                        <div className="text-xs text-slate-400 text-right whitespace-nowrap">
                                                            {result.meta}
                                                        </div>
                                                    )}
                                                    <ArrowRight className="w-4 h-4 text-slate-300" />
                                                </button>
                                            );
                                        })}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
                        <div className="flex items-center gap-4">
                            <span><kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded">↑↓</kbd> Navigieren</span>
                            <span><kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded">Enter</kbd> Öffnen</span>
                            <span><kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded">Esc</kbd> Schließen</span>
                        </div>
                        <div>{results.length} Ergebnis{results.length !== 1 ? 'se' : ''}</div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default GlobalSearch;
