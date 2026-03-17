import React, { useState, useMemo } from 'react';
import { FileDown, Database, Building2, Filter, HardHat, Building, Plus, X, Split, Trash2, Tag, FileSpreadsheet, FileText, ChevronDown, Search, Calendar, ArrowUpDown, Edit2, Check, TrendingUp, TrendingDown, GripVertical, Eye, Download, Paperclip, Printer } from 'lucide-react';
import { INITIAL_COMPANY_SETTINGS } from '../constants';
import { Invoice, CostCenter, User, Project } from '../types';
import { ResponsiveContainer, Pie, Cell, Tooltip, PieChart, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend } from 'recharts';
import { generateJournalPDF } from '../services/pdfService';
import { getUploadUrl } from '../services/apiService';
import { exportToExcel } from '../services/exportService';

interface AccountingProps {
  invoices: Invoice[];
  costCenters: CostCenter[];
  projects: Project[];
  onAddCostCenter: (cc: CostCenter) => void;
  onDeleteCostCenter?: (id: string) => void;
  onApproveCostCenter?: (id: string, approverName: string) => void;
  categories: string[];
  onAddCategory: (cat: string) => void;
  onDeleteCategory?: (cat: string) => void;
  onUpdateCategory?: (oldName: string, newName: string) => void;
  onUpdateInvoice?: (invoice: Invoice) => void;
  currentUser?: User | null;
}

const Accounting: React.FC<AccountingProps> = ({ 
  invoices, 
  costCenters, 
  projects, 
  onAddCostCenter, 
  onDeleteCostCenter, 
  onApproveCostCenter, 
  categories, 
  onAddCategory,
  onDeleteCategory,
  onUpdateCategory,
  onUpdateInvoice,
  currentUser 
}) => {
  // Deutsche Zahlenformatierung
  const formatEUR = (num: number): string => {
    return num.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const [activeTab, setActiveTab] = useState<'cost-centers' | 'journal' | 'categories' | 'comparison'>('journal');
  
  // Filter States
  const [selectedCostCenter, setSelectedCostCenter] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<'all' | 'incoming' | 'outgoing'>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals
  const [isKstModalOpen, setIsKstModalOpen] = useState(false);
  const [newKst, setNewKst] = useState<Partial<CostCenter>>({ budget: 0, used: 0 });
  
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');

  // Split-Buchung Detail Modal
  const [splitDetailInvoice, setSplitDetailInvoice] = useState<Invoice | null>(null);

  // Drag & Drop State
  const [draggedCategory, setDraggedCategory] = useState<string | null>(null);
  const [dragOverInvoice, setDragOverInvoice] = useState<string | null>(null);

  // Export Dropdown State
  const [showExportDropdown, setShowExportDropdown] = useState(false);

  const isAdmin = currentUser?.role === 'admin';

  // UNIFY LISTS: Combine standard Cost Centers and LIVE Projects into one list
  // Berechne die "used" Werte aus Eingangsrechnungen (inkl. Split-Buchungen)
  const costCenterUsage = useMemo(() => {
    const usage: Record<string, number> = {};
    
    invoices.filter(inv => inv.type === 'incoming').forEach(inv => {
      // Split-Buchungen: Jede Allocation einzeln zur jeweiligen Kostenstelle
      if (inv.allocations && inv.allocations.length > 0) {
        inv.allocations.forEach(alloc => {
          if (alloc.entityId) {
            usage[alloc.entityId] = (usage[alloc.entityId] || 0) + (alloc.amount || 0);
          }
        });
      } 
      // Normale Zuweisung: projectId oder costCenterId
      else if (inv.projectId || inv.costCenterId) {
        const entityId = inv.projectId || inv.costCenterId;
        if (entityId) {
          usage[entityId] = (usage[entityId] || 0) + (inv.amount || 0);
        }
      }
    });
    
    return usage;
  }, [invoices]);

  const allCostCenters = useMemo(() => [
      ...costCenters.map(c => ({ 
        ...c, 
        type: 'standard' as const,
        used: costCenterUsage[c.id] || 0  // Berechnet aus Eingangsrechnungen
      })),
      ...projects.map(p => ({
          id: p.id,
          code: p.costCenterCode || `PRJ-${p.id.slice(-4)}`,
          name: p.name,
          budget: p.budgetTotal || 0,
          used: costCenterUsage[p.id] || p.budgetUsed || 0,  // Aus Rechnungen oder Projekt
          manager: p.manager || '',
          createdBy: 'System', 
          createdAt: p.startDate,
          approvedBy: 'System',
          type: 'project' as const
      }))
  ].sort((a, b) => a.code.localeCompare(b.code)), [costCenters, projects, costCenterUsage]);

  // Calculations for Charts
  const totalBudget = allCostCenters.reduce((acc, c) => acc + c.budget, 0);
  const totalUsed = allCostCenters.reduce((acc, c) => acc + c.used, 0);
  
  const categoryDataRaw = invoices.reduce((acc: any, inv) => {
     const cat = inv.category || 'Sonstiges';
     acc[cat] = (acc[cat] || 0) + inv.amount;
     return acc;
  }, {});
  
  const categoryData = Object.keys(categoryDataRaw).map(k => ({ name: k, value: categoryDataRaw[k] }));

  // Logic for Journal Filtering
  const filteredJournal = useMemo(() => invoices.filter(inv => {
      // Kostenstellen-Filter
      if (selectedCostCenter !== 'all') {
          if (inv.allocations && inv.allocations.length > 0) {
              const hasMatch = inv.allocations.some(a => a.entityId === selectedCostCenter);
              if (!hasMatch) return false;
          } else {
              if (inv.costCenterId !== selectedCostCenter && inv.projectId !== selectedCostCenter) return false;
          }
      }
      // Kategorie-Filter
      if (selectedCategory !== 'all' && inv.category !== selectedCategory) return false;
      // Typ-Filter (Eingang/Ausgang)
      if (selectedType !== 'all' && inv.type !== selectedType) return false;
      // Datums-Filter
      if (dateFrom && inv.date < dateFrom) return false;
      if (dateTo && inv.date > dateTo) return false;
      // Suche (Belegnummer, Lieferant/Kunde)
      if (searchQuery) {
          const q = searchQuery.toLowerCase();
          const matchNumber = inv.number?.toLowerCase().includes(q);
          const matchSupplier = inv.supplier?.toLowerCase().includes(q);
          const matchCustomer = inv.customer?.toLowerCase().includes(q);
          if (!matchNumber && !matchSupplier && !matchCustomer) return false;
      }
      return true;
  }), [invoices, selectedCostCenter, selectedCategory, selectedType, dateFrom, dateTo, searchQuery]);

  // Berechnungen für Soll/Haben
  const totals = useMemo(() => {
      const soll = filteredJournal.filter(i => i.type === 'incoming').reduce((s, i) => s + Number(i.amount), 0);
      const haben = filteredJournal.filter(i => i.type === 'outgoing').reduce((s, i) => s + Number(i.amount), 0);
      return { soll, haben, saldo: haben - soll };
  }, [filteredJournal]);

  // Jahresvergleich Daten
  const yearComparisonData = useMemo(() => {
      const currentYear = new Date().getFullYear();
      const lastYear = currentYear - 1;
      
      const monthlyData: { month: string; [key: string]: number | string }[] = [];
      const months = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
      
      months.forEach((month, idx) => {
          const monthNum = String(idx + 1).padStart(2, '0');
          
          const currentYearInvoices = invoices.filter(inv => {
              const [year, m] = inv.date.split('-');
              return year === String(currentYear) && m === monthNum;
          });
          
          const lastYearInvoices = invoices.filter(inv => {
              const [year, m] = inv.date.split('-');
              return year === String(lastYear) && m === monthNum;
          });
          
          monthlyData.push({
              month,
              [currentYear]: currentYearInvoices.reduce((s, i) => s + (i.type === 'incoming' ? i.amount : 0), 0),
              [lastYear]: lastYearInvoices.reduce((s, i) => s + (i.type === 'incoming' ? i.amount : 0), 0),
              [`${currentYear}_out`]: currentYearInvoices.reduce((s, i) => s + (i.type === 'outgoing' ? i.amount : 0), 0),
              [`${lastYear}_out`]: lastYearInvoices.reduce((s, i) => s + (i.type === 'outgoing' ? i.amount : 0), 0),
          });
      });
      
      return { monthlyData, currentYear, lastYear };
  }, [invoices]);

  const handleSaveKst = () => {
      if (!newKst.name || !newKst.code) return alert("Bitte Name und Nummer angeben");
      
      let formattedCode = newKst.code.trim().toUpperCase();
      if (!formattedCode.startsWith('KST-')) {
          formattedCode = `KST-${formattedCode}`;
      }

      const creatorName = currentUser?.name || 'Unbekannt';
      
      onAddCostCenter({
          id: `kst-${Date.now()}`,
          name: newKst.name,
          code: formattedCode,
          budget: newKst.budget || 0,
          used: 0,
          manager: newKst.manager || 'Admin',
          createdBy: creatorName,
          createdAt: new Date().toISOString().split('T')[0],
          approvedBy: isAdmin ? creatorName : undefined 
      });
      setIsKstModalOpen(false);
      setNewKst({ budget: 0, used: 0 });
  };

  const handleSaveCat = () => {
      if (!newCatName.trim()) return;
      onAddCategory(newCatName.trim());
      setIsCatModalOpen(false);
      setNewCatName('');
  };

  const handleUpdateCategory = (oldName: string) => {
      if (!editCatName.trim() || editCatName === oldName) {
          setEditingCategory(null);
          return;
      }
      if (onUpdateCategory) {
          onUpdateCategory(oldName, editCatName.trim());
      }
      setEditingCategory(null);
      setEditCatName('');
  };

  const handleDeleteCategory = (cat: string) => {
      if (!onDeleteCategory) return;
      const usedCount = invoices.filter(i => i.category === cat).length;
      if (usedCount > 0) {
          if (!confirm(`Diese Kostenart wird von ${usedCount} Buchungen verwendet. Trotzdem löschen?`)) return;
      }
      onDeleteCategory(cat);
  };

  // Drag & Drop für Kategorien
  const handleDragStart = (cat: string) => {
      setDraggedCategory(cat);
  };

  const handleDragOver = (e: React.DragEvent, invoiceId: string) => {
      e.preventDefault();
      setDragOverInvoice(invoiceId);
  };

  const handleDrop = (e: React.DragEvent, invoice: Invoice) => {
      e.preventDefault();
      if (draggedCategory && onUpdateInvoice) {
          onUpdateInvoice({ ...invoice, category: draggedCategory });
      }
      setDraggedCategory(null);
      setDragOverInvoice(null);
  };

  const handleDragEnd = () => {
      setDraggedCategory(null);
      setDragOverInvoice(null);
  };

  // EXPORT FUNCTIONS
  const handleExportCSV = () => {
      const journalData = filteredJournal.map(inv => {
          const entityId = inv.projectId || inv.costCenterId;
          const entity = allCostCenters.find(c => c.id === entityId);
          let entityName = '-';
          if (entity) {
            entityName = entity.code;
          } else if (inv.allocations && inv.allocations.length > 0) {
            entityName = inv.allocations
              .map((a: any) => allCostCenters.find(c => c.id === a.entityId)?.code || '?')
              .join(' / ');
          }
          const netNum = Number(inv.netAmount) || Number(inv.amount)/1.2;
          const vatNum = Number(inv.amount) - netNum;
          const grossNum = Number(inv.amount);
          
          // Skonto/Nachlass berechnen
          const discountAmt = Number(inv.discountAmount) || 0;
          const zahlbetrag = grossNum - discountAmt;
          
          return {
              date: inv.date,
              number: inv.number,
              entity: (inv.supplier || inv.customer || ''),
              typ: inv.type === 'incoming' ? 'Eingang' : 'Ausgang',
              sollHaben: inv.type === 'incoming' ? 'SOLL' : 'HABEN',
              costCenter: entityName,
              category: inv.category,
              netAmount: netNum,
              taxAmount: vatNum,
              grossAmount: grossNum,
              skonto: discountAmt,
              zahlbetrag: zahlbetrag,
              status: inv.status
          };
      });

      exportToExcel('journal', journalData, `Journal_Export_${new Date().toISOString().slice(0,10)}`, 'Buchungsjournal');
  };

  const handleExportPDF = () => {
      let title = "Buchungsjournal Gesamt";
      if (selectedCostCenter !== 'all') {
          const kst = allCostCenters.find(c => c.id === selectedCostCenter);
          title = `Journal: ${kst?.code} - ${kst?.name}`;
      }
      generateJournalPDF(filteredJournal, INITIAL_COMPANY_SETTINGS, title, allCostCenters);
  };

  // BMD Export (österreichisches Format)
  const handleExportBMD = () => {
      // BMD NTCS Format: Satzart;Belegnummer;Belegdatum;Buchungstext;Konto;Gegenkonto;Betrag;USt-Code
      const bmdLines = filteredJournal.map(inv => {
          const konto = inv.type === 'incoming' ? '5000' : '4000'; // Beispiel-Konten
          const gegenKonto = inv.type === 'incoming' ? '33000' : '20000';
          const ustCode = inv.vatRate === 20 ? 'V20' : inv.vatRate === 10 ? 'V10' : 'V00';
          const betrag = Number(inv.amount).toFixed(2).replace('.', ',');
          const datum = inv.date.split('-').reverse().join('.');
          
          return `1;${inv.number};${datum};${inv.supplier || inv.customer};${konto};${gegenKonto};${betrag};${ustCode}`;
      });

      const header = "Satzart;Belegnummer;Belegdatum;Buchungstext;Konto;Gegenkonto;Betrag;USt-Code";
      const content = [header, ...bmdLines].join('\n');
      
      const blob = new Blob(["\ufeff" + content], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `BMD_Export_${new Date().toISOString().slice(0,10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  // DATEV Export (deutsches Format)
  const handleExportDATEV = () => {
      // DATEV Buchungsstapel Format
      const datevLines = filteredJournal.map(inv => {
          const umsatz = Number(inv.amount).toFixed(2).replace('.', ',');
          const sollHaben = inv.type === 'incoming' ? 'S' : 'H';
          const konto = inv.type === 'incoming' ? '5000' : '4000';
          const gegenKonto = inv.type === 'incoming' ? '70000' : '10000';
          const datum = inv.date.split('-').slice(1).join(''); // MMDD Format
          const belegNr = inv.number?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || '';
          const buchungstext = (inv.supplier || inv.customer || '').slice(0, 60);
          
          return `${umsatz};${sollHaben};${konto};${gegenKonto};${datum};${belegNr};"${buchungstext}"`;
      });

      const header = "Umsatz;Soll/Haben;Konto;Gegenkonto;Belegdatum;Belegfeld1;Buchungstext";
      const content = [header, ...datevLines].join('\n');
      
      const blob = new Blob(["\ufeff" + content], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `DATEV_Export_${new Date().toISOString().slice(0,10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  const switchToInvoices = (kstId: string) => {
      setSelectedCostCenter(kstId);
      setActiveTab('journal');
  };

  const getTopCategoriesForKst = (id: string) => {
      const relevantInvoices = invoices.filter(inv => 
          inv.costCenterId === id || inv.projectId === id || 
          (inv.allocations && inv.allocations.some(a => a.entityId === id))
      );
      const catCounts: Record<string, number> = {};
      relevantInvoices.forEach(inv => {
          const c = inv.category || 'Sonstiges';
          catCounts[c] = (catCounts[c] || 0) + 1;
      });
      return Object.entries(catCounts)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 2)
          .map(e => e[0])
          .join(', ');
  };

  const resetFilters = () => {
      setSelectedCostCenter('all');
      setSelectedCategory('all');
      setSelectedType('all');
      setDateFrom('');
      setDateTo('');
      setSearchQuery('');
  };

  // Druckfunktion für Kostenarten-Übersicht
  const printCategoriesReport = () => {
    const colors = ['#0ea5e9', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444', '#06b6d4'];
    const totalAmount = categoryData.reduce((sum, cat) => sum + cat.value, 0);
    
    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Kostenarten-Übersicht</title>
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; margin: 40px; color: #1e293b; }
          .header { border-bottom: 2px solid #0ea5e9; padding-bottom: 20px; margin-bottom: 30px; }
          .header h1 { color: #0ea5e9; margin: 0; font-size: 28px; }
          .header .subtitle { color: #64748b; font-size: 14px; margin-top: 5px; }
          .header .date { color: #64748b; font-size: 12px; margin-top: 10px; }
          .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-bottom: 30px; }
          .summary-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px; text-align: center; }
          .summary-box .label { font-size: 11px; color: #64748b; text-transform: uppercase; }
          .summary-box .value { font-size: 24px; font-weight: bold; color: #1e293b; margin-top: 5px; }
          .summary-box .value.green { color: #10b981; }
          .summary-box .value.blue { color: #0ea5e9; }
          .chart-section { margin-bottom: 30px; }
          .chart-section h2 { font-size: 16px; color: #334155; margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; }
          .bar-chart { margin-bottom: 20px; }
          .bar-row { display: flex; align-items: center; margin-bottom: 12px; }
          .bar-label { width: 150px; font-size: 13px; color: #475569; }
          .bar-container { flex: 1; background: #e2e8f0; height: 24px; border-radius: 4px; overflow: hidden; margin: 0 15px; }
          .bar-fill { height: 100%; border-radius: 4px; }
          .bar-value { width: 120px; text-align: right; font-size: 13px; font-weight: 600; color: #1e293b; }
          .bar-percent { width: 60px; text-align: right; font-size: 12px; color: #64748b; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th { background: #f1f5f9; text-align: left; padding: 12px; font-size: 12px; color: #475569; text-transform: uppercase; border-bottom: 2px solid #e2e8f0; }
          td { padding: 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
          tr:hover { background: #f8fafc; }
          .color-dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; margin-right: 8px; }
          .text-right { text-align: right; }
          .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; text-align: center; }
          @media print { 
            body { margin: 20px; } 
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>Kostenarten-Übersicht</h1>
          <div class="subtitle">Verteilung der Ausgaben nach Kategorie</div>
          <div class="date">Erstellt am: ${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
        </div>
        
        <div class="summary-grid">
          <div class="summary-box">
            <div class="label">Gesamtausgaben</div>
            <div class="value">€ ${totalAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</div>
          </div>
          <div class="summary-box">
            <div class="label">Anzahl Kostenarten</div>
            <div class="value blue">${categoryData.length}</div>
          </div>
          <div class="summary-box">
            <div class="label">Anzahl Buchungen</div>
            <div class="value blue">${invoices.length}</div>
          </div>
        </div>

        <div class="chart-section">
          <h2>Verteilung nach Kostenart</h2>
          <div class="bar-chart">
            ${[...categoryData]
              .sort((a, b) => b.value - a.value)
              .map((cat, idx) => {
                const percent = totalAmount > 0 ? (cat.value / totalAmount) * 100 : 0;
                const color = colors[idx % colors.length];
                return `
                  <div class="bar-row">
                    <div class="bar-label">
                      <span class="color-dot" style="background: ${color}"></span>
                      ${cat.name}
                    </div>
                    <div class="bar-container">
                      <div class="bar-fill" style="width: ${percent}%; background: ${color}"></div>
                    </div>
                    <div class="bar-value">€ ${cat.value.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</div>
                    <div class="bar-percent">${percent.toFixed(1)}%</div>
                  </div>
                `;
              }).join('')}
          </div>
        </div>

        <div class="chart-section">
          <h2>Detaillierte Aufstellung</h2>
          <table>
            <thead>
              <tr>
                <th>Kostenart</th>
                <th class="text-right">Betrag</th>
                <th class="text-right">Anteil</th>
                <th class="text-right">Buchungen</th>
              </tr>
            </thead>
            <tbody>
              ${[...categoryData]
                .sort((a, b) => b.value - a.value)
                .map((cat, idx) => {
                  const percent = totalAmount > 0 ? (cat.value / totalAmount) * 100 : 0;
                  const count = invoices.filter(i => (i.category || 'Sonstiges') === cat.name).length;
                  const color = colors[idx % colors.length];
                  return `
                    <tr>
                      <td>
                        <span class="color-dot" style="background: ${color}"></span>
                        ${cat.name}
                      </td>
                      <td class="text-right" style="font-weight: 600">€ ${cat.value.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</td>
                      <td class="text-right">${percent.toFixed(1)}%</td>
                      <td class="text-right">${count}</td>
                    </tr>
                  `;
                }).join('')}
              <tr style="font-weight: bold; background: #f1f5f9">
                <td>Gesamt</td>
                <td class="text-right">€ ${totalAmount.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</td>
                <td class="text-right">100%</td>
                <td class="text-right">${invoices.length}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="footer">
          AxionShell ERP • Kostenarten-Report • ${new Date().toLocaleDateString('de-DE')}
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(printContent);
      printWindow.document.close();
      printWindow.onload = () => {
        printWindow.print();
      };
    }
  };

  // Druckfunktion für Kostenstellen-Übersicht
  const printCostCentersReport = () => {
    const getStatusColor = (used: number, budget: number) => {
      if (budget <= 0) return { bg: '#f1f5f9', text: '#64748b', label: 'Kein Budget' };
      const percent = (used / budget) * 100;
      if (percent > 100) return { bg: '#fef2f2', text: '#dc2626', label: 'Überschritten' };
      if (percent > 90) return { bg: '#fef3c7', text: '#d97706', label: 'Kritisch' };
      if (percent > 70) return { bg: '#fef9c3', text: '#ca8a04', label: 'Warnung' };
      return { bg: '#dcfce7', text: '#16a34a', label: 'OK' };
    };

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Kostenstellen-Übersicht</title>
        <style>
          body { font-family: 'Segoe UI', Arial, sans-serif; margin: 40px; color: #1e293b; }
          .header { border-bottom: 2px solid #0ea5e9; padding-bottom: 20px; margin-bottom: 30px; }
          .header h1 { color: #0ea5e9; margin: 0; font-size: 28px; }
          .header .subtitle { color: #64748b; font-size: 14px; margin-top: 5px; }
          .header .date { color: #64748b; font-size: 12px; margin-top: 10px; }
          .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; margin-bottom: 30px; }
          .summary-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px; text-align: center; }
          .summary-box .label { font-size: 11px; color: #64748b; text-transform: uppercase; }
          .summary-box .value { font-size: 24px; font-weight: bold; color: #1e293b; margin-top: 5px; }
          .summary-box .value.green { color: #10b981; }
          .summary-box .value.red { color: #ef4444; }
          .summary-box .value.blue { color: #0ea5e9; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th { background: #334155; color: white; text-align: left; padding: 12px; font-size: 11px; text-transform: uppercase; }
          th.right { text-align: right; }
          td { padding: 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px; }
          td.right { text-align: right; }
          td.code { font-family: monospace; font-weight: 600; color: #475569; }
          td.name { font-weight: 600; color: #1e293b; }
          tr:nth-child(even) { background: #f8fafc; }
          .status { padding: 4px 8px; border-radius: 4px; font-size: 10px; font-weight: 600; display: inline-block; }
          .progress-bar { width: 100%; height: 8px; background: #e2e8f0; border-radius: 4px; overflow: hidden; margin-top: 4px; }
          .progress-fill { height: 100%; border-radius: 4px; }
          .type-badge { font-size: 9px; padding: 2px 6px; border-radius: 3px; margin-left: 8px; }
          .type-project { background: #dbeafe; color: #1d4ed8; }
          .type-standard { background: #f1f5f9; color: #475569; }
          .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; text-align: center; }
          .total-row { background: #334155 !important; color: white; font-weight: bold; }
          .total-row td { color: white; border: none; }
          @media print { 
            body { margin: 20px; } 
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>Kostenstellen-Übersicht</h1>
          <div class="subtitle">Budget- und Kostenübersicht aller Kostenstellen</div>
          <div class="date">Erstellt am: ${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
        </div>
        
        <div class="summary-grid">
          <div class="summary-box">
            <div class="label">Gesamtbudget</div>
            <div class="value">€ ${totalBudget.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</div>
          </div>
          <div class="summary-box">
            <div class="label">Ist-Kosten</div>
            <div class="value ${totalUsed > totalBudget ? 'red' : ''}">€ ${totalUsed.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</div>
          </div>
          <div class="summary-box">
            <div class="label">Verbleibend</div>
            <div class="value ${(totalBudget - totalUsed) >= 0 ? 'green' : 'red'}">€ ${(totalBudget - totalUsed).toLocaleString('de-DE', { minimumFractionDigits: 2 })}</div>
          </div>
          <div class="summary-box">
            <div class="label">Anzahl Kostenstellen</div>
            <div class="value blue">${allCostCenters.length}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 100px">Nummer</th>
              <th>Bezeichnung</th>
              <th>Typ</th>
              <th class="right">Budget</th>
              <th class="right">Ist-Kosten</th>
              <th class="right">Verbleibend</th>
              <th style="width: 100px">Auslastung</th>
              <th style="width: 90px">Status</th>
            </tr>
          </thead>
          <tbody>
            ${[...allCostCenters]
              .sort((a, b) => {
                const aPercent = a.budget > 0 ? a.used / a.budget : 0;
                const bPercent = b.budget > 0 ? b.used / b.budget : 0;
                return bPercent - aPercent;
              })
              .map(kst => {
                const remaining = kst.budget - kst.used;
                const percent = kst.budget > 0 ? (kst.used / kst.budget) * 100 : 0;
                const status = getStatusColor(kst.used, kst.budget);
                const progressColor = percent > 100 ? '#dc2626' : percent > 90 ? '#d97706' : percent > 70 ? '#ca8a04' : '#16a34a';
                
                return `
                  <tr>
                    <td class="code">${kst.code}</td>
                    <td class="name">${kst.name}</td>
                    <td>
                      <span class="type-badge ${kst.type === 'project' ? 'type-project' : 'type-standard'}">
                        ${kst.type === 'project' ? '🏗️ Projekt' : '🏢 Standard'}
                      </span>
                    </td>
                    <td class="right">€ ${kst.budget.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</td>
                    <td class="right" style="font-weight: 600">€ ${kst.used.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</td>
                    <td class="right" style="color: ${remaining >= 0 ? '#16a34a' : '#dc2626'}; font-weight: 600">
                      € ${remaining.toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                    </td>
                    <td>
                      <div style="text-align: right; font-size: 11px; font-weight: 600">${percent.toFixed(1)}%</div>
                      <div class="progress-bar">
                        <div class="progress-fill" style="width: ${Math.min(percent, 100)}%; background: ${progressColor}"></div>
                      </div>
                    </td>
                    <td>
                      <span class="status" style="background: ${status.bg}; color: ${status.text}">${status.label}</span>
                    </td>
                  </tr>
                `;
              }).join('')}
            <tr class="total-row">
              <td colspan="3" style="font-weight: bold">GESAMT (${allCostCenters.length} Kostenstellen)</td>
              <td class="right">€ ${totalBudget.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</td>
              <td class="right">€ ${totalUsed.toLocaleString('de-DE', { minimumFractionDigits: 2 })}</td>
              <td class="right">€ ${(totalBudget - totalUsed).toLocaleString('de-DE', { minimumFractionDigits: 2 })}</td>
              <td style="text-align: right">${totalBudget > 0 ? ((totalUsed / totalBudget) * 100).toFixed(1) : 0}%</td>
              <td></td>
            </tr>
          </tbody>
        </table>

        <div class="footer">
          AxionShell ERP • Kostenstellen-Report • ${new Date().toLocaleDateString('de-DE')}
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(printContent);
      printWindow.document.close();
      printWindow.onload = () => {
        printWindow.print();
      };
    }
  };

  return (
    <div className="animate-fade-in space-y-6 relative">
       <div className="flex flex-col md:flex-row justify-between items-start md:items-center">
        <div>
            <h1 className="text-2xl font-bold text-slate-800">Buchhaltung & Kostenstellen</h1>
            <p className="text-sm text-slate-500">Gesamtübersicht aller Kostenstellen mit Soll/Haben</p>
        </div>
        <div className="flex bg-white p-1 rounded-lg border border-slate-200 mt-4 md:mt-0 overflow-x-auto">
           <button onClick={() => setActiveTab('journal')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${activeTab === 'journal' ? 'bg-brand-100 text-brand-700' : 'text-slate-500 hover:text-slate-900'}`}>
             Buchungsjournal
           </button>
           <button onClick={() => setActiveTab('cost-centers')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${activeTab === 'cost-centers' ? 'bg-brand-100 text-brand-700' : 'text-slate-500 hover:text-slate-900'}`}>
             Kostenstellen
           </button>
           <button onClick={() => setActiveTab('categories')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${activeTab === 'categories' ? 'bg-brand-100 text-brand-700' : 'text-slate-500 hover:text-slate-900'}`}>
             Kostenarten
           </button>
           <button onClick={() => setActiveTab('comparison')} className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${activeTab === 'comparison' ? 'bg-brand-100 text-brand-700' : 'text-slate-500 hover:text-slate-900'}`}>
             Jahresvergleich
           </button>
        </div>
      </div>

      {/* TAB: BUCHUNGSJOURNAL */}
      {activeTab === 'journal' && (
          <div className="space-y-6 animate-slide-up">
              {/* Soll/Haben Übersicht */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                      <div className="flex items-center justify-between">
                          <div>
                              <p className="text-xs text-slate-500 font-medium">SOLL (Ausgaben)</p>
                              <p className="text-xl font-bold text-red-600">€ {totals.soll.toLocaleString('de-DE', {minimumFractionDigits: 2})}</p>
                          </div>
                          <div className="w-10 h-10 bg-red-50 rounded-full flex items-center justify-center">
                              <TrendingDown className="w-5 h-5 text-red-500" />
                          </div>
                      </div>
                  </div>
                  <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                      <div className="flex items-center justify-between">
                          <div>
                              <p className="text-xs text-slate-500 font-medium">HABEN (Einnahmen)</p>
                              <p className="text-xl font-bold text-green-600">€ {totals.haben.toLocaleString('de-DE', {minimumFractionDigits: 2})}</p>
                          </div>
                          <div className="w-10 h-10 bg-green-50 rounded-full flex items-center justify-center">
                              <TrendingUp className="w-5 h-5 text-green-500" />
                          </div>
                      </div>
                  </div>
                  <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                      <div className="flex items-center justify-between">
                          <div>
                              <p className="text-xs text-slate-500 font-medium">SALDO</p>
                              <p className={`text-xl font-bold ${totals.saldo >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                  € {totals.saldo.toLocaleString('de-DE', {minimumFractionDigits: 2})}
                              </p>
                          </div>
                          <div className={`w-10 h-10 ${totals.saldo >= 0 ? 'bg-green-50' : 'bg-red-50'} rounded-full flex items-center justify-center`}>
                              <ArrowUpDown className={`w-5 h-5 ${totals.saldo >= 0 ? 'text-green-500' : 'text-red-500'}`} />
                          </div>
                      </div>
                  </div>
                  <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                      <div className="flex items-center justify-between">
                          <div>
                              <p className="text-xs text-slate-500 font-medium">BUCHUNGEN</p>
                              <p className="text-xl font-bold text-slate-800">{filteredJournal.length}</p>
                          </div>
                          <div className="w-10 h-10 bg-blue-50 rounded-full flex items-center justify-center">
                              <Database className="w-5 h-5 text-blue-500" />
                          </div>
                      </div>
                  </div>
              </div>

              <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                  {/* Filter Bereich */}
                  <div className="space-y-4 mb-6">
                      <div className="flex flex-wrap items-end gap-4">
                          {/* Suche */}
                          <div className="flex-1 min-w-[200px]">
                              <label className="block text-xs font-medium text-slate-500 mb-1">
                                  <Search className="w-3 h-3 inline mr-1" />Suche (Belegnr./Name)
                              </label>
                              <input 
                                type="text"
                                placeholder="Suchen..."
                                className="w-full text-sm border-slate-200 rounded-lg focus:ring-brand-500 focus:border-brand-500"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                              />
                          </div>
                          
                          {/* Datumsfilter */}
                          <div className="w-40">
                              <label className="block text-xs font-medium text-slate-500 mb-1">
                                  <Calendar className="w-3 h-3 inline mr-1" />Von
                              </label>
                              <input 
                                type="date"
                                className="w-full text-sm border-slate-200 rounded-lg focus:ring-brand-500 focus:border-brand-500"
                                value={dateFrom}
                                onChange={(e) => setDateFrom(e.target.value)}
                              />
                          </div>
                          <div className="w-40">
                              <label className="block text-xs font-medium text-slate-500 mb-1">
                                  <Calendar className="w-3 h-3 inline mr-1" />Bis
                              </label>
                              <input 
                                type="date"
                                className="w-full text-sm border-slate-200 rounded-lg focus:ring-brand-500 focus:border-brand-500"
                                value={dateTo}
                                onChange={(e) => setDateTo(e.target.value)}
                              />
                          </div>

                          {/* Typ Filter */}
                          <div className="w-40">
                              <label className="block text-xs font-medium text-slate-500 mb-1">Typ</label>
                              <select 
                                className="w-full text-sm border-slate-200 rounded-lg focus:ring-brand-500 focus:border-brand-500"
                                value={selectedType}
                                onChange={(e) => setSelectedType(e.target.value as any)}
                              >
                                  <option value="all">Alle</option>
                                  <option value="incoming">Eingang (Soll)</option>
                                  <option value="outgoing">Ausgang (Haben)</option>
                              </select>
                          </div>
                      </div>

                      <div className="flex flex-wrap items-end gap-4">
                          {/* Kostenstelle */}
                          <div className="w-64">
                              <label className="block text-xs font-medium text-slate-500 mb-1">Kostenstelle</label>
                              <select 
                                className="w-full text-sm border-slate-200 rounded-lg focus:ring-brand-500 focus:border-brand-500"
                                value={selectedCostCenter}
                                onChange={(e) => setSelectedCostCenter(e.target.value)}
                              >
                                  <option value="all">Alle Kostenstellen</option>
                                  {allCostCenters.map(cc => (
                                      <option key={cc.id} value={cc.id}>
                                          {cc.code} - {cc.name}
                                      </option>
                                  ))}
                              </select>
                          </div>
                          
                          {/* Kategorie */}
                          <div className="w-48">
                              <label className="block text-xs font-medium text-slate-500 mb-1">Kostenart</label>
                              <select 
                                className="w-full text-sm border-slate-200 rounded-lg focus:ring-brand-500 focus:border-brand-500"
                                value={selectedCategory}
                                onChange={(e) => setSelectedCategory(e.target.value)}
                              >
                                  <option value="all">Alle Kostenarten</option>
                                  {categories.map(cat => (
                                      <option key={cat} value={cat}>{cat}</option>
                                  ))}
                              </select>
                          </div>

                          {/* Reset Button */}
                          <button 
                            onClick={resetFilters}
                            className="px-3 py-2 text-sm text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            Filter zurücksetzen
                          </button>

                          {/* Export Buttons */}
                          <div className="flex space-x-2 ml-auto">
                              <button onClick={handleExportCSV} className="flex items-center px-3 py-2 bg-green-50 text-green-700 hover:bg-green-100 rounded-lg text-sm font-medium border border-green-200 transition-colors">
                                  <FileSpreadsheet className="w-4 h-4 mr-2" /> Excel
                              </button>
                              <button onClick={handleExportPDF} className="flex items-center px-3 py-2 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-sm font-medium border border-red-200 transition-colors">
                                  <FileText className="w-4 h-4 mr-2" /> PDF
                              </button>
                              <div className="relative">
                                  <button 
                                    onClick={() => setShowExportDropdown(!showExportDropdown)}
                                    className="flex items-center px-3 py-2 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg text-sm font-medium border border-slate-200 transition-colors"
                                  >
                                      Buchhaltung <ChevronDown className={`w-3 h-3 ml-1 transition-transform ${showExportDropdown ? 'rotate-180' : ''}`} />
                                  </button>
                                  {showExportDropdown && (
                                    <>
                                      <div className="fixed inset-0 z-10" onClick={() => setShowExportDropdown(false)} />
                                      <div className="absolute right-0 top-full mt-2 w-44 bg-white rounded-lg shadow-xl border border-slate-200 z-20">
                                          <button 
                                            onClick={() => { handleExportBMD(); setShowExportDropdown(false); }} 
                                            className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-50 text-slate-700 rounded-t-lg"
                                          >
                                              🇦🇹 BMD Export
                                          </button>
                                          <button 
                                            onClick={() => { handleExportDATEV(); setShowExportDropdown(false); }} 
                                            className="block w-full text-left px-4 py-2 text-sm hover:bg-slate-50 text-slate-700 rounded-b-lg"
                                          >
                                              🇩🇪 DATEV Export
                                          </button>
                                      </div>
                                    </>
                                  )}
                              </div>
                          </div>
                      </div>
                  </div>

                  {/* Drag & Drop Hinweis */}
                  {draggedCategory && (
                      <div className="mb-4 p-3 bg-purple-50 border border-purple-200 rounded-lg text-sm text-purple-700 flex items-center">
                          <GripVertical className="w-4 h-4 mr-2" />
                          Ziehe "{draggedCategory}" auf eine Buchung, um die Kategorie zuzuweisen
                      </div>
                  )}

                  {/* Results Table */}
                  <div className="overflow-hidden rounded-lg border border-slate-200">
                      <table className="w-full text-sm text-left">
                          <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                              <tr>
                                  <th className="py-3 px-4">Datum</th>
                                  <th className="py-3 px-4">Beleg Nr.</th>
                                  <th className="py-3 px-4">Lieferant/Kunde</th>
                                  <th className="py-3 px-4">S/H</th>
                                  <th className="py-3 px-4">Kostenstelle</th>
                                  <th className="py-3 px-4">Kostenart</th>
                                  <th className="py-3 px-4 text-right">Netto</th>
                                  <th className="py-3 px-4 text-right">MwSt</th>
                                  <th className="py-3 px-4 text-right">Brutto</th>
                                  <th className="py-3 px-4 text-center">Beleg</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                              {filteredJournal.length === 0 ? (
                                  <tr>
                                      <td colSpan={10} className="py-8 text-center text-slate-400">
                                          Keine Buchungen für diesen Filter gefunden.
                                      </td>
                                  </tr>
                              ) : (
                                  filteredJournal.map(inv => {
                                      const entityId = inv.projectId || inv.costCenterId;
                                      const entity = allCostCenters.find(c => c.id === entityId);
                                      const isSplit = inv.allocations && inv.allocations.length > 0;
                                      const net = Number(inv.netAmount) || Number(inv.amount) / 1.2;
                                      const vat = Number(inv.amount) - net;
                                      
                                      return (
                                          <tr 
                                            key={inv.id} 
                                            className={`hover:bg-slate-50 transition-colors ${dragOverInvoice === inv.id ? 'bg-purple-50' : ''}`}
                                            onDragOver={(e) => handleDragOver(e, inv.id)}
                                            onDrop={(e) => handleDrop(e, inv)}
                                            onDragLeave={() => setDragOverInvoice(null)}
                                          >
                                              <td className="py-3 px-4 text-slate-600">{inv.date}</td>
                                              <td className="py-3 px-4 font-mono text-xs text-slate-500">{inv.number}</td>
                                              <td className="py-3 px-4 font-medium text-slate-900">{inv.supplier || inv.customer}</td>
                                              <td className="py-3 px-4">
                                                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${
                                                      inv.type === 'incoming' 
                                                          ? 'bg-red-50 text-red-700 border border-red-200' 
                                                          : 'bg-green-50 text-green-700 border border-green-200'
                                                  }`}>
                                                      {inv.type === 'incoming' ? 'SOLL' : 'HABEN'}
                                                  </span>
                                              </td>
                                              <td className="py-3 px-4">
                                                  {isSplit ? (
                                                       <button 
                                                         onClick={() => setSplitDetailInvoice(inv)}
                                                         className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-purple-50 text-purple-700 border border-purple-100 hover:bg-purple-100 cursor-pointer"
                                                         title="Klicken für Details"
                                                       >
                                                          <Split className="w-3 h-3 mr-1" />
                                                          {inv.allocations!.map(a => allCostCenters.find(c => c.id === a.entityId)?.code || '?').join(' / ')}
                                                       </button>
                                                  ) : (
                                                      <>
                                                          {entity ? (
                                                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                                                                  {entity.type === 'project' ? <HardHat className="w-3 h-3 mr-1" /> : <Building className="w-3 h-3 mr-1" />}
                                                                  {entity.code}
                                                              </span>
                                                          ) : <span className="text-slate-400">-</span>}
                                                      </>
                                                  )}
                                              </td>
                                              <td className="py-3 px-4 text-slate-600">{inv.category || '-'}</td>
                                              <td className="py-3 px-4 text-right text-slate-600">€ {formatEUR(net)}</td>
                                              <td className="py-3 px-4 text-right text-slate-500 text-xs">€ {formatEUR(vat)}</td>
                                              <td className="py-3 px-4 text-right font-bold text-slate-800">€ {formatEUR(Number(inv.amount))}</td>
                                              <td className="py-3 px-4 text-center">
                                                  {inv.fileUrl ? (
                                                      <div className="flex items-center justify-center gap-1">
                                                          <a 
                                                              href={getUploadUrl(inv.fileUrl)} 
                                                              target="_blank" 
                                                              rel="noopener noreferrer"
                                                              className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                              title="Beleg ansehen"
                                                          >
                                                              <Eye className="w-4 h-4" />
                                                          </a>
                                                          <a 
                                                              href={getUploadUrl(inv.fileUrl)} 
                                                              download
                                                              className="p-1.5 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                                                              title="Beleg herunterladen"
                                                          >
                                                              <Download className="w-4 h-4" />
                                                          </a>
                                                      </div>
                                                  ) : (
                                                      <span className="text-slate-300">
                                                          <Paperclip className="w-4 h-4 mx-auto" />
                                                      </span>
                                                  )}
                                              </td>
                                          </tr>
                                      );
                                  })
                              )}
                          </tbody>
                          {filteredJournal.length > 0 && (
                              <tfoot className="bg-slate-50 font-bold text-slate-800">
                                  <tr>
                                      <td colSpan={6} className="py-3 px-4 text-right">Summen:</td>
                                      <td className="py-3 px-4 text-right">
                                          € {formatEUR(filteredJournal.reduce((sum, inv) => sum + (Number(inv.netAmount) || Number(inv.amount)/1.2), 0))}
                                      </td>
                                      <td className="py-3 px-4 text-right text-xs">
                                          € {formatEUR(filteredJournal.reduce((sum, inv) => sum + (Number(inv.amount) - (Number(inv.netAmount) || Number(inv.amount)/1.2)), 0))}
                                      </td>
                                      <td className="py-3 px-4 text-right">
                                          € {formatEUR(filteredJournal.reduce((sum, inv) => sum + Number(inv.amount), 0))}
                                      </td>
                                      <td></td>
                                  </tr>
                              </tfoot>
                          )}
                      </table>
                  </div>
              </div>
          </div>
      )}

      {/* TAB: KOSTENSTELLEN LISTE */}
      {activeTab === 'cost-centers' && (
          <div className="space-y-6 animate-fade-in">
             
             {/* Header mit Drucken-Button */}
             <div className="flex justify-between items-center">
                 <div>
                     <h2 className="text-lg font-semibold text-slate-800">Kostenstellen-Übersicht</h2>
                     <p className="text-sm text-slate-500">Budget- und Kostenübersicht aller Kostenstellen</p>
                 </div>
                 <button 
                     onClick={printCostCentersReport}
                     className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700 transition-colors"
                 >
                     <Printer className="w-4 h-4" />
                     Drucken
                 </button>
             </div>
             
             <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                 <div className="bg-white p-5 rounded-xl shadow-sm border border-slate-100 flex flex-col justify-between">
                    <div>
                        <p className="text-slate-500 text-sm font-medium mb-1">Gesamtkosten (Alle KSt)</p>
                        <h3 className="text-2xl font-bold text-slate-900">€ {totalUsed.toLocaleString()}</h3>
                    </div>
                    <div className="mt-4 h-2 bg-slate-100 rounded-full overflow-hidden">
                       <div className="bg-blue-500 h-full" style={{ width: `${Math.min((totalUsed / totalBudget) * 100, 100)}%` }}></div>
                    </div>
                    <div className="mt-2 flex justify-between text-xs text-slate-500">
                       <span>Budget gesamt: € {totalBudget.toLocaleString()}</span>
                       <span>{totalBudget > 0 ? Math.round((totalUsed / totalBudget) * 100) : 0}%</span>
                    </div>
                 </div>

                 <div className="bg-white p-5 rounded-xl shadow-sm border border-slate-100">
                     <div className="flex justify-between items-center mb-4">
                        <h4 className="font-semibold text-slate-800">Schnellzugriff</h4>
                     </div>
                     <div className="space-y-2">
                        <div className="text-sm text-slate-600 flex justify-between p-2 bg-slate-50 rounded">
                            <span>Aktive Kostenstellen:</span>
                            <span className="font-bold">{allCostCenters.length}</span>
                        </div>
                        <div className="text-sm text-slate-600 flex justify-between p-2 bg-slate-50 rounded">
                            <span>Davon Kritisch (&gt;90%):</span>
                            <span className="font-bold text-red-600">{allCostCenters.filter(c => c.budget > 0 && (c.used/c.budget) > 0.9).length}</span>
                        </div>
                     </div>
                 </div>

                 <div className="bg-white p-5 rounded-xl shadow-sm border border-slate-100 flex flex-col items-center justify-center text-center">
                     <div className="w-12 h-12 bg-blue-50 rounded-full flex items-center justify-center text-brand-600 mb-3">
                        <Tag size={24} />
                     </div>
                     <h4 className="font-bold text-slate-800">Stammdaten</h4>
                     <p className="text-xs text-slate-500 mt-1 mb-4 max-w-[200px]">
                        Neue Kostenstelle anlegen
                     </p>
                     <button 
                        onClick={() => setIsKstModalOpen(true)}
                        className="text-sm bg-brand-600 text-white px-4 py-2 rounded-lg hover:bg-brand-700 flex items-center"
                    >
                        <Plus className="w-3 h-3 mr-1" /> Neue Kostenstelle
                     </button>
                 </div>
             </div>

             {/* Unified List */}
             <div className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                   <h3 className="font-semibold text-slate-800">Alle Kostenstellen</h3>
                </div>
                <table className="w-full text-sm text-left">
                   <thead className="bg-white text-slate-500 font-medium border-b border-slate-200">
                      <tr>
                         <th className="py-4 px-6 w-32">Nummer</th>
                         <th className="py-4 px-6">Bezeichnung</th>
                         <th className="py-4 px-6">Kostenarten (Top)</th>
                         <th className="py-4 px-6 text-right">Budget</th>
                         <th className="py-4 px-6 text-right">Ist</th>
                         <th className="py-4 px-6 w-32">Status</th>
                         <th className="py-4 px-6 text-right">Aktionen</th>
                      </tr>
                   </thead>
                   <tbody className="divide-y divide-slate-100">
                      {allCostCenters.map(kst => (
                         <tr key={kst.id} className="hover:bg-slate-50 transition-colors">
                            <td className="py-4 px-6 font-mono text-slate-600 font-medium">
                                <div className="flex items-center">
                                    {kst.type === 'project' ? <HardHat className="w-4 h-4 mr-2 text-slate-400" /> : <Building className="w-4 h-4 mr-2 text-slate-400" />}
                                    {kst.code}
                                </div>
                            </td>
                            <td className="py-4 px-6 font-medium text-slate-900">{kst.name}</td>
                            <td className="py-4 px-6 text-xs text-slate-500">
                                <div className="flex flex-wrap gap-1">
                                    {getTopCategoriesForKst(kst.id) || '-'}
                                </div>
                            </td>
                            <td className="py-4 px-6 text-right text-slate-500">€ {kst.budget.toLocaleString()}</td>
                            <td className="py-4 px-6 text-right font-bold text-slate-800">€ {kst.used.toLocaleString()}</td>
                            <td className="py-4 px-6">
                               <div className="flex flex-col space-y-1">
                                   <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                                      <div 
                                        className={`h-full ${kst.budget > 0 && kst.used/kst.budget > 0.9 ? 'bg-red-500' : 'bg-green-500'}`} 
                                        style={{ width: `${kst.budget > 0 ? Math.min((kst.used/kst.budget)*100, 100) : 0}%` }}
                                      ></div>
                                   </div>
                               </div>
                            </td>
                            <td className="py-4 px-6 text-right flex justify-end space-x-2">
                                <button onClick={() => switchToInvoices(kst.id)} className="p-1.5 text-xs border border-slate-200 rounded hover:bg-slate-100 text-slate-600 font-medium">Belege</button>
                                {isAdmin && kst.type !== 'project' && (
                                    <button 
                                        onClick={() => onDeleteCostCenter && onDeleteCostCenter(kst.id)}
                                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                )}
                            </td>
                         </tr>
                      ))}
                   </tbody>
                </table>
             </div>
          </div>
      )}

      {/* TAB: KOSTENARTEN */}
      {activeTab === 'categories' && (
          <div className="space-y-6 animate-fade-in">
              {/* Header mit Drucken-Button */}
              <div className="flex justify-between items-center">
                  <div>
                      <h2 className="text-lg font-semibold text-slate-800">Kostenarten-Analyse</h2>
                      <p className="text-sm text-slate-500">Verteilung der Ausgaben nach Kategorie</p>
                  </div>
                  <button 
                      onClick={printCategoriesReport}
                      className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700 transition-colors"
                  >
                      <Printer className="w-4 h-4" />
                      Drucken
                  </button>
              </div>
              
              {/* Zusammenfassung */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                      <p className="text-xs text-slate-500 font-medium">GESAMTAUSGABEN</p>
                      <p className="text-2xl font-bold text-slate-800 mt-1">
                          € {categoryData.reduce((s, c) => s + c.value, 0).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                      </p>
                  </div>
                  <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                      <p className="text-xs text-slate-500 font-medium">KOSTENARTEN</p>
                      <p className="text-2xl font-bold text-brand-600 mt-1">{categoryData.length}</p>
                  </div>
                  <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100">
                      <p className="text-xs text-slate-500 font-medium">BUCHUNGEN</p>
                      <p className="text-2xl font-bold text-brand-600 mt-1">{invoices.length}</p>
                  </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                  <h3 className="font-semibold text-slate-800 mb-6">Verteilung nach Kostenart</h3>
                  <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                              <Pie
                                  data={categoryData}
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={60}
                                  outerRadius={80}
                                  paddingAngle={5}
                                  dataKey="value"
                              >
                                  {categoryData.map((entry, index) => (
                                      <Cell key={`cell-${index}`} fill={['#0ea5e9', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444', '#06b6d4'][index % 6]} />
                                  ))}
                              </Pie>
                              <Tooltip formatter={(value: number) => `€ ${value.toLocaleString()}`} />
                          </PieChart>
                      </ResponsiveContainer>
                  </div>
                  
                  {/* Legende */}
                  <div className="mt-4 grid grid-cols-2 gap-2">
                      {categoryData.slice(0, 6).map((cat, idx) => (
                          <div key={cat.name} className="flex items-center text-xs">
                              <span 
                                  className="w-3 h-3 rounded-full mr-2" 
                                  style={{ background: ['#0ea5e9', '#f59e0b', '#10b981', '#8b5cf6', '#ef4444', '#06b6d4'][idx % 6] }}
                              />
                              <span className="text-slate-600 truncate">{cat.name}</span>
                          </div>
                      ))}
                  </div>
                  
                  <p className="text-xs text-slate-500 mt-4 text-center">
                      <GripVertical className="w-3 h-3 inline mr-1" />
                      Tipp: Ziehe eine Kostenart auf eine Buchung im Journal, um sie zuzuweisen
                  </p>
              </div>

              <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="font-semibold text-slate-800">Verwaltete Kostenarten</h3>
                    <button 
                        onClick={() => setIsCatModalOpen(true)}
                        className="text-xs bg-brand-100 text-brand-700 px-3 py-1 rounded hover:bg-brand-200 flex items-center"
                    >
                        <Plus className="w-3 h-3 mr-1" /> Neu
                    </button>
                  </div>
                  <div className="space-y-2 max-h-[400px] overflow-y-auto">
                      {categories.map(cat => (
                          <div 
                            key={cat} 
                            draggable
                            onDragStart={() => handleDragStart(cat)}
                            onDragEnd={handleDragEnd}
                            className="flex items-center justify-between p-2 bg-slate-50 rounded-lg border border-slate-200 cursor-grab hover:bg-slate-100 group"
                          >
                              <div className="flex items-center">
                                  <GripVertical className="w-4 h-4 text-slate-300 mr-2" />
                                  {editingCategory === cat ? (
                                      <input
                                        type="text"
                                        value={editCatName}
                                        onChange={(e) => setEditCatName(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && handleUpdateCategory(cat)}
                                        className="text-sm border-slate-300 rounded px-2 py-1 w-40"
                                        autoFocus
                                      />
                                  ) : (
                                      <span className="text-sm text-slate-700">{cat}</span>
                                  )}
                              </div>
                              <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  {editingCategory === cat ? (
                                      <button 
                                        onClick={() => handleUpdateCategory(cat)}
                                        className="p-1 text-green-600 hover:bg-green-50 rounded"
                                      >
                                          <Check className="w-4 h-4" />
                                      </button>
                                  ) : (
                                      <button 
                                        onClick={() => { setEditingCategory(cat); setEditCatName(cat); }}
                                        className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded"
                                      >
                                          <Edit2 className="w-4 h-4" />
                                      </button>
                                  )}
                                  <button 
                                    onClick={() => handleDeleteCategory(cat)}
                                    className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                                  >
                                      <Trash2 className="w-4 h-4" />
                                  </button>
                              </div>
                          </div>
                      ))}
                  </div>
              </div>
              </div>
          </div>
      )}

      {/* TAB: JAHRESVERGLEICH */}
      {activeTab === 'comparison' && (
          <div className="space-y-6 animate-fade-in">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                      <h3 className="font-semibold text-slate-800 mb-4">Ausgaben (Soll) - Jahresvergleich</h3>
                      <div className="h-72">
                          <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={yearComparisonData.monthlyData}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `€${(v/1000).toFixed(0)}k`} />
                                  <Tooltip formatter={(value: number) => `€ ${value.toLocaleString()}`} />
                                  <Legend />
                                  <Bar dataKey={yearComparisonData.currentYear} name={`${yearComparisonData.currentYear}`} fill="#0ea5e9" />
                                  <Bar dataKey={yearComparisonData.lastYear} name={`${yearComparisonData.lastYear}`} fill="#94a3b8" />
                              </BarChart>
                          </ResponsiveContainer>
                      </div>
                  </div>

                  <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                      <h3 className="font-semibold text-slate-800 mb-4">Einnahmen (Haben) - Jahresvergleich</h3>
                      <div className="h-72">
                          <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={yearComparisonData.monthlyData}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `€${(v/1000).toFixed(0)}k`} />
                                  <Tooltip formatter={(value: number) => `€ ${value.toLocaleString()}`} />
                                  <Legend />
                                  <Bar dataKey={`${yearComparisonData.currentYear}_out`} name={`${yearComparisonData.currentYear}`} fill="#10b981" />
                                  <Bar dataKey={`${yearComparisonData.lastYear}_out`} name={`${yearComparisonData.lastYear}`} fill="#6ee7b7" />
                              </BarChart>
                          </ResponsiveContainer>
                      </div>
                  </div>
              </div>

              <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
                  <h3 className="font-semibold text-slate-800 mb-4">Jahresübersicht</h3>
                  <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                          <thead className="bg-slate-50 text-slate-500">
                              <tr>
                                  <th className="py-3 px-4 text-left">Kennzahl</th>
                                  <th className="py-3 px-4 text-right">{yearComparisonData.lastYear}</th>
                                  <th className="py-3 px-4 text-right">{yearComparisonData.currentYear}</th>
                                  <th className="py-3 px-4 text-right">Veränderung</th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                              {(() => {
                                  const lastYearIn = invoices.filter(i => i.date.startsWith(String(yearComparisonData.lastYear)) && i.type === 'incoming').reduce((s, i) => s + i.amount, 0);
                                  const currentYearIn = invoices.filter(i => i.date.startsWith(String(yearComparisonData.currentYear)) && i.type === 'incoming').reduce((s, i) => s + i.amount, 0);
                                  const lastYearOut = invoices.filter(i => i.date.startsWith(String(yearComparisonData.lastYear)) && i.type === 'outgoing').reduce((s, i) => s + i.amount, 0);
                                  const currentYearOut = invoices.filter(i => i.date.startsWith(String(yearComparisonData.currentYear)) && i.type === 'outgoing').reduce((s, i) => s + i.amount, 0);
                                  const changeIn = lastYearIn > 0 ? ((currentYearIn - lastYearIn) / lastYearIn * 100) : 0;
                                  const changeOut = lastYearOut > 0 ? ((currentYearOut - lastYearOut) / lastYearOut * 100) : 0;
                                  
                                  return (
                                      <>
                                          <tr>
                                              <td className="py-3 px-4 font-medium">Ausgaben (Soll)</td>
                                              <td className="py-3 px-4 text-right">€ {lastYearIn.toLocaleString('de-DE', {minimumFractionDigits: 2})}</td>
                                              <td className="py-3 px-4 text-right font-bold">€ {currentYearIn.toLocaleString('de-DE', {minimumFractionDigits: 2})}</td>
                                              <td className={`py-3 px-4 text-right font-bold ${changeIn > 0 ? 'text-red-600' : 'text-green-600'}`}>
                                                  {changeIn > 0 ? '+' : ''}{changeIn.toFixed(1)}%
                                              </td>
                                          </tr>
                                          <tr>
                                              <td className="py-3 px-4 font-medium">Einnahmen (Haben)</td>
                                              <td className="py-3 px-4 text-right">€ {lastYearOut.toLocaleString('de-DE', {minimumFractionDigits: 2})}</td>
                                              <td className="py-3 px-4 text-right font-bold">€ {currentYearOut.toLocaleString('de-DE', {minimumFractionDigits: 2})}</td>
                                              <td className={`py-3 px-4 text-right font-bold ${changeOut > 0 ? 'text-green-600' : 'text-red-600'}`}>
                                                  {changeOut > 0 ? '+' : ''}{changeOut.toFixed(1)}%
                                              </td>
                                          </tr>
                                          <tr className="bg-slate-50 font-bold">
                                              <td className="py-3 px-4">Saldo</td>
                                              <td className="py-3 px-4 text-right">€ {(lastYearOut - lastYearIn).toLocaleString('de-DE', {minimumFractionDigits: 2})}</td>
                                              <td className="py-3 px-4 text-right">€ {(currentYearOut - currentYearIn).toLocaleString('de-DE', {minimumFractionDigits: 2})}</td>
                                              <td className="py-3 px-4"></td>
                                          </tr>
                                      </>
                                  );
                              })()}
                          </tbody>
                      </table>
                  </div>
              </div>
          </div>
      )}

      {/* MODAL: Split-Buchung Details */}
      {splitDetailInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden">
              <div className="bg-purple-50 px-6 py-4 border-b border-purple-200 flex justify-between items-center">
                 <h3 className="font-bold text-purple-800 flex items-center">
                    <Split className="w-5 h-5 mr-2" /> Mischbuchung Details
                 </h3>
                 <button onClick={() => setSplitDetailInvoice(null)}><X className="w-5 h-5 text-purple-400" /></button>
              </div>
              <div className="p-6">
                  <div className="mb-4 p-3 bg-slate-50 rounded-lg">
                      <p className="text-sm text-slate-600">Beleg: <span className="font-mono font-bold">{splitDetailInvoice.number}</span></p>
                      <p className="text-sm text-slate-600">Lieferant: <span className="font-bold">{splitDetailInvoice.supplier}</span></p>
                      <p className="text-sm text-slate-600">Gesamtbetrag: <span className="font-bold">€ {formatEUR(Number(splitDetailInvoice.amount))}</span></p>
                  </div>
                  <h4 className="font-semibold text-slate-800 mb-3">Aufteilung:</h4>
                  <div className="space-y-2">
                      {splitDetailInvoice.allocations?.map((alloc, idx) => {
                          const entity = allCostCenters.find(c => c.id === alloc.entityId);
                          return (
                              <div key={idx} className="flex justify-between items-center p-3 bg-slate-50 rounded-lg border border-slate-200">
                                  <div className="flex items-center">
                                      {entity?.type === 'project' ? <HardHat className="w-4 h-4 mr-2 text-slate-400" /> : <Building className="w-4 h-4 mr-2 text-slate-400" />}
                                      <div>
                                          <p className="font-medium text-slate-800">{entity?.code || 'Unbekannt'}</p>
                                          <p className="text-xs text-slate-500">{entity?.name}</p>
                                      </div>
                                  </div>
                                  <div className="text-right">
                                      <p className="font-bold text-slate-800">€ {formatEUR(Number(alloc.amount))}</p>
                                      <p className="text-xs text-slate-500">{((alloc.amount / splitDetailInvoice.amount) * 100).toFixed(0)}%</p>
                                  </div>
                              </div>
                          );
                      })}
                  </div>
              </div>
           </div>
        </div>
      )}

      {/* MODAL: Neue Kostenstelle */}
      {isKstModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
              <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                 <h3 className="font-bold text-slate-800">Neue Kostenstelle anlegen</h3>
                 <button onClick={() => setIsKstModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <div className="p-6 space-y-4">
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Bezeichnung *</label>
                    <input type="text" className="w-full rounded-lg border-slate-300" placeholder="z.B. Marketing" value={newKst.name || ''} onChange={e => setNewKst({...newKst, name: e.target.value})} />
                 </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">KSt-Nummer *</label>
                        <div className="relative">
                            <input type="text" className="w-full rounded-lg border-slate-300 pl-3" placeholder="KST-4000" value={newKst.code || ''} onChange={e => setNewKst({...newKst, code: e.target.value})} />
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1">Prefix 'KST-' wird automatisch ergänzt</p>
                    </div>
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Budget (Jahr)</label>
                        <input type="number" className="w-full rounded-lg border-slate-300" placeholder="0" value={newKst.budget || 0} onChange={e => setNewKst({...newKst, budget: parseFloat(e.target.value)})} />
                    </div>
                 </div>
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Verantwortlich</label>
                    <input type="text" className="w-full rounded-lg border-slate-300" placeholder="Name des Managers" value={newKst.manager || ''} onChange={e => setNewKst({...newKst, manager: e.target.value})} />
                 </div>
                 <button onClick={handleSaveKst} className="w-full bg-brand-600 text-white py-2 rounded-lg font-medium hover:bg-brand-700 mt-2">Speichern</button>
              </div>
           </div>
        </div>
      )}

      {/* MODAL: Neue Kostenart */}
      {isCatModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden">
              <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
                 <h3 className="font-bold text-slate-800">Neue Kostenart</h3>
                 <button onClick={() => setIsCatModalOpen(false)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <div className="p-6 space-y-4">
                 <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">Name der Kostenart</label>
                    <input type="text" className="w-full rounded-lg border-slate-300" placeholder="z.B. Reisekosten" value={newCatName} onChange={e => setNewCatName(e.target.value)} />
                 </div>
                 <button onClick={handleSaveCat} className="w-full bg-brand-600 text-white py-2 rounded-lg font-medium hover:bg-brand-700">Hinzufügen</button>
              </div>
           </div>
        </div>
      )}

    </div>
  );
}

export default Accounting;
