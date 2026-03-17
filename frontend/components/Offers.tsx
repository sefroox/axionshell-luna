
import React, { useState, useEffect } from 'react';
import { Offer, Order, Contact, Project, InvoiceItem, OfferStatus, OrderStatus, Invoice, InvoiceStatus, CompanySettings, ServiceItem } from '../types';
import { FileSignature, Plus, Search, FileText, CheckCircle, X, Trash2, Printer, ArrowRight, User, Calculator, Briefcase, FileCheck, Edit2, List, Save, Book, AlertTriangle, Eye, Hash, RefreshCw, Layers, ChevronDown, Upload, Loader2, FolderOpen } from 'lucide-react';
import { generateOfferPDF, generateOrderPDF, createOutgoingInvoicePDFBlob, generateAndUploadOfferPDF } from '../services/pdfService';
import { uploadFileToServer, authFetch, getApiUrl } from '../services/apiService';
import { DEFAULT_OFFER_INTRO, DEFAULT_OFFER_FOOTER } from '../constants';
import { INITIAL_COMPANY_SETTINGS } from '../constants';

interface OffersProps {
    offers: Offer[];
    orders: Order[];
    invoices?: Invoice[]; // New prop for checking billing status
    contacts: Contact[];
    projects: Project[];
    companySettings?: CompanySettings;
    onUpdateCompanySettings?: (settings: CompanySettings) => void;
    serviceCatalog?: ServiceItem[];
    onUpdateServiceCatalog?: (items: ServiceItem[]) => void;
    onAddOffer: (offer: Offer) => void;
    onUpdateOffer: (offer: Offer) => void;
    onDeleteOffer?: (offerId: string) => void;
    onAddOrder: (order: Order) => void;
    onUpdateOrder: (order: Order) => void;
    onDeleteOrder?: (orderId: string) => void;
    onAddInvoice: (invoice: Invoice) => void; // Bridge to Invoice Module
    prefix?: string;  // Multi-Tenant Support
}

const Offers: React.FC<OffersProps> = ({ offers, orders, invoices = [], contacts, projects, companySettings, onUpdateCompanySettings, serviceCatalog = [], onUpdateServiceCatalog, onAddOffer, onUpdateOffer, onDeleteOffer, onAddOrder, onUpdateOrder, onDeleteOrder, onAddInvoice, prefix = 'nexgen_' }) => {
    const [activeTab, setActiveTab] = useState<'offers' | 'orders' | 'catalog'>('offers');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    
    // Details View
    const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
    
    // Catalog State
    const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
    const [editingService, setEditingService] = useState<Partial<ServiceItem>>({ taxRate: 20, unitType: 'hours' });
    const [isCatalogImportOpen, setIsCatalogImportOpen] = useState(false);
    const [catalogImportLoading, setCatalogImportLoading] = useState(false);
    const [catalogImportPreview, setCatalogImportPreview] = useState<ServiceItem[]>([]);
    const [catalogImportHistory, setCatalogImportHistory] = useState<{name: string, date: string, count: number}[]>([]);
    const [isDraggingCatalog, setIsDraggingCatalog] = useState(false);

    // Conversion Modal State
    const [offerToConvert, setOfferToConvert] = useState<Offer | null>(null);

    // Delete Modal States
    const [offerToDelete, setOfferToDelete] = useState<Offer | null>(null);
    const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);

    // Expanded offer groups (for showing sub-offers)
    const [expandedOfferGroups, setExpandedOfferGroups] = useState<Set<string>>(new Set());

    // Offer Editor State
    const [editingId, setEditingId] = useState<string | null>(null);
    const [parentOfferForNew, setParentOfferForNew] = useState<Offer | null>(null); // Für Zusatzangebot
    const [formData, setFormData] = useState<Partial<Offer>>({
        status: OfferStatus.DRAFT,
        number: '',
        items: [{ id: '1', description: '', quantity: 1, unitType: 'piece', unitPriceNet: 0, taxRate: 20, totalNet: 0, totalGross: 0 }],
        date: new Date().toISOString().split('T')[0],
        validUntil: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
        introText: DEFAULT_OFFER_INTRO,
        footerText: DEFAULT_OFFER_FOOTER
    });

    // Order Editor State
    const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
    const [orderFormData, setOrderFormData] = useState<Partial<Order>>({});

    const [selectedContactId, setSelectedContactId] = useState<string>('');
    const [selectedProjectId, setSelectedProjectId] = useState<string>('');

    // ====== NUMMERIERUNG ======
    
    // Angebot: Automatisch mit Datum + Zufallszahl (z.B. AN-20251228-847)
    const generateAutoOfferNumber = (): string => {
        const prefix = companySettings?.offerNumberPrefix || 'AN';
        const now = new Date();
        const dateStr = now.getFullYear() +
                        String(now.getMonth() + 1).padStart(2, '0') +
                        String(now.getDate()).padStart(2, '0');
        const random = Math.floor(Math.random() * 900) + 100; // 100-999
        
        return `${prefix}-${dateStr}-${random}`;
    };

    // Auftrag: Fortlaufende Nummerierung
    const generateNextOrderNumber = (): string => {
        const prefix = companySettings?.orderNumberPrefix || 'AU';
        const digits = companySettings?.orderNumberDigits || 4;
        const nextNum = companySettings?.nextOrderNumber || 1;
        const year = new Date().getFullYear();
        
        return `${prefix}-${year}-${String(nextNum).padStart(digits, '0')}`;
    };

    // Nicht mehr benötigt für Angebote
    const incrementOfferNumber = () => {
        // Angebote haben keine fortlaufende Nummerierung mehr
    };

    const incrementOrderNumber = () => {
        if (onUpdateCompanySettings && companySettings) {
            const currentNum = companySettings.nextOrderNumber || 1;
            onUpdateCompanySettings({
                ...companySettings,
                nextOrderNumber: currentNum + 1
            });
        }
    };

    const generateNextInvoiceNumber = (): string => {
        const prefix = companySettings?.invoiceNumberPrefix || 'RE';
        const digits = companySettings?.invoiceNumberDigits || 4;
        const nextNum = companySettings?.nextInvoiceNumber || 1;
        const year = new Date().getFullYear();
        
        return `${prefix}-${year}-${String(nextNum).padStart(digits, '0')}`;
    };

    const incrementInvoiceNumber = () => {
        if (onUpdateCompanySettings && companySettings) {
            const currentNum = companySettings.nextInvoiceNumber || 1;
            onUpdateCompanySettings({
                ...companySettings,
                nextInvoiceNumber: currentNum + 1
            });
        }
    };

    // --- ANGEBOTS-NUMMER GENERATOR ---
    const generateSmartNumber = () => {
        // Immer automatische Nummer generieren (Präfix + Datum + Zufall)
        return generateAutoOfferNumber();
    };

    const triggerAutoNumber = () => {
        const num = generateSmartNumber();
        if (num) {
            setFormData(prev => ({ ...prev, number: num }));
        }
    };

    // --- EFFECT: Auto-fill Contact Data ---
    useEffect(() => {
        if (selectedContactId) {
            const contact = contacts.find(c => c.id === selectedContactId);
            if (contact) {
                const cName = contact.companyName || `${contact.firstName} ${contact.lastName}`;
                const cAddr = `${contact.address}, ${contact.zip} ${contact.city}`;
                
                // If editing offer
                if (isModalOpen) {
                    setFormData(prev => {
                        // Generate number if empty
                        let nextNum = prev.number;
                        if (!nextNum) {
                             nextNum = generateSmartNumber();
                        }
                        
                        return {
                            ...prev,
                            customerName: cName,
                            customerAddress: cAddr,
                            number: nextNum
                        };
                    });
                }
                // If editing order
                if (isOrderModalOpen) {
                    setOrderFormData(prev => ({
                        ...prev,
                        customerName: cName,
                        customerAddress: cAddr
                    }));
                }
            }
        }
    }, [selectedContactId, contacts, isModalOpen, isOrderModalOpen]);

    // Auto-generate number when modal opens for new offer
    useEffect(() => {
        if (isModalOpen && !editingId && !formData.number) {
            const num = generateSmartNumber();
            if (num) setFormData(prev => ({ ...prev, number: num }));
        }
    }, [isModalOpen, editingId]);

    // --- CALCULATIONS ---
    const calculateTotals = (items: InvoiceItem[]) => {
        const net = items.reduce((sum, item) => sum + item.totalNet, 0);
        const tax = items.reduce((sum, item) => sum + (item.totalGross - item.totalNet), 0);
        const gross = net + tax;
        return { net, tax, gross };
    };

    // Calculate billing progress for an offer
    const getOfferBillingStatus = (offerId: string, offerTotalNet: number) => {
        if (!offerTotalNet) return { billed: 0, percent: 0, invoices: [], exceeded: false };
        
        const linkedInvoices = invoices.filter(inv => inv.offerId === offerId);
        const billedNet = linkedInvoices.reduce((sum, inv) => sum + (inv.netAmount || 0), 0);
        const exceeded = billedNet > offerTotalNet + 0.01;
        
        return {
            billed: billedNet,
            percent: Math.round((billedNet / offerTotalNet) * 100),
            invoices: linkedInvoices,
            exceeded
        };
    };

    // ========== GRUPPIERTE ANGEBOTE (Haupt + Zusatzangebote) ==========
    
    // Nur Hauptangebote (ohne parentOfferId)
    const getMainOffers = () => offers.filter(o => !o.parentOfferId);
    
    // Zusatzangebote zu einem Hauptangebot
    const getSubOffers = (mainOfferId: string) => offers.filter(o => o.parentOfferId === mainOfferId);
    
    // Alle verknüpften Angebote (Haupt + Zusätze)
    const getOfferGroup = (mainOfferId: string) => {
        const main = offers.find(o => o.id === mainOfferId);
        const subs = getSubOffers(mainOfferId);
        return main ? [main, ...subs] : subs;
    };
    
    // Gesamtsumme einer Angebotsgruppe
    const getGroupTotals = (mainOfferId: string) => {
        const group = getOfferGroup(mainOfferId);
        return {
            net: group.reduce((sum, o) => sum + (o.netAmount || 0), 0),
            tax: group.reduce((sum, o) => sum + (o.taxAmount || 0), 0),
            gross: group.reduce((sum, o) => sum + (o.grossAmount || 0), 0),
            count: group.length
        };
    };
    
    // Billing Status für ganze Gruppe
    const getGroupBillingStatus = (mainOfferId: string) => {
        const group = getOfferGroup(mainOfferId);
        const totalNet = group.reduce((sum, o) => sum + (o.netAmount || 0), 0);
        const linkedInvoices = invoices.filter(inv => group.some(o => o.id === inv.offerId));
        const billedNet = linkedInvoices.reduce((sum, inv) => sum + (inv.netAmount || 0), 0);
        const exceeded = billedNet > totalNet + 0.01;
        
        return {
            billed: billedNet,
            percent: totalNet > 0 ? Math.round((billedNet / totalNet) * 100) : 0,
            invoices: linkedInvoices,
            exceeded
        };
    };
    
    // Toggle expanded state für Angebotsgruppe
    const toggleOfferGroup = (offerId: string) => {
        setExpandedOfferGroups(prev => {
            const next = new Set(prev);
            if (next.has(offerId)) {
                next.delete(offerId);
            } else {
                next.add(offerId);
            }
            return next;
        });
    };
    
    // Zusatzangebot erstellen
    const handleCreateSubOffer = (parentOffer: Offer) => {
        setParentOfferForNew(parentOffer);
        setFormData({
            status: OfferStatus.DRAFT,
            number: generateAutoOfferNumber(),
            customerName: parentOffer.customerName,
            customerAddress: parentOffer.customerAddress,
            contactId: parentOffer.contactId,
            projectId: parentOffer.projectId,
            parentOfferId: parentOffer.id,
            items: [{ id: '1', description: '', quantity: 1, unitType: 'piece', unitPriceNet: 0, taxRate: 20, totalNet: 0, totalGross: 0 }],
            date: new Date().toISOString().split('T')[0],
            validUntil: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
            introText: DEFAULT_OFFER_INTRO,
            footerText: DEFAULT_OFFER_FOOTER
        });
        setSelectedContactId(parentOffer.contactId || '');
        setSelectedProjectId(parentOffer.projectId || '');
        setEditingId(null);
        setIsModalOpen(true);
    };

    // --- SERVICE CATALOG HANDLERS ---
    const handleSaveService = () => {
        if (!editingService.title || !editingService.unitPrice) return;
        
        const newItem: ServiceItem = {
            id: editingService.id || `s-${Date.now()}`,
            title: editingService.title,
            description: editingService.description,
            unitPrice: Number(editingService.unitPrice),
            unitType: editingService.unitType || 'hours',
            taxRate: editingService.taxRate || 20
        };

        if (editingService.id) {
            onUpdateServiceCatalog?.(serviceCatalog.map(s => s.id === newItem.id ? newItem : s));
        } else {
            onUpdateServiceCatalog?.([...serviceCatalog, newItem]);
        }
        setIsServiceModalOpen(false);
        setEditingService({ taxRate: 20, unitType: 'hours' });
    };

    const handleDeleteService = (id: string) => {
        if (confirm("Leistung wirklich löschen?")) {
            onUpdateServiceCatalog?.(serviceCatalog.filter(s => s.id !== id));
        }
    };

    // --- KATALOG IMPORT ---
    const handleCatalogFileImport = async (file: File) => {
        setCatalogImportLoading(true);
        setCatalogImportPreview([]);
        try {
            const text = await file.text();
            const items: ServiceItem[] = [];
            const ext = file.name.split('.').pop()?.toLowerCase();
            
            // Parse CSV/TXT
            if (ext === 'csv' || ext === 'txt') {
                const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
                // Detect separator
                const sep = lines[0]?.includes(';') ? ';' : lines[0]?.includes('\t') ? '\t' : ',';
                const headers = lines[0]?.split(sep).map(h => h.replace(/"/g, '').trim().toLowerCase()) || [];
                
                // Map column names flexibly
                const findCol = (names: string[]) => headers.findIndex(h => names.some(n => h.includes(n)));
                const titleIdx = findCol(['bezeichnung', 'title', 'leistung', 'position', 'beschreibung', 'name', 'artikel', 'text', 'pos']);
                const descIdx = findCol(['beschreibung', 'description', 'details', 'kommentar', 'anmerkung', 'langtext']);
                const priceIdx = findCol(['preis', 'price', 'ep', 'einzelpreis', 'unit_price', 'unitprice', 'betrag', 'vk']);
                const unitIdx = findCol(['einheit', 'unit', 'me', 'mengeneinheit', 'eh']);
                const taxIdx = findCol(['ust', 'mwst', 'tax', 'steuer', 'steuersatz']);
                
                for (let i = 1; i < lines.length; i++) {
                    const cols = lines[i].split(sep).map(c => c.replace(/"/g, '').trim());
                    const title = titleIdx >= 0 ? cols[titleIdx] : cols[0];
                    if (!title) continue;
                    
                    const priceStr = priceIdx >= 0 ? cols[priceIdx] : (cols[1] || '0');
                    const price = parseFloat(priceStr.replace(/[€\s]/g, '').replace(',', '.')) || 0;
                    
                    const unitRaw = unitIdx >= 0 ? (cols[unitIdx] || '').toLowerCase() : '';
                    let unitType: ServiceItem['unitType'] = 'piece';
                    if (unitRaw.includes('std') || unitRaw.includes('hour') || unitRaw.includes('h')) unitType = 'hours';
                    else if (unitRaw.includes('tag') || unitRaw.includes('day')) unitType = 'days';
                    else if (unitRaw.includes('m²') || unitRaw.includes('m2') || unitRaw.includes('qm')) unitType = 'm2';
                    else if (unitRaw.includes('m³') || unitRaw.includes('m3')) unitType = 'm3';
                    else if (unitRaw.includes('lfm') || unitRaw.includes('lm')) unitType = 'lfm';
                    else if (unitRaw.includes('pau') || unitRaw.includes('flat')) unitType = 'flat';
                    
                    const taxStr = taxIdx >= 0 ? cols[taxIdx] : '';
                    const taxRate = taxStr.includes('10') ? 10 : 20;
                    
                    items.push({
                        id: `imp-${Date.now()}-${i}`,
                        title,
                        description: descIdx >= 0 && descIdx !== titleIdx ? cols[descIdx] || '' : '',
                        unitPrice: price,
                        unitType,
                        taxRate
                    });
                }
            }
            
            // Parse XLSX via backend
            if (ext === 'xlsx' || ext === 'xls') {
                const formData = new FormData();
                formData.append('file', file);
                const resp = await authFetch(`${getApiUrl()}/api/catalog/parse`, { method: 'POST', body: formData });
                if (resp.ok) {
                    const data = await resp.json();
                    items.push(...(data.items || []));
                }
            }
            
            setCatalogImportPreview(items);
        } catch (err) {
            console.error('Import error:', err);
            alert('Import fehlgeschlagen: ' + (err as Error).message);
        } finally {
            setCatalogImportLoading(false);
        }
    };

    const confirmCatalogImport = (items: ServiceItem[]) => {
        const merged = [...serviceCatalog, ...items];
        onUpdateServiceCatalog?.(merged);
        setCatalogImportHistory(prev => [...prev, { name: `Import ${new Date().toLocaleDateString('de-DE')}`, date: new Date().toISOString(), count: items.length }]);
        setCatalogImportPreview([]);
        setIsCatalogImportOpen(false);
    };

    // --- OFFER HANDLERS ---

    const handleAddItem = () => {
        const currentItems = isOrderModalOpen ? orderFormData.items : formData.items;
        const newItems = [...(currentItems || []), { 
            id: Date.now().toString(), 
            description: '', 
            quantity: 1, 
            unitType: 'piece' as const, 
            unitPriceNet: 0, 
            taxRate: 20 as const, 
            totalNet: 0, 
            totalGross: 0 
        }];
        
        if (isOrderModalOpen) setOrderFormData({ ...orderFormData, items: newItems });
        else setFormData({ ...formData, items: newItems });
    };

    const handleUpdateItem = (id: string, field: keyof InvoiceItem, value: any) => {
        const isOrder = isOrderModalOpen;
        const currentItems = isOrder ? orderFormData.items : formData.items;
        
        const newItems = currentItems?.map(item => {
            if (item.id === id) {
                const updated = { ...item, [field]: value };
                
                // Autocomplete Logic
                if (field === 'description') {
                    const matchedService = serviceCatalog.find(s => s.title === value);
                    if (matchedService) {
                        updated.unitPriceNet = matchedService.unitPrice;
                        updated.unitType = matchedService.unitType;
                        updated.taxRate = matchedService.taxRate;
                        if (matchedService.description) updated.notes = matchedService.description;
                    }
                }

                updated.totalNet = updated.quantity * updated.unitPriceNet;
                updated.totalGross = updated.totalNet * (1 + updated.taxRate / 100);
                return updated;
            }
            return item;
        }) || [];
        
        if (isOrder) setOrderFormData({ ...orderFormData, items: newItems });
        else setFormData({ ...formData, items: newItems });
    };

    const handleRemoveItem = (id: string) => {
        const isOrder = isOrderModalOpen;
        const currentItems = isOrder ? orderFormData.items : formData.items;
        if ((currentItems || []).length > 1) {
            const newItems = currentItems?.filter(i => i.id !== id);
            if (isOrder) setOrderFormData({ ...orderFormData, items: newItems });
            else setFormData({ ...formData, items: newItems });
        }
    };

    const handleSave = async () => {
        if (!formData.customerName || !formData.items || formData.items.length === 0) return alert("Bitte Kunde und Positionen angeben.");
        
        const { net, tax, gross } = calculateTotals(formData.items);
        
        // Final fallback if number is still empty
        const finalNumber = formData.number || generateSmartNumber(formData.customerName, formData.date!) || `AN-${Date.now()}`;

        // Bei Zusatzangebot: Kundendaten vom Hauptangebot übernehmen
        const parentOffer = formData.parentOfferId ? offers.find(o => o.id === formData.parentOfferId) : parentOfferForNew;
        const customerName = parentOffer ? parentOffer.customerName : formData.customerName;
        const customerAddress = parentOffer ? parentOffer.customerAddress : formData.customerAddress || '';
        const contactId = parentOffer ? parentOffer.contactId : selectedContactId;
        const projectId = parentOffer ? parentOffer.projectId : selectedProjectId;

        const offerData: Offer = {
            id: editingId || `off-${Date.now()}`,
            number: finalNumber,
            date: formData.date!,
            validUntil: formData.validUntil!,
            customerName: customerName,
            customerAddress: customerAddress,
            contactId: contactId,
            projectId: projectId,
            status: formData.status || OfferStatus.DRAFT,
            items: formData.items,
            netAmount: net,
            taxAmount: tax,
            grossAmount: gross,
            notes: formData.notes,
            introText: formData.introText,
            footerText: formData.footerText,
            createdBy: 'System',
            parentOfferId: formData.parentOfferId || parentOfferForNew?.id  // Für Zusatzangebote
        };

        // Auto-generate and upload PDF
        const settings = companySettings || INITIAL_COMPANY_SETTINGS;
        try {
            console.log('📄 Generiere Angebots-PDF automatisch...');
            const fileUrl = await generateAndUploadOfferPDF(offerData, settings, prefix);
            if (fileUrl) {
                offerData.fileUrl = fileUrl;
                console.log('✅ PDF gespeichert:', fileUrl);
            }
        } catch (err) {
            console.error('PDF-Generierung Fehler:', err);
            // Weiter speichern auch ohne PDF
        }

        if (editingId) {
            onUpdateOffer(offerData);
        } else {
            onAddOffer(offerData);
            incrementOfferNumber(); // Fortlaufende Nummer hochzählen
        }
        setIsModalOpen(false);
        resetForm();
    };

    // --- ORDER EDIT HANDLERS ---
    const handleSaveOrder = () => {
        if (!orderFormData.customerName || !orderFormData.items || orderFormData.items.length === 0) return;
        const { net, tax, gross } = calculateTotals(orderFormData.items);

        const orderData: Order = {
            id: editingOrderId!,
            number: orderFormData.number!,
            offerId: orderFormData.offerId,
            date: orderFormData.date!,
            deliveryDate: orderFormData.deliveryDate,
            contactId: selectedContactId, // updated from state
            customerName: orderFormData.customerName,
            customerAddress: orderFormData.customerAddress || '',
            projectId: selectedProjectId, // updated from state
            status: orderFormData.status || OrderStatus.PENDING,
            items: orderFormData.items,
            netAmount: net,
            taxAmount: tax,
            grossAmount: gross,
            notes: orderFormData.notes,
            createdBy: orderFormData.createdBy || 'System'
        };

        onUpdateOrder(orderData);
        setIsOrderModalOpen(false);
        setEditingOrderId(null);
        setOrderFormData({});
    };

    const openEditOrder = (order: Order) => {
        setEditingOrderId(order.id);
        setOrderFormData(order);
        setSelectedContactId(order.contactId || '');
        setSelectedProjectId(order.projectId || '');
        setIsOrderModalOpen(true);
    };

    const resetForm = () => {
        setEditingId(null);
        setParentOfferForNew(null);
        setSelectedContactId('');
        setSelectedProjectId('');
        setFormData({
            status: OfferStatus.DRAFT,
            number: '',
            items: [{ id: '1', description: '', quantity: 1, unitType: 'piece', unitPriceNet: 0, taxRate: 20, totalNet: 0, totalGross: 0 }],
            date: new Date().toISOString().split('T')[0],
            validUntil: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
            introText: DEFAULT_OFFER_INTRO,
            footerText: DEFAULT_OFFER_FOOTER
        });
    };

    const openEdit = (offer: Offer) => {
        setEditingId(offer.id);
        setParentOfferForNew(offer.parentOfferId ? offers.find(o => o.id === offer.parentOfferId) || null : null);
        setSelectedContactId(offer.contactId || '');
        setSelectedProjectId(offer.projectId || '');
        setFormData(offer);
        setIsModalOpen(true);
    };

    // --- CONVERSION LOGIC ---

    const requestConversion = (offer: Offer) => {
        setOfferToConvert(offer);
    };

    const confirmConversion = () => {
        if (!offerToConvert) return;

        // Immer nur das einzelne Angebot konvertieren (kein Gruppen-Modus mehr)
        if (offerToConvert.status === OfferStatus.CONVERTED || offerToConvert.status === OfferStatus.COMPLETED) {
            setOfferToConvert(null);
            return;
        }
        
        const order: Order = {
            id: `ord-${Date.now()}`,
            number: generateNextOrderNumber(),
            offerId: offerToConvert.id,
            date: new Date().toISOString().split('T')[0],
            contactId: offerToConvert.contactId,
            customerName: offerToConvert.customerName,
            customerAddress: offerToConvert.customerAddress,
            projectId: offerToConvert.projectId,
            status: OrderStatus.PENDING,
            items: offerToConvert.items || [],
            netAmount: offerToConvert.netAmount || offerToConvert.totalNet || 0,
            taxAmount: offerToConvert.taxAmount || 0,
            grossAmount: offerToConvert.grossAmount || offerToConvert.totalGross || 0,
            createdBy: 'System'
        };
        
        onAddOrder(order);
        incrementOrderNumber();
        onUpdateOffer({ ...offerToConvert, status: OfferStatus.CONVERTED });
        
        setOfferToConvert(null);
        setActiveTab('orders');
    };

    // Delete Handlers
    const confirmDeleteOffer = () => {
        if (offerToDelete && onDeleteOffer) {
            onDeleteOffer(offerToDelete.id);
        }
        setOfferToDelete(null);
    };

    const confirmDeleteOrder = () => {
        if (orderToDelete && onDeleteOrder) {
            onDeleteOrder(orderToDelete.id);
        }
        setOrderToDelete(null);
    };

    const convertOrderToInvoice = async (order: Order) => {
        if (confirm(`Auftrag ${order.number} abrechnen und Rechnung erstellen?`)) {
            const invoice: Invoice = {
                id: `ar-${Date.now()}`,
                type: 'outgoing',
                number: generateNextInvoiceNumber(),
                customer: order.customerName,
                contactId: order.contactId,
                customerAddress: order.customerAddress,
                amount: order.grossAmount,
                netAmount: order.netAmount,
                taxAmount: order.taxAmount,
                items: order.items,
                date: new Date().toISOString().split('T')[0],
                dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
                status: InvoiceStatus.DRAFT, // Start as draft for checking
                projectId: order.projectId,
                category: 'Bauleistung',
                createdBy: 'Auftragswesen',
                offerId: order.offerId // Link back to original offer
            };

            // Generate PDF Blob for the invoice immediately
            if (companySettings) {
                const blob = await createOutgoingInvoicePDFBlob(invoice, companySettings);
                if (blob) {
                    const file = new File([blob], `Rechnung_${invoice.number}.pdf`, { type: 'application/pdf' });
                    try {
                        const result = await uploadFileToServer(file, 'ausgangsrechnungen', undefined, prefix);
                        invoice.fileUrl = result.fileUrl || result.url;
                    } catch (e) {
                        console.error("PDF Auto-Generation failed", e);
                    }
                }
            }

            onAddInvoice(invoice);
            incrementInvoiceNumber(); // Fortlaufende Nummer hochzählen
            onUpdateOrder({ ...order, status: OrderStatus.BILLED });
            alert("Rechnungsentwurf erstellt (siehe Ausgangsrechnungen)!");
        }
    };

    // --- RENDER HELPERS ---

    // Suche: Finde alle Angebote die matchen (inkl. Zusätze)
    const searchMatches = (offer: Offer) => 
        (offer.customerName || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
        (offer.number || '').toLowerCase().includes(searchTerm.toLowerCase());
    
    // Hauptangebote filtern - zeige auch Hauptangebot wenn ein Zusatz matcht
    const filteredMainOffers = offers
        .filter(o => !o.parentOfferId) // Nur Hauptangebote
        .filter(main => {
            // Haupt matcht direkt
            if (searchMatches(main)) return true;
            // Oder ein Zusatz matcht
            const subs = offers.filter(sub => sub.parentOfferId === main.id);
            return subs.some(searchMatches);
        });
    
    // Für Abwärtskompatibilität
    const filteredOffers = filteredMainOffers;
    const filteredOrders = orders.filter(o => (o.customerName || '').toLowerCase().includes(searchTerm.toLowerCase()) || (o.number || '').toLowerCase().includes(searchTerm.toLowerCase()));

    // --- ZUSATZANGEBOTE HELPER ---
    
    // Holt alle Zusatzangebote zu einem Hauptangebot
    const getChildOffers = (parentId: string) => {
        return offers.filter(o => o.parentOfferId === parentId);
    };
    
    // Prüft ob ein Angebot ein Hauptangebot ist (hat Kinder oder ist kein Zusatz)
    const isMainOffer = (offer: Offer) => {
        return !offer.parentOfferId;
    };
    
    // Berechnet Gesamtsumme eines Angebots inkl. aller Zusatzangebote
    const getOfferGroupTotal = (offer: Offer) => {
        if (offer.parentOfferId) return null; // Nur für Hauptangebote
        const children = getChildOffers(offer.id);
        return {
            netAmount: (offer.netAmount || offer.totalNet || 0) + children.reduce((sum, c) => sum + (c.netAmount || c.totalNet || 0), 0),
            grossAmount: (offer.grossAmount || offer.totalGross || 0) + children.reduce((sum, c) => sum + (c.grossAmount || c.totalGross || 0), 0),
            taxAmount: (offer.taxAmount || 0) + children.reduce((sum, c) => sum + (c.taxAmount || 0), 0),
            count: children.length
        };
    };
    
    // Gruppierte Angebote: Nur Hauptangebote anzeigen (keine Zusätze auf oberster Ebene)
    const mainOffers = filteredOffers.filter(o => isMainOffer(o));
    
    // State für aufgeklappte Angebote
    const [expandedOffers, setExpandedOffers] = useState<Set<string>>(new Set());
    
    const toggleOfferExpanded = (offerId: string) => {
        setExpandedOffers(prev => {
            const next = new Set(prev);
            if (next.has(offerId)) {
                next.delete(offerId);
            } else {
                next.add(offerId);
            }
            return next;
        });
    };

    const statusColor = (status: string) => {
        switch(status) {
            case OfferStatus.COMPLETED: return 'bg-green-100 text-green-700';
            case OfferStatus.PARTIAL: return 'bg-yellow-100 text-yellow-700';
            case OfferStatus.EXCEEDED: return 'bg-red-100 text-red-700';
            case OfferStatus.ACCEPTED: case OrderStatus.COMPLETED: return 'bg-green-100 text-green-700';
            case OfferStatus.CONVERTED: case OrderStatus.BILLED: return 'bg-blue-100 text-blue-700';
            case OfferStatus.REJECTED: case OrderStatus.CANCELLED: return 'bg-red-100 text-red-700';
            case OfferStatus.SENT: case OrderStatus.IN_PROGRESS: return 'bg-orange-100 text-orange-700';
            default: return 'bg-slate-100 text-slate-700';
        }
    };

    // --- DETAIL VIEW RENDERER ---
    const renderOfferDetails = () => {
        if (!selectedOffer) return null;
        const billingStats = getOfferBillingStatus(selectedOffer.id, selectedOffer.netAmount || selectedOffer.totalNet || 0);

        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
                <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
                    <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                        <h3 className="font-bold text-slate-800">Angebot {selectedOffer.number || 'Entwurf'}</h3>
                        <button onClick={() => setSelectedOffer(null)}><X className="w-5 h-5 text-slate-400" /></button>
                    </div>
                    <div className="p-6 overflow-y-auto">
                        <div className="grid grid-cols-2 gap-4 mb-6">
                            <div>
                                <p className="text-xs text-slate-500">Kunde</p>
                                <p className="font-bold">{selectedOffer.customerName || 'Kein Kunde'}</p>
                            </div>
                            <div>
                                <p className="text-xs text-slate-500">Netto Gesamt</p>
                                <p className="font-bold">€ {(selectedOffer.netAmount || selectedOffer.totalNet || 0).toFixed(2)}</p>
                            </div>
                        </div>

                        {/* Billing Status */}
                        <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mb-6">
                            <h4 className="font-bold text-sm text-slate-800 mb-3">Abrechnungsstatus</h4>
                            <div className="flex items-center justify-between text-xs mb-1">
                                <span>Bereits abgerechnet (Netto): € {billingStats.billed.toFixed(2)}</span>
                                <span>{billingStats.percent}%</span>
                            </div>
                            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mb-4">
                                <div className="bg-green-500 h-full transition-all" style={{ width: `${billingStats.percent}%` }}></div>
                            </div>
                            
                            <h5 className="font-bold text-xs text-slate-500 uppercase mb-2">Zugehörige Rechnungen</h5>
                            {billingStats.invoices.length === 0 ? (
                                <p className="text-xs text-slate-400 italic">Noch keine Rechnungen erstellt.</p>
                            ) : (
                                <div className="space-y-2">
                                    {billingStats.invoices.map(inv => (
                                        <div key={inv.id} className="flex justify-between items-center text-xs bg-white p-2 rounded border border-slate-100">
                                            <span className="font-mono text-slate-700">{inv.number}</span>
                                            <span className="text-slate-500">{inv.date}</span>
                                            <span className="font-bold">€ {(inv.netAmount || 0).toFixed(2)} (Netto)</span>
                                            <span className={`px-2 py-0.5 rounded ${inv.status===InvoiceStatus.PAID?'bg-green-100 text-green-700':'bg-slate-100 text-slate-600'}`}>{inv.status}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Items Preview */}
                        <h4 className="font-bold text-sm text-slate-800 mb-2">Positionen</h4>
                        <table className="w-full text-xs text-left mb-4">
                            <thead>
                                <tr className="border-b"><th className="pb-1">Bez.</th><th className="pb-1 text-right">Menge</th><th className="pb-1 text-right">Summe</th></tr>
                            </thead>
                            <tbody>
                                {(selectedOffer.items || []).length === 0 ? (
                                    <tr><td colSpan={3} className="py-2 text-center text-slate-400 italic">Keine Positionen</td></tr>
                                ) : (
                                    (selectedOffer.items || []).map((item, i) => (
                                        <tr key={i} className="border-b border-slate-50">
                                            <td className="py-1">{item.description || 'Position'}</td>
                                            <td className="py-1 text-right">{item.quantity || 1} {item.unitType || 'Stk'}</td>
                                            <td className="py-1 text-right">€ {(item.totalNet || 0).toFixed(2)}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                    <div className="bg-slate-50 p-4 border-t flex justify-end">
                        <button onClick={() => setSelectedOffer(null)} className="px-4 py-2 bg-white border border-slate-300 rounded text-sm hover:bg-slate-100">Schließen</button>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="space-y-6 animate-fade-in">
            {renderOfferDetails()}

            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Angebote & Aufträge</h1>
                    <p className="text-sm text-slate-500">Verwaltung von der Kalkulation bis zur Abrechnung</p>
                </div>
                <button onClick={() => { resetForm(); setIsModalOpen(true); }} className="bg-brand-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-700 shadow-sm flex items-center">
                    <Plus className="w-4 h-4 mr-2" /> Neues Angebot
                </button>
            </div>

            {/* TABS */}
            <div className="flex bg-white rounded-lg border border-slate-200 p-1 w-fit">
                <button onClick={() => setActiveTab('offers')} className={`px-4 py-2 text-sm font-medium rounded-md transition-all flex items-center ${activeTab === 'offers' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-50'}`}>
                    <FileSignature className="w-4 h-4 mr-2" /> Angebote
                </button>
                <button onClick={() => setActiveTab('orders')} className={`px-4 py-2 text-sm font-medium rounded-md transition-all flex items-center ${activeTab === 'orders' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-50'}`}>
                    <Briefcase className="w-4 h-4 mr-2" /> Aufträge
                </button>
                <button onClick={() => setActiveTab('catalog')} className={`px-4 py-2 text-sm font-medium rounded-md transition-all flex items-center ${activeTab === 'catalog' ? 'bg-slate-800 text-white shadow' : 'text-slate-600 hover:bg-slate-50'}`}>
                    <Book className="w-4 h-4 mr-2" /> Katalog
                </button>
            </div>

            {/* SEARCH */}
            {activeTab !== 'catalog' && (
                <div className="relative">
                    <Search className="absolute left-3 top-2.5 text-slate-400 w-4 h-4" />
                    <input 
                        type="text" 
                        placeholder="Suche nach Kunde oder Nummer..." 
                        className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:ring-brand-500 focus:border-brand-500"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
            )}

            {/* OFFERS LIST */}
            {activeTab === 'offers' && (
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                    {/* Mobile Cards */}
                    <div className="md:hidden divide-y divide-slate-100">
                        {filteredOffers.length === 0 ? (
                            <div className="py-8 text-center text-slate-400">Keine Angebote gefunden.</div>
                        ) : (
                            filteredOffers.map(offer => {
                                const subOffers = getSubOffers(offer.id);
                                const hasSubOffers = subOffers.length > 0;
                                const groupTotals = hasSubOffers ? getGroupTotals(offer.id) : null;
                                const billing = hasSubOffers 
                                    ? getGroupBillingStatus(offer.id) 
                                    : getOfferBillingStatus(offer.id, offer.netAmount || offer.totalNet || 0);
                                const isExpanded = expandedOfferGroups.has(offer.id);
                                
                                return (
                                    <div key={offer.id}>
                                        <div className={`p-4 ${hasSubOffers ? 'bg-slate-50/50' : ''}`}>
                                            <div className="flex justify-between items-start mb-2">
                                                <div className="flex items-center gap-2">
                                                    {hasSubOffers && (
                                                        <button 
                                                            onClick={(e) => { e.stopPropagation(); toggleOfferGroup(offer.id); }} 
                                                            className="p-1 hover:bg-slate-200 rounded"
                                                        >
                                                            <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                                        </button>
                                                    )}
                                                    <span className={`px-2 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${statusColor(offer.status)}`}>
                                                        {offer.status === OfferStatus.EXCEEDED && <span className="text-red-600 font-bold">!</span>}
                                                        {offer.status || 'Entwurf'}
                                                    </span>
                                                </div>
                                                <span className="font-bold text-lg">
                                                    € {hasSubOffers ? groupTotals!.gross.toFixed(2) : (offer.grossAmount || offer.totalGross || 0).toFixed(2)}
                                                </span>
                                            </div>
                                            <div onClick={() => setSelectedOffer(offer)} className="active:bg-slate-100 -mx-4 px-4 py-2">
                                                <p className="font-medium text-slate-900">{offer.customerName || 'Kein Kunde'}</p>
                                                <p className="text-xs text-slate-500 font-mono">
                                                    {offer.number || 'Entwurf'}
                                                    {hasSubOffers && <span className="ml-1 text-slate-400">(+{subOffers.length} Zusatz)</span>}
                                                </p>
                                            </div>
                                            <div className="flex justify-between items-center mt-3 pt-3 border-t border-slate-100">
                                                <span className="text-xs text-slate-400">{offer.date}</span>
                                                <div className="flex items-center gap-2">
                                                    <button 
                                                        onClick={(e) => { e.stopPropagation(); handleCreateSubOffer(offer); }} 
                                                        className="p-1.5 text-slate-400 hover:text-brand-600"
                                                        title="Zusatzangebot"
                                                    >
                                                        <Layers className="w-4 h-4" />
                                                    </button>
                                                    <div className="w-16 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                                                        <div className={`h-full ${billing.exceeded ? 'bg-red-500' : billing.percent >= 100 ? 'bg-green-500' : 'bg-yellow-500'}`} style={{ width: `${Math.min(100, billing.percent)}%` }}></div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                        
                                        {/* Zusatzangebote (mobile) */}
                                        {isExpanded && subOffers.map(sub => (
                                            <div key={sub.id} className="p-3 pl-10 bg-blue-50/50 border-l-2 border-blue-200" onClick={() => setSelectedOffer(sub)}>
                                                <div className="flex justify-between items-center">
                                                    <div>
                                                        <p className="text-xs text-slate-500 font-mono">└ {sub.number}</p>
                                                        <span className={`px-1.5 py-0.5 rounded text-xs ${statusColor(sub.status)}`}>{sub.status || 'Entwurf'}</span>
                                                    </div>
                                                    <span className="text-sm font-medium">€ {(sub.grossAmount || sub.totalGross || 0).toFixed(2)}</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                );
                            })
                        )}
                    </div>
                    
                    {/* Desktop Table */}
                    <div className="hidden md:block table-wrapper">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                            <tr>
                                <th className="py-4 px-6">Nr.</th>
                                <th className="py-4 px-6">Kunde</th>
                                <th className="py-4 px-6">Datum</th>
                                <th className="py-4 px-6 text-right">Summe</th>
                                <th className="py-4 px-6 w-32">Abrechnung</th>
                                <th className="py-4 px-6">Status</th>
                                <th className="py-4 px-6 text-right">Aktionen</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredOffers.length === 0 ? (
                                <tr><td colSpan={7} className="py-8 text-center text-slate-400">Keine Angebote gefunden.</td></tr>
                            ) : (
                                filteredOffers.map(offer => {
                                    const subOffers = getSubOffers(offer.id);
                                    const hasSubOffers = subOffers.length > 0;
                                    const groupTotals = hasSubOffers ? getGroupTotals(offer.id) : null;
                                    const billing = hasSubOffers 
                                        ? getGroupBillingStatus(offer.id) 
                                        : getOfferBillingStatus(offer.id, offer.netAmount || offer.totalNet || 0);
                                    const isExpanded = expandedOfferGroups.has(offer.id);
                                    
                                    return (
                                    <React.Fragment key={offer.id}>
                                    {/* Hauptangebot */}
                                    <tr className={`border-b border-slate-100 hover:bg-slate-50 ${hasSubOffers ? 'bg-slate-50/50' : ''}`}>
                                        <td className="py-4 px-6 font-mono text-slate-600">
                                            <div className="flex items-center gap-2">
                                                {hasSubOffers ? (
                                                    <>
                                                        <button 
                                                            onClick={() => toggleOfferGroup(offer.id)} 
                                                            className="p-1 hover:bg-slate-200 rounded"
                                                        >
                                                            <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                                        </button>
                                                        <span className="cursor-pointer hover:text-brand-600 text-brand-700 font-semibold" onClick={() => toggleOfferGroup(offer.id)}>
                                                            Alle Angebote <span className="text-xs text-slate-400 font-normal">({1 + subOffers.length})</span>
                                                        </span>
                                                    </>
                                                ) : (
                                                    <span className="cursor-pointer hover:text-brand-600" onClick={() => setSelectedOffer(offer)}>
                                                        {offer.number || 'Entwurf'}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-4 px-6 font-medium text-slate-900">
                                            {offer.customerName || 'Kein Kunde'}
                                            {hasSubOffers && offer.projectId && projects.find(p => p.id === offer.projectId) && (
                                                <span className="block text-xs text-slate-400 font-normal">{projects.find(p => p.id === offer.projectId)?.name}</span>
                                            )}
                                        </td>
                                        <td className="py-4 px-6 text-slate-500">{offer.date}</td>
                                        <td className="py-4 px-6 text-right font-bold">
                                            {hasSubOffers ? (
                                                <span title={`Haupt: €${(offer.grossAmount || offer.totalGross || 0).toFixed(2)} + ${subOffers.length} Zusatz`}>
                                                    € {groupTotals!.gross.toFixed(2)}
                                                </span>
                                            ) : (
                                                `€ ${(offer.grossAmount || offer.totalGross || 0).toFixed(2)}`
                                            )}
                                        </td>
                                        <td className="py-4 px-6">
                                            <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden" title={`${billing.percent}% abgerechnet${billing.exceeded ? ' (ÜBERSCHRITTEN!)' : ''}`}>
                                                <div className={`h-full ${billing.exceeded ? 'bg-red-500' : billing.percent >= 100 ? 'bg-green-500' : 'bg-yellow-500'}`} style={{ width: `${Math.min(100, billing.percent)}%` }}></div>
                                            </div>
                                        </td>
                                        <td className="py-4 px-6">
                                            {hasSubOffers ? (
                                                <span className="text-xs text-slate-400 italic">Einzeln</span>
                                            ) : (
                                                <span className={`px-2 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${statusColor(offer.status)}`}>
                                                    {offer.status === OfferStatus.EXCEEDED && <span className="text-red-600 font-bold">!</span>}
                                                    {offer.status || 'Entwurf'}
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-4 px-6 text-right flex justify-end space-x-2">
                                            <button onClick={() => handleCreateSubOffer(offer)} className="p-2 text-slate-400 hover:text-brand-600 rounded bg-slate-50 border border-slate-200" title="Zusatzangebot erstellen">
                                                <Layers className="w-4 h-4" />
                                            </button>
                                            {!hasSubOffers && (
                                            <>
                                            <button onClick={() => setSelectedOffer(offer)} className="p-2 text-slate-400 hover:text-brand-600 rounded bg-slate-50 border border-slate-200" title="Details / Abrechnungen">
                                                <Eye className="w-4 h-4" />
                                            </button>
                                            {companySettings && (
                                                <button onClick={() => generateOfferPDF(offer, companySettings)} className="p-2 text-slate-400 hover:text-slate-600 rounded bg-slate-50 border border-slate-200" title="PDF">
                                                    <Printer className="w-4 h-4" />
                                                </button>
                                            )}
                                            <button onClick={() => openEdit(offer)} className="p-2 text-slate-400 hover:text-brand-600 rounded bg-slate-50 border border-slate-200" title="Bearbeiten">
                                                <Edit2 className="w-4 h-4" />
                                            </button>
                                            <button onClick={() => setOfferToDelete(offer)} className="p-2 text-slate-400 hover:text-red-600 rounded bg-slate-50 border border-slate-200" title="Löschen">
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                            {offer.status !== OfferStatus.CONVERTED && offer.status !== OfferStatus.COMPLETED && (
                                                <button onClick={() => requestConversion(offer)} className="p-2 text-white hover:bg-green-700 bg-green-600 rounded shadow-sm flex items-center" title="Auftrag erteilen">
                                                    <CheckCircle className="w-4 h-4 mr-1" /> <span className="text-xs font-bold">Auftrag</span>
                                                </button>
                                            )}
                                            </>
                                            )}
                                        </td>
                                    </tr>
                                    
                                    {/* Einzelne Angebote (wenn aufgeklappt) - Haupt + Zusätze */}
                                    {isExpanded && (
                                    <>
                                    {/* Hauptangebot als erster Eintrag */}
                                    <tr className="border-b border-slate-100 bg-blue-50/30 hover:bg-blue-50">
                                        <td className="py-3 px-6 font-mono text-slate-600 pl-14">
                                            <span className="cursor-pointer hover:text-brand-600 font-medium" onClick={() => setSelectedOffer(offer)}>
                                                └ {offer.number || 'Entwurf'}
                                            </span>
                                        </td>
                                        <td className="py-3 px-6 text-slate-600 text-sm">{offer.customerName || ''}</td>
                                        <td className="py-3 px-6 text-slate-400 text-sm">{offer.date}</td>
                                        <td className="py-3 px-6 text-right text-slate-600">€ {(offer.grossAmount || offer.totalGross || 0).toFixed(2)}</td>
                                        <td className="py-3 px-6">
                                            {(() => { const b = getOfferBillingStatus(offer.id, offer.netAmount || offer.totalNet || 0); return (
                                                <div className="w-full bg-slate-200 h-1 rounded-full overflow-hidden">
                                                    <div className={`h-full ${b.exceeded ? 'bg-red-400' : b.percent >= 100 ? 'bg-green-400' : 'bg-yellow-400'}`} style={{ width: `${Math.min(100, b.percent)}%` }}></div>
                                                </div>
                                            ); })()}
                                        </td>
                                        <td className="py-3 px-6">
                                            <span className={`px-2 py-0.5 rounded-full text-xs ${statusColor(offer.status)}`}>{offer.status || 'Entwurf'}</span>
                                        </td>
                                        <td className="py-3 px-6 text-right flex justify-end space-x-1">
                                            <button onClick={() => setSelectedOffer(offer)} className="p-1.5 text-slate-400 hover:text-brand-600 rounded" title="Details"><Eye className="w-3.5 h-3.5" /></button>
                                            <button onClick={() => openEdit(offer)} className="p-1.5 text-slate-400 hover:text-brand-600 rounded" title="Bearbeiten"><Edit2 className="w-3.5 h-3.5" /></button>
                                            {offer.status !== OfferStatus.CONVERTED && offer.status !== OfferStatus.COMPLETED && (
                                                <button onClick={() => requestConversion(offer)} className="p-1.5 text-white bg-green-600 hover:bg-green-700 rounded shadow-sm" title="Auftrag erteilen"><CheckCircle className="w-3.5 h-3.5" /></button>
                                            )}
                                        </td>
                                    </tr>
                                    {/* Zusatzangebote */}
                                    {subOffers.map(sub => {
                                        const subBilling = getOfferBillingStatus(sub.id, sub.netAmount || sub.totalNet || 0);
                                        return (
                                        <tr key={sub.id} className="border-b border-slate-100 bg-blue-50/30 hover:bg-blue-50">
                                            <td className="py-3 px-6 font-mono text-slate-500 pl-14">
                                                <span className="cursor-pointer hover:text-brand-600" onClick={() => setSelectedOffer(sub)}>
                                                    └ {sub.number || 'Entwurf'}
                                                </span>
                                            </td>
                                            <td className="py-3 px-6 text-slate-600 text-sm">{sub.customerName || offer.customerName || ''}</td>
                                            <td className="py-3 px-6 text-slate-400 text-sm">{sub.date}</td>
                                            <td className="py-3 px-6 text-right text-slate-600">€ {(sub.grossAmount || sub.totalGross || 0).toFixed(2)}</td>
                                            <td className="py-3 px-6">
                                                <div className="w-full bg-slate-200 h-1 rounded-full overflow-hidden">
                                                    <div className={`h-full ${subBilling.exceeded ? 'bg-red-400' : subBilling.percent >= 100 ? 'bg-green-400' : 'bg-yellow-400'}`} style={{ width: `${Math.min(100, subBilling.percent)}%` }}></div>
                                                </div>
                                            </td>
                                            <td className="py-3 px-6">
                                                <span className={`px-2 py-0.5 rounded-full text-xs ${statusColor(sub.status)}`}>
                                                    {sub.status}
                                                </span>
                                            </td>
                                            <td className="py-3 px-6 text-right flex justify-end space-x-1">
                                                <button onClick={() => setSelectedOffer(sub)} className="p-1.5 text-slate-400 hover:text-brand-600 rounded" title="Details">
                                                    <Eye className="w-3.5 h-3.5" />
                                                </button>
                                                {companySettings && (
                                                    <button onClick={() => generateOfferPDF(sub, companySettings)} className="p-1.5 text-slate-400 hover:text-slate-600 rounded" title="PDF">
                                                        <Printer className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                <button onClick={() => openEdit(sub)} className="p-1.5 text-slate-400 hover:text-brand-600 rounded" title="Bearbeiten">
                                                    <Edit2 className="w-3.5 h-3.5" />
                                                </button>
                                                <button onClick={() => setOfferToDelete(sub)} className="p-1.5 text-slate-400 hover:text-red-600 rounded" title="Löschen">
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                                {sub.status !== OfferStatus.CONVERTED && sub.status !== OfferStatus.COMPLETED && (
                                                    <button onClick={() => requestConversion(sub)} className="p-1.5 text-white bg-green-600 hover:bg-green-700 rounded shadow-sm" title="Auftrag erteilen">
                                                        <CheckCircle className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                        );
                                    })}
                                    </>
                                    )}
                                    </React.Fragment>
                                )})
                            )}
                        </tbody>
                    </table>
                    </div>
                </div>
            )}

            {/* ORDERS LIST */}
            {activeTab === 'orders' && (
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                    {/* Mobile Cards */}
                    <div className="md:hidden divide-y divide-slate-100">
                        {filteredOrders.length === 0 ? (
                            <div className="py-8 text-center text-slate-400">Keine Aufträge gefunden.</div>
                        ) : (
                            filteredOrders.map(order => (
                                <div key={order.id} className="p-4">
                                    <div className="flex justify-between items-start mb-2">
                                        <span className={`px-2 py-1 rounded-full text-xs font-bold ${order.status === OrderStatus.COMPLETED || order.status === OrderStatus.BILLED ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>{order.status || 'Offen'}</span>
                                        <span className="font-bold text-lg">€ {(order.grossAmount || order.totalGross || 0).toFixed(2)}</span>
                                    </div>
                                    <p className="font-medium text-slate-900">{order.customerName || 'Kein Kunde'}</p>
                                    <p className="text-xs text-slate-500 font-mono">{order.number || 'Entwurf'}</p>
                                    <p className="text-xs text-slate-400 mt-2">{order.date}</p>
                                </div>
                            ))
                        )}
                    </div>
                    
                    {/* Desktop Table */}
                    <div className="hidden md:block table-wrapper">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                            <tr>
                                <th className="py-4 px-6">Auftrags-Nr.</th>
                                <th className="py-4 px-6">Kunde</th>
                                <th className="py-4 px-6">Datum</th>
                                <th className="py-4 px-6 text-right">Volumen</th>
                                <th className="py-4 px-6">Status</th>
                                <th className="py-4 px-6 text-right">Aktionen</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredOrders.length === 0 ? (
                                <tr><td colSpan={6} className="py-8 text-center text-slate-400">Keine Aufträge gefunden.</td></tr>
                            ) : (
                                filteredOrders.map(order => (
                                    <tr key={order.id} className="border-b border-slate-100 hover:bg-slate-50">
                                        <td className="py-4 px-6 font-mono text-slate-600">{order.number || 'Entwurf'}</td>
                                        <td className="py-4 px-6 font-medium text-slate-900">{order.customerName || 'Kein Kunde'}</td>
                                        <td className="py-4 px-6 text-slate-500">{order.date}</td>
                                        <td className="py-4 px-6 text-right font-bold">€ {order.grossAmount.toFixed(2)}</td>
                                        <td className="py-4 px-6">
                                            <span className={`px-2 py-1 rounded-full text-xs font-bold ${statusColor(order.status)}`}>{order.status}</span>
                                        </td>
                                        <td className="py-4 px-6 text-right flex justify-end space-x-2">
                                            <button onClick={() => openEditOrder(order)} className="p-2 text-slate-400 hover:text-brand-600 rounded bg-slate-50 border border-slate-200" title="Auftrag bearbeiten">
                                                <Edit2 className="w-4 h-4" />
                                            </button>
                                            <button onClick={() => setOrderToDelete(order)} className="p-2 text-slate-400 hover:text-red-600 rounded bg-slate-50 border border-slate-200" title="Löschen">
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                            {companySettings && (
                                                <button onClick={() => generateOrderPDF(order, companySettings)} className="p-2 text-slate-400 hover:text-slate-600 rounded bg-slate-50 border border-slate-200" title="PDF Bestätigung">
                                                    <FileCheck className="w-4 h-4" />
                                                </button>
                                            )}
                                            {order.status !== OrderStatus.BILLED && (
                                                <button onClick={() => convertOrderToInvoice(order)} className="p-2 text-white hover:bg-blue-700 bg-blue-600 rounded shadow-sm flex items-center" title="Rechnung erstellen">
                                                    <FileText className="w-4 h-4 mr-1" /> <span className="text-xs font-bold">Rechnung</span>
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                    </div>
                </div>
            )}

            {/* CATALOG LIST */}
            {activeTab === 'catalog' && (
                <div className="space-y-6">
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden p-6">
                    <div className="flex justify-between items-center mb-6">
                        <h3 className="text-lg font-bold text-slate-800">Leistungsverzeichnis</h3>
                        <div className="flex gap-2">
                            <button onClick={() => setIsCatalogImportOpen(true)} className="bg-white border border-slate-200 text-slate-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 flex items-center">
                                <Upload className="w-4 h-4 mr-2" /> Katalog Import
                            </button>
                            <button onClick={() => { setEditingService({ taxRate: 20, unitType: 'hours' }); setIsServiceModalOpen(true); }} className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-800 flex items-center">
                                <Plus className="w-4 h-4 mr-2" /> Leistung hinzufügen
                            </button>
                        </div>
                    </div>
                    {serviceCatalog.length === 0 ? (
                        <div className="text-center py-12 text-slate-400">
                            <Book className="w-12 h-12 mx-auto mb-3 opacity-30" />
                            <p className="font-medium">Noch keine Leistungen</p>
                            <p className="text-sm mt-1">Erstellen Sie Positionen oder importieren Sie ein Leistungsverzeichnis</p>
                        </div>
                    ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {serviceCatalog.map(service => (
                            <div key={service.id} className="border border-slate-200 p-4 rounded-lg hover:shadow-md transition-all relative group">
                                <h4 className="font-bold text-slate-800 pr-8">{service.title}</h4>
                                <p className="text-sm text-slate-500 mb-2">{service.description}</p>
                                <div className="flex justify-between items-end">
                                    <span className="bg-brand-50 text-brand-700 px-2 py-1 rounded text-xs font-bold font-mono">
                                        € {service.unitPrice.toFixed(2)} / {service.unitType}
                                    </span>
                                    <span className="text-xs text-slate-400">{service.taxRate}% USt</span>
                                </div>
                                <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity flex space-x-1 bg-white">
                                    <button onClick={() => { setEditingService(service); setIsServiceModalOpen(true); }} className="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-slate-100 rounded">
                                        <Edit2 className="w-3 h-3" />
                                    </button>
                                    <button onClick={() => handleDeleteService(service.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-slate-100 rounded">
                                        <Trash2 className="w-3 h-3" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                    )}
                </div>

                {/* Importierte Kataloge */}
                {catalogImportHistory.length > 0 && (
                  <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                    <h4 className="text-sm font-semibold text-slate-700 mb-3 flex items-center"><FolderOpen className="w-4 h-4 mr-2 text-slate-400" /> Importierte Kataloge</h4>
                    <div className="space-y-2">
                      {catalogImportHistory.map((h, i) => (
                        <div key={i} className="flex justify-between items-center p-2.5 bg-slate-50 rounded-lg text-sm">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-slate-400" />
                            <span className="font-medium text-slate-700">{h.name}</span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-slate-500">
                            <span>{h.count} Positionen</span>
                            <span>{new Date(h.date).toLocaleDateString('de-DE')}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                </div>
            )}

            {/* KATALOG IMPORT MODAL */}
            {isCatalogImportOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
                <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
                  <div className="bg-slate-50 p-4 border-b flex justify-between items-center">
                    <h3 className="font-bold text-slate-800">Katalog / Leistungsverzeichnis importieren</h3>
                    <button onClick={() => { setIsCatalogImportOpen(false); setCatalogImportPreview([]); }}><X className="w-5 h-5 text-slate-400" /></button>
                  </div>
                  <div className="p-6 overflow-y-auto flex-1">
                    {catalogImportPreview.length === 0 ? (
                      <>
                        <label
                          className={`block w-full border-2 border-dashed rounded-xl p-10 cursor-pointer transition-all text-center ${
                            isDraggingCatalog ? 'border-brand-500 bg-brand-50 scale-[1.02]' : 'border-slate-300 hover:border-brand-400 hover:bg-slate-50'
                          }`}
                          onDragOver={e => { e.preventDefault(); setIsDraggingCatalog(true); }}
                          onDragEnter={e => { e.preventDefault(); setIsDraggingCatalog(true); }}
                          onDragLeave={e => { e.preventDefault(); setIsDraggingCatalog(false); }}
                          onDrop={e => {
                            e.preventDefault(); setIsDraggingCatalog(false);
                            const file = e.dataTransfer.files?.[0];
                            if (file) handleCatalogFileImport(file);
                          }}
                        >
                          <input type="file" className="hidden" accept=".csv,.txt,.xlsx,.xls" onChange={e => { const f = e.target.files?.[0]; if (f) handleCatalogFileImport(f); }} />
                          {catalogImportLoading ? (
                            <Loader2 className="w-10 h-10 mx-auto text-brand-500 animate-spin mb-2" />
                          ) : isDraggingCatalog ? (
                            <Upload className="w-10 h-10 mx-auto text-brand-500 animate-bounce mb-2" />
                          ) : (
                            <Upload className="w-10 h-10 mx-auto text-slate-400 mb-2" />
                          )}
                          <p className="font-medium text-slate-700">{isDraggingCatalog ? 'Datei hier ablegen!' : catalogImportLoading ? 'Wird analysiert...' : 'CSV, TXT oder Excel hierher ziehen'}</p>
                          <p className="text-xs text-slate-400 mt-2">Spalten werden automatisch erkannt: Bezeichnung, Preis, Einheit, MwSt</p>
                        </label>
                        <div className="mt-4 p-3 bg-blue-50 rounded-lg text-xs text-blue-700">
                          <p className="font-semibold mb-1">Unterstützte Formate:</p>
                          <p>CSV/TXT mit Spalten wie: Bezeichnung, Preis/EP, Einheit (Stk, Std, m², m³, lfm, Pauschale), MwSt/USt</p>
                          <p className="mt-1">Trennzeichen (Semikolon, Komma, Tab) werden automatisch erkannt.</p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex justify-between items-center mb-4">
                          <p className="text-sm text-slate-600"><strong>{catalogImportPreview.length}</strong> Positionen erkannt</p>
                          <button onClick={() => setCatalogImportPreview([])} className="text-xs text-slate-500 hover:text-slate-700">← Andere Datei</button>
                        </div>
                        <div className="border border-slate-200 rounded-lg overflow-hidden max-h-[400px] overflow-y-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 sticky top-0">
                              <tr>
                                <th className="py-2 px-3 text-left">Bezeichnung</th>
                                <th className="py-2 px-3 text-left">Beschreibung</th>
                                <th className="py-2 px-3 text-right">EP</th>
                                <th className="py-2 px-3">Einheit</th>
                                <th className="py-2 px-3">USt</th>
                              </tr>
                            </thead>
                            <tbody>
                              {catalogImportPreview.map((item, i) => (
                                <tr key={i} className="border-t border-slate-100 hover:bg-slate-50">
                                  <td className="py-2 px-3 font-medium">{item.title}</td>
                                  <td className="py-2 px-3 text-slate-500 max-w-[150px] truncate">{item.description || '-'}</td>
                                  <td className="py-2 px-3 text-right font-mono">€ {item.unitPrice.toFixed(2)}</td>
                                  <td className="py-2 px-3 text-center">{item.unitType}</td>
                                  <td className="py-2 px-3 text-center">{item.taxRate}%</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                  {catalogImportPreview.length > 0 && (
                    <div className="p-4 border-t bg-slate-50 flex justify-between items-center">
                      <span className="text-sm text-slate-600">{catalogImportPreview.length} Positionen zum Katalog hinzufügen</span>
                      <div className="flex gap-2">
                        <button onClick={() => { setIsCatalogImportOpen(false); setCatalogImportPreview([]); }} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm">Abbrechen</button>
                        <button onClick={() => confirmCatalogImport(catalogImportPreview)} className="px-6 py-2 bg-brand-600 text-white rounded-lg text-sm font-bold hover:bg-brand-700">Importieren</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* CONFIRM CONVERSION MODAL */}
            {offerToConvert && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
                        <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <CheckCircle className="w-6 h-6 text-blue-600" />
                        </div>
                        <h3 className="font-bold text-lg text-slate-800 mb-2 text-center">Auftrag bestätigen?</h3>
                        <div className="text-sm text-slate-600 mb-4">
                          <p className="text-center">
                            Angebot <strong>{offerToConvert.number || 'Entwurf'}</strong> für <strong>{offerToConvert.customerName}</strong> als Auftrag anlegen?
                            <br/><span className="text-slate-400 text-xs">€ {(offerToConvert.grossAmount || offerToConvert.totalGross || 0).toLocaleString('de-DE', {minimumFractionDigits: 2})} brutto</span>
                          </p>
                          {offerToConvert.status === OfferStatus.DRAFT && (
                            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mt-3 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                              <p className="text-xs text-amber-800">Dieses Angebot ist noch im Entwurf.</p>
                            </div>
                          )}
                        </div>
                        <div className="flex space-x-3 justify-center">
                            <button onClick={() => setOfferToConvert(null)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium">Abbrechen</button>
                            <button onClick={confirmConversion} className="px-6 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-bold shadow-md flex items-center">
                                Ja, Auftrag erstellen
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* CREATE/EDIT OFFER & ORDER MODAL */}
            {(isModalOpen || isOrderModalOpen) && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl h-[95vh] flex flex-col overflow-hidden">
                        <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                            <h3 className="font-bold text-slate-800 flex items-center">
                                {isOrderModalOpen ? 'Auftrag bearbeiten' : (
                                    parentOfferForNew 
                                        ? `Zusatzangebot zu ${parentOfferForNew.number}` 
                                        : (editingId ? 'Angebot bearbeiten' : 'Neues Angebot erstellen')
                                )}
                            </h3>
                            <button onClick={() => { setIsModalOpen(false); setIsOrderModalOpen(false); resetForm(); }}><X className="w-5 h-5 text-slate-400 hover:text-slate-600" /></button>
                        </div>
                        
                        {/* Sub-Offer Banner */}
                        {(parentOfferForNew || formData.parentOfferId) && (
                            <div className="bg-blue-50 border-b border-blue-200 px-6 py-2 flex items-center gap-2 text-sm text-blue-700">
                                <Layers className="w-4 h-4" />
                                <span>Zusatzangebot zu: <strong>{parentOfferForNew?.number || offers.find(o => o.id === formData.parentOfferId)?.number}</strong></span>
                                <span className="text-blue-500 ml-2">• Kunde wird vom Hauptangebot übernommen</span>
                            </div>
                        )}
                        
                        <div className="flex-1 overflow-y-auto p-6 space-y-6">
                            {/* Header Data */}
                            <div className="grid grid-cols-2 gap-6 bg-slate-50 p-4 rounded-lg border border-slate-200">
                                <div className="col-span-2 md:col-span-1">
                                    <label className="block text-xs font-bold text-slate-500 mb-1 flex items-center"><User className="w-3 h-3 mr-1"/> Kunde</label>
                                    {/* Bei Zusatzangebot: Kunde ist fix vom Hauptangebot */}
                                    {(parentOfferForNew || formData.parentOfferId) ? (
                                        <div className="w-full border border-slate-200 bg-slate-100 rounded-lg text-sm p-2 text-slate-600">
                                            {formData.customerName || parentOfferForNew?.customerName}
                                            <span className="text-xs text-slate-400 ml-2">(vom Hauptangebot)</span>
                                        </div>
                                    ) : (
                                        <>
                                            <select 
                                                className="w-full border-slate-300 rounded-lg text-sm mb-2"
                                                value={selectedContactId}
                                                onChange={e => setSelectedContactId(e.target.value)}
                                            >
                                                <option value="">-- Kontakt wählen --</option>
                                                {contacts.filter(c => c.type === 'customer').map(c => (
                                                    <option key={c.id} value={c.id}>{c.companyName || `${c.firstName} ${c.lastName}`}</option>
                                                ))}
                                            </select>
                                            <input 
                                                className="w-full border-slate-300 rounded-lg text-sm" 
                                                placeholder="Kundenname (Manuell)"
                                                value={isOrderModalOpen ? orderFormData.customerName : formData.customerName || ''}
                                                onChange={e => isOrderModalOpen ? setOrderFormData({...orderFormData, customerName: e.target.value}) : setFormData({...formData, customerName: e.target.value})}
                                            />
                                        </>
                                    )}
                                </div>
                                <div className="col-span-2 md:col-span-1 grid grid-cols-2 gap-4">
                                    <div className="col-span-2">
                                        <label className="block text-xs font-bold text-slate-500 mb-1">Projektbezug</label>
                                        <select 
                                            className="w-full border-slate-300 rounded-lg text-sm"
                                            value={selectedProjectId}
                                            onChange={e => setSelectedProjectId(e.target.value)}
                                        >
                                            <option value="">Kein Projekt</option>
                                            {projects.map(p => (
                                                <option key={p.id} value={p.id}>{p.costCenterCode} - {p.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    
                                    {!isOrderModalOpen && (
                                        <div className="col-span-2">
                                            <label className="block text-xs font-bold text-slate-500 mb-1 flex items-center"><Hash className="w-3 h-3 mr-1"/> Angebots-Nr.</label>
                                            <div className="flex space-x-2">
                                                <input 
                                                    className="flex-1 border-slate-300 rounded-lg text-sm font-mono font-bold" 
                                                    placeholder="Wird automatisch generiert (oder manuell)"
                                                    value={formData.number || ''}
                                                    onChange={e => setFormData({...formData, number: e.target.value})}
                                                />
                                                <button 
                                                    onClick={triggerAutoNumber}
                                                    className="p-2 text-slate-500 hover:text-brand-600 bg-white border border-slate-300 rounded-lg" 
                                                    title="Nummer neu generieren (Initialen-Datum)"
                                                >
                                                    <RefreshCw className="w-4 h-4" />
                                                </button>
                                            </div>
                                            <p className="text-[10px] text-slate-400 mt-1">Format: [Initialen]-[YYYYMMDD] (manuell editierbar)</p>
                                        </div>
                                    )}

                                    <div>
                                        <label className="block text-xs font-bold text-slate-500 mb-1">Datum</label>
                                        <input 
                                            type="date" 
                                            className="w-full border-slate-300 rounded-lg text-sm" 
                                            value={isOrderModalOpen ? orderFormData.date : formData.date} 
                                            onChange={e => isOrderModalOpen ? setOrderFormData({...orderFormData, date: e.target.value}) : setFormData({...formData, date: e.target.value})} 
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-500 mb-1">{isOrderModalOpen ? 'Liefertermin' : 'Gültig bis'}</label>
                                        {isOrderModalOpen ? (
                                            <input 
                                                type="date" 
                                                className="w-full border-slate-300 rounded-lg text-sm" 
                                                value={orderFormData.deliveryDate || ''} 
                                                onChange={e => setOrderFormData({...orderFormData, deliveryDate: e.target.value})} 
                                            />
                                        ) : (
                                            <input 
                                                type="date" 
                                                className="w-full border-slate-300 rounded-lg text-sm" 
                                                value={formData.validUntil} 
                                                onChange={e => setFormData({...formData, validUntil: e.target.value})} 
                                            />
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Text Blocks */}
                            {!isOrderModalOpen && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-500 mb-1">Einleitungstext</label>
                                        <textarea 
                                            className="w-full border-slate-300 rounded-lg text-xs p-2 h-20"
                                            value={formData.introText || ''}
                                            onChange={e => setFormData({...formData, introText: e.target.value})}
                                            placeholder="Einleitung..."
                                        ></textarea>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-500 mb-1">Fußtext</label>
                                        <textarea 
                                            className="w-full border-slate-300 rounded-lg text-xs p-2 h-20"
                                            value={formData.footerText || ''}
                                            onChange={e => setFormData({...formData, footerText: e.target.value})}
                                            placeholder="Konditionen..."
                                        ></textarea>
                                    </div>
                                </div>
                            )}

                            {/* Line Items */}
                            <div>
                                <h4 className="font-bold text-slate-800 mb-2 flex items-center"><Calculator className="w-4 h-4 mr-2"/> Leistungsverzeichnis & Kalkulation</h4>
                                <div className="space-y-2">
                                    <datalist id="service-list">
                                        {serviceCatalog.map(s => <option key={s.id} value={s.title} />)}
                                    </datalist>

                                    {(isOrderModalOpen ? orderFormData.items : formData.items)?.map((item, idx) => (
                                        <div key={item.id} className="flex gap-2 items-start bg-slate-50 p-2 rounded border border-slate-200">
                                            <div className="flex-1">
                                                <input 
                                                    list="service-list"
                                                    className="w-full border-slate-300 rounded text-sm mb-1 font-medium" 
                                                    placeholder="Leistung / Position (Autocomplete)" 
                                                    value={item.description}
                                                    onChange={e => handleUpdateItem(item.id, 'description', e.target.value)}
                                                />
                                                <textarea 
                                                    className="w-full border-slate-300 rounded text-xs h-10 text-slate-500" 
                                                    placeholder="Beschreibung (Optional)"
                                                    value={item.notes || ''}
                                                    onChange={e => handleUpdateItem(item.id, 'notes', e.target.value)}
                                                />
                                            </div>
                                            <div className="w-20">
                                                <input type="number" className="w-full border-slate-300 rounded text-sm text-center" placeholder="Menge" value={item.quantity} onChange={e => handleUpdateItem(item.id, 'quantity', parseFloat(e.target.value))} />
                                            </div>
                                            <div className="w-24">
                                                <select className="w-full border-slate-300 rounded text-sm" value={item.unitType} onChange={e => handleUpdateItem(item.id, 'unitType', e.target.value)}>
                                                    <option value="piece">Stk</option>
                                                    <option value="m2">m²</option>
                                                    <option value="m3">m³</option>
                                                    <option value="lfm">lfm</option>
                                                    <option value="hours">Std</option>
                                                    <option value="flat">Psch</option>
                                                </select>
                                            </div>
                                            <div className="w-24">
                                                <input type="number" className="w-full border-slate-300 rounded text-sm text-right" placeholder="Einzel €" value={item.unitPriceNet} onChange={e => handleUpdateItem(item.id, 'unitPriceNet', parseFloat(e.target.value))} />
                                            </div>
                                            <div className="w-24 pt-2 text-right font-bold text-sm">
                                                € {item.totalNet.toFixed(2)}
                                            </div>
                                            <button onClick={() => handleRemoveItem(item.id)} className="text-slate-400 hover:text-red-500 pt-2"><Trash2 className="w-4 h-4" /></button>
                                        </div>
                                    ))}
                                    <button onClick={handleAddItem} className="text-sm text-brand-600 font-bold hover:underline flex items-center mt-2">
                                        <Plus className="w-4 h-4 mr-1" /> Position hinzufügen
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Footer Totals */}
                        <div className="p-4 bg-slate-100 border-t border-slate-200 flex justify-between items-center">
                            <div className="text-right flex-1 pr-4">
                                <div className="text-xs text-slate-500">Netto: € {calculateTotals((isOrderModalOpen ? orderFormData.items : formData.items) || []).net.toFixed(2)}</div>
                                <div className="text-xs text-slate-500">MwSt: € {calculateTotals((isOrderModalOpen ? orderFormData.items : formData.items) || []).tax.toFixed(2)}</div>
                                <div className="text-lg font-bold text-slate-900">Gesamt: € {calculateTotals((isOrderModalOpen ? orderFormData.items : formData.items) || []).gross.toFixed(2)}</div>
                            </div>
                            <div className="flex space-x-2">
                                <button onClick={() => { setIsModalOpen(false); setIsOrderModalOpen(false); }} className="px-4 py-2 bg-white border border-slate-300 rounded-lg text-sm hover:bg-slate-50">Abbrechen</button>
                                <button onClick={isOrderModalOpen ? handleSaveOrder : handleSave} className="px-6 py-2 bg-slate-900 text-white rounded-lg text-sm font-bold hover:bg-slate-800 shadow-lg">Speichern</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* SERVICE CATALOG MODAL */}
            {isServiceModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
                        <h3 className="font-bold text-lg mb-4 text-slate-800">{editingService.id ? 'Leistung bearbeiten' : 'Neue Leistung'}</h3>
                        <div className="space-y-3">
                            <input 
                                className="w-full border-slate-300 rounded-lg" 
                                placeholder="Bezeichnung" 
                                value={editingService.title || ''} 
                                onChange={e => setEditingService({...editingService, title: e.target.value})} 
                            />
                            <textarea 
                                className="w-full border-slate-300 rounded-lg" 
                                placeholder="Beschreibung (Standard)" 
                                value={editingService.description || ''} 
                                onChange={e => setEditingService({...editingService, description: e.target.value})} 
                            />
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <input 
                                    type="number"
                                    className="w-full border-slate-300 rounded-lg" 
                                    placeholder="Preis €" 
                                    value={editingService.unitPrice || ''} 
                                    onChange={e => setEditingService({...editingService, unitPrice: parseFloat(e.target.value)})} 
                                />
                                <select 
                                    className="w-full border-slate-300 rounded-lg" 
                                    value={editingService.unitType} 
                                    onChange={e => setEditingService({...editingService, unitType: e.target.value as any})}
                                >
                                    <option value="hours">Stunden</option>
                                    <option value="piece">Stk</option>
                                    <option value="flat">Pauschale</option>
                                    <option value="m2">m²</option>
                                    <option value="lfm">lfm</option>
                                </select>
                            </div>
                        </div>
                        <div className="flex justify-end space-x-2 mt-6">
                            <button onClick={() => setIsServiceModalOpen(false)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm">Abbrechen</button>
                            <button onClick={handleSaveService} className="px-4 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-lg text-sm">Speichern</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Offer Modal */}
            {offerToDelete && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 text-center">
                        <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Trash2 className="w-6 h-6 text-red-600" />
                        </div>
                        <h3 className="font-bold text-lg text-slate-800 mb-2">Angebot löschen?</h3>
                        <p className="text-sm text-slate-600 mb-6">
                            Möchten Sie das Angebot <strong>{offerToDelete.number}</strong> wirklich unwiderruflich löschen?
                        </p>
                        <div className="flex space-x-3 justify-center">
                            <button onClick={() => setOfferToDelete(null)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium">Abbrechen</button>
                            <button onClick={confirmDeleteOffer} className="px-6 py-2 bg-red-600 text-white hover:bg-red-700 rounded-lg text-sm font-bold shadow-md">Löschen</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Order Modal */}
            {orderToDelete && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 text-center">
                        <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Trash2 className="w-6 h-6 text-red-600" />
                        </div>
                        <h3 className="font-bold text-lg text-slate-800 mb-2">Auftrag löschen?</h3>
                        <p className="text-sm text-slate-600 mb-6">
                            Möchten Sie den Auftrag <strong>{orderToDelete.number}</strong> wirklich unwiderruflich löschen?
                        </p>
                        <div className="flex space-x-3 justify-center">
                            <button onClick={() => setOrderToDelete(null)} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium">Abbrechen</button>
                            <button onClick={confirmDeleteOrder} className="px-6 py-2 bg-red-600 text-white hover:bg-red-700 rounded-lg text-sm font-bold shadow-md">Löschen</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Offers;
