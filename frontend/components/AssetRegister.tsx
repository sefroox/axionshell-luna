import React, { useState, useMemo, useRef } from 'react';
import { Asset, AssetCategory, DepreciationMethod, AFA_TABLE_AUSTRIA, Invoice, Project, CostCenter, CompanySettings } from '../types';
import { Package, Plus, Edit2, Trash2, X, Check, FileText, Calendar, Euro, TrendingDown, AlertTriangle, Download, Filter, Search, Building2, Car, Monitor, Cog, FileCode, Landmark, ChevronDown, ChevronUp, Link2, Calculator, Camera, Image, Upload } from 'lucide-react';
import { getUploadUrl, getApiUrl, authFetch } from '../services/apiService';

interface AssetRegisterProps {
  assets: Asset[];
  invoices: Invoice[];
  projects: Project[];
  costCenters: CostCenter[];
  companySettings: CompanySettings;
  onAddAsset: (asset: Asset) => void;
  onUpdateAsset: (asset: Asset) => void;
  onDeleteAsset: (id: string) => void;
  prefix?: string;
}

// Kategorie-Icons und Labels
const CATEGORY_CONFIG: Record<AssetCategory, { icon: React.ElementType; label: string; color: string }> = {
  immaterielle: { icon: FileCode, label: 'Immaterielle Vermögenswerte', color: 'purple' },
  grundstuecke: { icon: Building2, label: 'Grundstücke', color: 'emerald' },
  gebaeude: { icon: Building2, label: 'Gebäude', color: 'blue' },
  maschinen: { icon: Cog, label: 'Maschinen & Anlagen', color: 'orange' },
  fahrzeuge: { icon: Car, label: 'Fahrzeuge', color: 'red' },
  bga: { icon: Package, label: 'Betriebs- & Geschäftsausstattung', color: 'slate' },
  edv: { icon: Monitor, label: 'EDV-Anlagen', color: 'cyan' },
  finanzanlagen: { icon: Landmark, label: 'Finanzanlagen', color: 'yellow' }
};

// GWG-Grenze Österreich (ab 2023)
const GWG_LIMIT = 1000;

const AssetRegister: React.FC<AssetRegisterProps> = ({
  assets,
  invoices,
  projects,
  costCenters,
  companySettings,
  onAddAsset,
  onUpdateAsset,
  onDeleteAsset,
  prefix = 'nexgen_'
}) => {
  const [filter, setFilter] = useState<'all' | AssetCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [showDisposed, setShowDisposed] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Foto-Upload Funktion
  const handlePhotoUpload = async (assetId: string, file: File) => {
    setUploadingPhoto(assetId);
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        const base64 = (e.target?.result as string).split(',')[1];
        
        const response = await authFetch(`${getApiUrl()}/api/assets/${assetId}/photos?prefix=${prefix}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: file.name,
            file_base64: base64
          })
        });
        
        if (response.ok) {
          const data = await response.json();
          // Asset mit neuem Foto aktualisieren
          const asset = assets.find(a => a.id === assetId);
          if (asset) {
            const updatedPhotos = [...(asset.photos || []), data.path];
            onUpdateAsset({ ...asset, photos: updatedPhotos });
          }
        }
        setUploadingPhoto(null);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error('Foto-Upload Fehler:', err);
      setUploadingPhoto(null);
    }
  };

  // Foto löschen
  const handleDeletePhoto = async (assetId: string, photoPath: string) => {
    if (!confirm('Foto wirklich löschen?')) return;
    
    try {
      const response = await authFetch(`${getApiUrl()}/api/assets/${assetId}/photos?prefix=${prefix}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photo_path: photoPath })
      });
      
      if (response.ok) {
        const asset = assets.find(a => a.id === assetId);
        if (asset && asset.photos) {
          const updatedPhotos = asset.photos.filter(p => p !== photoPath);
          onUpdateAsset({ ...asset, photos: updatedPhotos });
        }
        setSelectedPhoto(null);
      }
    } catch (err) {
      console.error('Foto-Lösch Fehler:', err);
    }
  };

  // Form State
  const [formData, setFormData] = useState<Partial<Asset>>({
    name: '',
    description: '',
    category: 'bga',
    acquisitionDate: new Date().toISOString().split('T')[0],
    acquisitionCost: 0,
    depreciationMethod: 'linear',
    usefulLifeYears: 10,
    residualValue: 0,
    isGWG: false
  });

  // Berechne AfA für ein Asset
  const calculateDepreciation = (asset: Asset, year: number): { annual: number; accumulated: number; bookValue: number } => {
    if (asset.depreciationMethod === 'keine' || asset.category === 'grundstuecke' || asset.category === 'finanzanlagen') {
      return { annual: 0, accumulated: 0, bookValue: asset.acquisitionCost };
    }

    if (asset.isGWG && asset.gwgYear) {
      // GWG wurde bereits komplett abgeschrieben
      if (year >= asset.gwgYear) {
        return { annual: 0, accumulated: asset.acquisitionCost, bookValue: 0 };
      }
      return { annual: 0, accumulated: 0, bookValue: asset.acquisitionCost };
    }

    const acquisitionYear = new Date(asset.acquisitionDate).getFullYear();
    const acquisitionMonth = new Date(asset.acquisitionDate).getMonth();
    
    // Lineare AfA
    const annualRate = (asset.acquisitionCost - (asset.residualValue || 0)) / asset.usefulLifeYears;
    
    // Halbjahres-AfA im Anschaffungsjahr (§ 7 Abs. 2 EStG)
    let yearsUsed = year - acquisitionYear;
    if (yearsUsed < 0) return { annual: 0, accumulated: 0, bookValue: asset.acquisitionCost };
    
    // Im Anschaffungsjahr: Halbjahres-AfA wenn nach 30.6.
    const firstYearFactor = acquisitionMonth >= 6 ? 0.5 : 1;
    
    let accumulated = 0;
    let currentYearAfA = 0;
    
    for (let y = acquisitionYear; y <= year; y++) {
      if (y === acquisitionYear) {
        currentYearAfA = annualRate * firstYearFactor;
      } else if (accumulated + annualRate <= asset.acquisitionCost - (asset.residualValue || 0)) {
        currentYearAfA = annualRate;
      } else {
        currentYearAfA = Math.max(0, asset.acquisitionCost - (asset.residualValue || 0) - accumulated);
      }
      accumulated += currentYearAfA;
    }

    const bookValue = Math.max(asset.residualValue || 0, asset.acquisitionCost - accumulated);
    
    return {
      annual: currentYearAfA,
      accumulated,
      bookValue
    };
  };

  // Gefilterte Assets
  const filteredAssets = useMemo(() => {
    return assets.filter(asset => {
      // Abgegangene ausblenden wenn nicht gewünscht
      if (!showDisposed && asset.disposalDate) return false;
      
      // Kategorie-Filter
      if (filter !== 'all' && asset.category !== filter) return false;
      
      // Suchfilter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        return (
          asset.name.toLowerCase().includes(query) ||
          asset.description?.toLowerCase().includes(query) ||
          asset.serialNumber?.toLowerCase().includes(query) ||
          asset.supplier?.toLowerCase().includes(query)
        );
      }
      
      return true;
    });
  }, [assets, filter, searchQuery, showDisposed]);

  // Statistiken
  const stats = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const activeAssets = assets.filter(a => !a.disposalDate);
    
    const totalAcquisitionCost = activeAssets.reduce((sum, a) => sum + a.acquisitionCost, 0);
    const totalBookValue = activeAssets.reduce((sum, a) => sum + calculateDepreciation(a, currentYear).bookValue, 0);
    const totalAnnualDepreciation = activeAssets.reduce((sum, a) => sum + calculateDepreciation(a, currentYear).annual, 0);
    
    const byCategory: Record<AssetCategory, number> = {
      immaterielle: 0, grundstuecke: 0, gebaeude: 0, maschinen: 0,
      fahrzeuge: 0, bga: 0, edv: 0, finanzanlagen: 0
    };
    
    activeAssets.forEach(a => {
      byCategory[a.category] += calculateDepreciation(a, currentYear).bookValue;
    });
    
    return { totalAcquisitionCost, totalBookValue, totalAnnualDepreciation, byCategory, count: activeAssets.length };
  }, [assets]);

  // Form öffnen
  const openCreateModal = () => {
    setEditingAsset(null);
    setFormData({
      name: '',
      description: '',
      category: 'bga',
      acquisitionDate: new Date().toISOString().split('T')[0],
      acquisitionCost: 0,
      depreciationMethod: 'linear',
      usefulLifeYears: AFA_TABLE_AUSTRIA.bga.defaultYears,
      residualValue: 0,
      isGWG: false,
      invoiceId: '',
      projectId: '',
      costCenterId: ''
    });
    setIsModalOpen(true);
  };

  const openEditModal = (asset: Asset) => {
    setEditingAsset(asset);
    setFormData({ ...asset });
    setIsModalOpen(true);
  };

  // Kategorie ändern -> Nutzungsdauer anpassen
  const handleCategoryChange = (category: AssetCategory) => {
    const afaInfo = AFA_TABLE_AUSTRIA[category];
    setFormData(prev => ({
      ...prev,
      category,
      usefulLifeYears: afaInfo.defaultYears,
      depreciationMethod: afaInfo.defaultYears === 0 ? 'keine' : 'linear'
    }));
  };

  // Anschaffungskosten ändern -> GWG prüfen
  const handleCostChange = (cost: number) => {
    const isGWG = cost > 0 && cost <= GWG_LIMIT;
    setFormData(prev => ({
      ...prev,
      acquisitionCost: cost,
      isGWG
    }));
  };

  // Speichern
  const handleSave = () => {
    if (!formData.name || !formData.acquisitionDate || !formData.acquisitionCost) {
      alert('Bitte alle Pflichtfelder ausfüllen.');
      return;
    }

    const currentYear = new Date().getFullYear();
    const isGWG = formData.acquisitionCost! <= GWG_LIMIT && formData.acquisitionCost! > 0;

    const asset: Asset = {
      id: editingAsset?.id || `asset-${Date.now()}`,
      name: formData.name!,
      description: formData.description,
      category: formData.category as AssetCategory,
      acquisitionDate: formData.acquisitionDate!,
      acquisitionCost: formData.acquisitionCost!,
      invoiceId: formData.invoiceId,
      supplier: formData.supplier,
      serialNumber: formData.serialNumber,
      location: formData.location,
      depreciationMethod: isGWG ? 'keine' : (formData.depreciationMethod as DepreciationMethod),
      usefulLifeYears: isGWG ? 1 : formData.usefulLifeYears!,
      residualValue: formData.residualValue || 0,
      isGWG,
      gwgYear: isGWG ? currentYear : undefined,
      currentBookValue: isGWG ? 0 : formData.acquisitionCost!,
      totalDepreciation: isGWG ? formData.acquisitionCost! : 0,
      annualDepreciation: isGWG ? formData.acquisitionCost! : (formData.acquisitionCost! / formData.usefulLifeYears!),
      projectId: formData.projectId,
      costCenterId: formData.costCenterId,
      createdAt: editingAsset?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (editingAsset) {
      onUpdateAsset(asset);
    } else {
      onAddAsset(asset);
    }

    setIsModalOpen(false);
  };

  // Löschen
  const handleDelete = (asset: Asset) => {
    if (confirm(`Anlage "${asset.name}" wirklich löschen?`)) {
      onDeleteAsset(asset.id);
    }
  };

  // Verknüpfte Rechnung finden
  const getLinkedInvoice = (invoiceId?: string) => {
    if (!invoiceId) return null;
    return invoices.find(inv => inv.id === invoiceId);
  };

  // Verknüpftes Projekt finden
  const getLinkedProject = (projectId?: string) => {
    if (!projectId) return null;
    return projects.find(p => p.id === projectId);
  };

  const currentYear = new Date().getFullYear();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center">
            <Package className="w-7 h-7 mr-3 text-brand-600" />
            Anlagenverzeichnis
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Anlagevermögen verwalten • AfA-Berechnung nach österreichischem Recht
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="bg-brand-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-brand-700 flex items-center shadow-sm"
        >
          <Plus className="w-4 h-4 mr-2" /> Anlage erfassen
        </button>
      </div>

      {/* Statistik-Karten */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Anlagen gesamt</span>
            <Package className="w-5 h-5 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{stats.count}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Anschaffungswert</span>
            <Euro className="w-5 h-5 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">€ {stats.totalAcquisitionCost.toLocaleString('de-DE')}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">Buchwert {currentYear}</span>
            <Calculator className="w-5 h-5 text-blue-500" />
          </div>
          <p className="text-2xl font-bold text-blue-600 mt-2">€ {stats.totalBookValue.toLocaleString('de-DE')}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">AfA {currentYear}</span>
            <TrendingDown className="w-5 h-5 text-orange-500" />
          </div>
          <p className="text-2xl font-bold text-orange-600 mt-2">€ {stats.totalAnnualDepreciation.toLocaleString('de-DE')}</p>
        </div>
      </div>

      {/* Filter & Suche */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex flex-col md:flex-row gap-4">
          {/* Kategorie-Filter */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                filter === 'all' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Alle
            </button>
            {(Object.keys(CATEGORY_CONFIG) as AssetCategory[]).map(cat => {
              const config = CATEGORY_CONFIG[cat];
              const Icon = config.icon;
              const count = assets.filter(a => a.category === cat && !a.disposalDate).length;
              if (count === 0) return null;
              return (
                <button
                  key={cat}
                  onClick={() => setFilter(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center ${
                    filter === cat ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3 h-3 mr-1" />
                  {config.label.split(' ')[0]} ({count})
                </button>
              );
            })}
          </div>

          {/* Suche */}
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Suchen nach Name, Seriennummer, Lieferant..."
              className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg text-sm"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>

          {/* Abgegangene anzeigen */}
          <label className="flex items-center text-sm text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              className="mr-2 rounded border-slate-300"
              checked={showDisposed}
              onChange={e => setShowDisposed(e.target.checked)}
            />
            Abgegangene anzeigen
          </label>
        </div>
      </div>

      {/* Anlagen-Liste */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {filteredAssets.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <Package className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Keine Anlagen gefunden.</p>
            <button onClick={openCreateModal} className="mt-4 text-brand-600 font-medium hover:underline">
              Erste Anlage erfassen →
            </button>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 font-medium border-b">
              <tr>
                <th className="py-3 px-4 text-left">Bezeichnung</th>
                <th className="py-3 px-4 text-left">Kategorie</th>
                <th className="py-3 px-4 text-right">AK</th>
                <th className="py-3 px-4 text-right">Buchwert</th>
                <th className="py-3 px-4 text-center">ND</th>
                <th className="py-3 px-4 text-right">AfA/Jahr</th>
                <th className="py-3 px-4 text-left">Anschaffung</th>
                <th className="py-3 px-4 text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAssets.map(asset => {
                const depr = calculateDepreciation(asset, currentYear);
                const config = CATEGORY_CONFIG[asset.category];
                const Icon = config.icon;
                const linkedInvoice = getLinkedInvoice(asset.invoiceId);
                const linkedProject = getLinkedProject(asset.projectId);
                const isExpanded = expandedId === asset.id;

                return (
                  <React.Fragment key={asset.id}>
                    <tr 
                      className={`hover:bg-slate-50 transition-colors cursor-pointer ${asset.disposalDate ? 'opacity-50' : ''}`}
                      onClick={() => setExpandedId(isExpanded ? null : asset.id)}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center">
                          <span className="font-medium text-slate-900">{asset.name}</span>
                          {asset.isGWG && (
                            <span className="ml-2 px-1.5 py-0.5 bg-green-100 text-green-700 text-xs rounded font-medium">GWG</span>
                          )}
                          {asset.disposalDate && (
                            <span className="ml-2 px-1.5 py-0.5 bg-red-100 text-red-700 text-xs rounded font-medium">Abgang</span>
                          )}
                          {linkedInvoice && <Link2 className="w-3 h-3 ml-2 text-slate-400" title="Mit Rechnung verknüpft" />}
                        </div>
                        {asset.serialNumber && <p className="text-xs text-slate-400 font-mono">{asset.serialNumber}</p>}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`flex items-center text-${config.color}-600`}>
                          <Icon className="w-4 h-4 mr-1" />
                          <span className="text-xs">{config.label.split(' ')[0]}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-medium">€ {asset.acquisitionCost.toLocaleString('de-DE')}</td>
                      <td className="py-3 px-4 text-right font-bold text-blue-600">€ {depr.bookValue.toLocaleString('de-DE')}</td>
                      <td className="py-3 px-4 text-center text-slate-500">{asset.usefulLifeYears > 0 ? `${asset.usefulLifeYears} J` : '-'}</td>
                      <td className="py-3 px-4 text-right text-orange-600">€ {depr.annual.toLocaleString('de-DE')}</td>
                      <td className="py-3 px-4 text-slate-500">{new Date(asset.acquisitionDate).toLocaleDateString('de-AT')}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end space-x-1">
                          <button onClick={(e) => { e.stopPropagation(); openEditModal(asset); }} className="p-1.5 hover:bg-slate-100 rounded text-slate-400 hover:text-blue-600">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); handleDelete(asset); }} className="p-1.5 hover:bg-slate-100 rounded text-slate-400 hover:text-red-600">
                            <Trash2 className="w-4 h-4" />
                          </button>
                          {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-50">
                        <td colSpan={8} className="p-4">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                            {asset.description && (
                              <div>
                                <span className="text-xs font-bold text-slate-500 block">Beschreibung</span>
                                <span className="text-slate-700">{asset.description}</span>
                              </div>
                            )}
                            {asset.supplier && (
                              <div>
                                <span className="text-xs font-bold text-slate-500 block">Lieferant</span>
                                <span className="text-slate-700">{asset.supplier}</span>
                              </div>
                            )}
                            {asset.location && (
                              <div>
                                <span className="text-xs font-bold text-slate-500 block">Standort</span>
                                <span className="text-slate-700">{asset.location}</span>
                              </div>
                            )}
                            {linkedInvoice && (
                              <div>
                                <span className="text-xs font-bold text-slate-500 block">Verknüpfte Rechnung</span>
                                <span className="text-blue-600 font-medium">{linkedInvoice.number} ({linkedInvoice.supplier})</span>
                              </div>
                            )}
                            {linkedProject && (
                              <div>
                                <span className="text-xs font-bold text-slate-500 block">Projekt</span>
                                <span className="text-slate-700">{linkedProject.name}</span>
                              </div>
                            )}
                            <div>
                              <span className="text-xs font-bold text-slate-500 block">Kum. AfA</span>
                              <span className="text-orange-600 font-medium">€ {depr.accumulated.toLocaleString('de-DE')}</span>
                            </div>
                            <div>
                              <span className="text-xs font-bold text-slate-500 block">AfA-Methode</span>
                              <span className="text-slate-700">{asset.isGWG ? 'GWG (Sofortabschr.)' : asset.depreciationMethod === 'linear' ? 'Linear' : 'Keine AfA'}</span>
                            </div>
                            {asset.disposalDate && (
                              <div>
                                <span className="text-xs font-bold text-slate-500 block">Abgang am</span>
                                <span className="text-red-600">{new Date(asset.disposalDate).toLocaleDateString('de-AT')} - {asset.disposalReason}</span>
                              </div>
                            )}
                          </div>
                          
                          {/* FOTOS SEKTION */}
                          <div className="mt-4 pt-4 border-t border-slate-200">
                            <div className="flex items-center justify-between mb-3">
                              <span className="text-xs font-bold text-slate-500 flex items-center">
                                <Camera className="w-4 h-4 mr-1" />
                                Fotos ({asset.photos?.length || 0})
                              </span>
                              <label className="cursor-pointer">
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handlePhotoUpload(asset.id, file);
                                    e.target.value = '';
                                  }}
                                />
                                <span className="flex items-center px-3 py-1.5 bg-blue-600 text-white text-xs rounded-lg hover:bg-blue-700 transition-colors">
                                  {uploadingPhoto === asset.id ? (
                                    <>
                                      <svg className="animate-spin w-3 h-3 mr-1" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                      </svg>
                                      Lädt...
                                    </>
                                  ) : (
                                    <>
                                      <Upload className="w-3 h-3 mr-1" />
                                      Foto hinzufügen
                                    </>
                                  )}
                                </span>
                              </label>
                            </div>
                            
                            {/* Foto-Galerie */}
                            {asset.photos && asset.photos.length > 0 ? (
                              <div className="flex flex-wrap gap-2">
                                {asset.photos.map((photo, idx) => (
                                  <div 
                                    key={idx} 
                                    className="relative group cursor-pointer"
                                    onClick={() => setSelectedPhoto(photo)}
                                  >
                                    <img 
                                      src={`${getUploadUrl()}${photo}`}
                                      alt={`${asset.name} Foto ${idx + 1}`}
                                      className="w-24 h-24 object-cover rounded-lg border border-slate-200 hover:border-blue-400 transition-colors"
                                    />
                                    <button
                                      onClick={(e) => { e.stopPropagation(); handleDeletePhoto(asset.id, photo); }}
                                      className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-xs"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-center py-4 text-slate-400 text-sm border border-dashed border-slate-300 rounded-lg">
                                <Image className="w-8 h-8 mx-auto mb-1 opacity-40" />
                                Noch keine Fotos vorhanden
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal: Anlage erfassen/bearbeiten */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
              <h3 className="font-bold text-slate-800 flex items-center">
                <Package className="w-5 h-5 mr-2 text-brand-600" />
                {editingAsset ? 'Anlage bearbeiten' : 'Neue Anlage erfassen'}
              </h3>
              <button onClick={() => setIsModalOpen(false)}>
                <X className="w-5 h-5 text-slate-400 hover:text-slate-600" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-auto p-6 space-y-6">
              {/* Grunddaten */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-500 mb-1">Bezeichnung *</label>
                  <input
                    type="text"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    placeholder="z.B. MacBook Pro 16 Zoll"
                    value={formData.name || ''}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Kategorie *</label>
                  <select
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.category}
                    onChange={e => handleCategoryChange(e.target.value as AssetCategory)}
                  >
                    {(Object.keys(CATEGORY_CONFIG) as AssetCategory[]).map(cat => (
                      <option key={cat} value={cat}>{CATEGORY_CONFIG[cat].label}</option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-400 mt-1">
                    Standard-ND: {AFA_TABLE_AUSTRIA[formData.category as AssetCategory]?.defaultYears || 0} Jahre
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Anschaffungsdatum *</label>
                  <input
                    type="date"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.acquisitionDate || ''}
                    onChange={e => setFormData({ ...formData, acquisitionDate: e.target.value })}
                  />
                </div>
              </div>

              {/* Kosten */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Anschaffungskosten (€) *</label>
                  <input
                    type="number"
                    step="0.01"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.acquisitionCost || ''}
                    onChange={e => handleCostChange(parseFloat(e.target.value) || 0)}
                  />
                  {formData.acquisitionCost && formData.acquisitionCost > 0 && formData.acquisitionCost <= GWG_LIMIT && (
                    <p className="text-xs text-green-600 mt-1 flex items-center">
                      <Check className="w-3 h-3 mr-1" />
                      GWG - Sofortabschreibung möglich
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Nutzungsdauer (Jahre)</label>
                  <input
                    type="number"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.usefulLifeYears || ''}
                    onChange={e => setFormData({ ...formData, usefulLifeYears: parseInt(e.target.value) || 1 })}
                    disabled={formData.isGWG}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Restwert (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.residualValue || ''}
                    onChange={e => setFormData({ ...formData, residualValue: parseFloat(e.target.value) || 0 })}
                    disabled={formData.isGWG}
                  />
                </div>
              </div>

              {/* AfA-Info */}
              {formData.acquisitionCost && formData.acquisitionCost > 0 && !formData.isGWG && (
                <div className="bg-orange-50 p-4 rounded-lg border border-orange-200">
                  <p className="text-sm text-orange-700">
                    <TrendingDown className="w-4 h-4 inline mr-2" />
                    <strong>Jährliche AfA:</strong> € {((formData.acquisitionCost - (formData.residualValue || 0)) / (formData.usefulLifeYears || 1)).toLocaleString('de-DE', { minimumFractionDigits: 2 })}
                    <span className="text-xs ml-2">(linear, {formData.usefulLifeYears} Jahre)</span>
                  </p>
                </div>
              )}

              {/* Verknüpfungen */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Verknüpfte Eingangsrechnung</label>
                  <select
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.invoiceId || ''}
                    onChange={e => {
                      const inv = invoices.find(i => i.id === e.target.value);
                      setFormData({ 
                        ...formData, 
                        invoiceId: e.target.value,
                        supplier: inv?.supplier || formData.supplier,
                        acquisitionCost: inv?.amount || formData.acquisitionCost
                      });
                    }}
                  >
                    <option value="">-- Keine Verknüpfung --</option>
                    {invoices.filter(inv => inv.type === 'incoming').slice(0, 100).map(inv => (
                      <option key={inv.id} value={inv.id}>
                        {inv.number} - {inv.supplier} (€ {inv.amount?.toLocaleString('de-DE')})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Projekt zuordnen</label>
                  <select
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.projectId || ''}
                    onChange={e => setFormData({ ...formData, projectId: e.target.value })}
                  >
                    <option value="">-- Kein Projekt --</option>
                    {projects.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Zusatzinfos */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Lieferant</label>
                  <input
                    type="text"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.supplier || ''}
                    onChange={e => setFormData({ ...formData, supplier: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Seriennummer / Inventarnr.</label>
                  <input
                    type="text"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.serialNumber || ''}
                    onChange={e => setFormData({ ...formData, serialNumber: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Standort</label>
                  <input
                    type="text"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    placeholder="z.B. Büro Wien, Lager 1"
                    value={formData.location || ''}
                    onChange={e => setFormData({ ...formData, location: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Beschreibung</label>
                  <input
                    type="text"
                    className="w-full border-slate-300 rounded-lg text-sm"
                    value={formData.description || ''}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-6 border-t border-slate-200 bg-slate-50 flex justify-end space-x-3">
              <button
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-slate-600 hover:bg-white rounded-lg text-sm border border-transparent hover:border-slate-300"
              >
                Abbrechen
              </button>
              <button
                onClick={handleSave}
                className="px-6 py-2 bg-brand-600 text-white hover:bg-brand-700 rounded-lg text-sm font-medium flex items-center shadow-lg"
              >
                <Check className="w-4 h-4 mr-2" /> {editingAsset ? 'Speichern' : 'Anlage erfassen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Foto-Lightbox */}
      {selectedPhoto && (
        <div 
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 backdrop-blur-sm"
          onClick={() => setSelectedPhoto(null)}
        >
          <button 
            className="absolute top-4 right-4 text-white/80 hover:text-white p-2"
            onClick={() => setSelectedPhoto(null)}
          >
            <X className="w-8 h-8" />
          </button>
          <img 
            src={`${getUploadUrl()}${selectedPhoto}`}
            alt="Foto Vollansicht"
            className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};

export default AssetRegister;
