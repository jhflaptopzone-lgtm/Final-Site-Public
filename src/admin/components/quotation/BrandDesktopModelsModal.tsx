import React, { useMemo, useState } from 'react';
import {
  X,
  Plus,
  Search,
  Edit3,
  Trash2,
  Server,
  Cpu,
  Check,
  ExternalLink,
  AlertTriangle,
  HardDrive,
  Layers,
  Image as ImageIcon,
} from 'lucide-react';
import { BrandDesktopConfiguration, BrandDesktopModel } from '../../types';
import { useAdminStore } from '../../adminStore';
import {
  BRAND_DESKTOP_BRANDS,
  BRAND_DESKTOP_FORM_FACTORS,
  formatBDT,
} from './quotationHelpers';

interface BrandDesktopModelsModalProps {
  onClose: () => void;
  onUseModelInQuote?: (model: BrandDesktopModel, config?: BrandDesktopConfiguration) => void;
}

interface ModelDraft {
  brand: string;
  customBrand: string;
  series: string;
  shortModel: string;
  modelName: string;
  defaultFormFactor: string;
  defaultMotherboard: string;
  defaultCasing: string;
  defaultPowerSupply: string;
  defaultGraphics: string;
  defaultOperatingSystem: string;
  defaultWarranty: string;
  imageUrl: string;
  referenceUrl: string;
  notes: string;
}

interface ConfigDraft {
  label: string;
  processor: string;
  processorGeneration: string;
  ram: string;
  ssd: string;
  hdd: string;
  graphics: string;
  formFactor: string;
  motherboard: string;
  casing: string;
  powerSupply: string;
  operatingSystem: string;
  warranty: string;
  condition: string;
  defaultSellingPrice: number;
  referenceUrl: string;
}

const emptyModelDraft = (): ModelDraft => ({
  brand: 'HP',
  customBrand: '',
  series: 'ProDesk',
  shortModel: '',
  modelName: '',
  defaultFormFactor: 'Micro Tower',
  defaultMotherboard: 'Original Brand Motherboard',
  defaultCasing: 'Original Brand Tower Casing',
  defaultPowerSupply: 'Original Brand PSU',
  defaultGraphics: 'Intel UHD Graphics',
  defaultOperatingSystem: 'Windows 10 / 11 Pro Ready',
  defaultWarranty: '3 Months Replacement + 1 Year Service',
  imageUrl: '',
  referenceUrl: '',
  notes: '',
});

const emptyConfigDraft = (model?: BrandDesktopModel | null): ConfigDraft => ({
  label: 'Core i5 / 8GB / 256GB SSD',
  processor: 'Intel Core i5',
  processorGeneration: '8th Gen',
  ram: '8GB DDR4',
  ssd: '256GB NVMe SSD',
  hdd: '',
  graphics: model?.defaultGraphics || 'Intel UHD Graphics',
  formFactor: model?.defaultFormFactor || 'Micro Tower',
  motherboard: model?.defaultMotherboard || 'Original Brand Motherboard',
  casing: model?.defaultCasing || 'Original Brand Casing',
  powerSupply: model?.defaultPowerSupply || 'Original Brand PSU',
  operatingSystem: model?.defaultOperatingSystem || 'Windows 10 / 11 Pro Ready',
  warranty: model?.defaultWarranty || '3 Months Replacement + 1 Year Service',
  condition: 'Refurbished / Imported Grade A++',
  defaultSellingPrice: 22500,
  referenceUrl: '',
});

export const BrandDesktopModelsModal: React.FC<BrandDesktopModelsModalProps> = ({
  onClose,
  onUseModelInQuote,
}) => {
  const {
    brandDesktopModels,
    brandDesktopConfigurations,
    addBrandDesktopModel,
    updateBrandDesktopModel,
    deleteBrandDesktopModel,
    addBrandDesktopConfiguration,
    updateBrandDesktopConfiguration,
    deleteBrandDesktopConfiguration,
  } = useAdminStore();

  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedModelId, setSelectedModelId] = useState<string>(
    brandDesktopModels[0]?.id || ''
  );

  // Model Form state
  const [modelFormMode, setModelFormMode] = useState<'none' | 'create' | 'edit'>('none');
  const [modelDraft, setModelDraft] = useState<ModelDraft>(emptyModelDraft());

  // Config Variant Form state
  const [configFormMode, setConfigFormMode] = useState<'none' | 'create' | 'edit'>('none');
  const [editingConfigId, setEditingConfigId] = useState<string | null>(null);
  const [configDraft, setConfigDraft] = useState<ConfigDraft>(emptyConfigDraft(null));

  // Confirm delete state
  const [confirmDeleteModel, setConfirmDeleteModel] = useState<BrandDesktopModel | null>(null);
  const [confirmDeleteConfig, setConfirmDeleteConfig] =
    useState<BrandDesktopConfiguration | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});

  const availableBrands = useMemo(() => {
    const base = new Set<string>(BRAND_DESKTOP_BRANDS as unknown as string[]);
    brandDesktopModels.forEach((m) => {
      if (m.brand?.trim()) base.add(m.brand.trim());
    });
    return Array.from(base);
  }, [brandDesktopModels]);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brandDesktopModels.filter((m) => {
      if (brandFilter !== 'ALL' && m.brand.toLowerCase() !== brandFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        m.modelName.toLowerCase().includes(q) ||
        m.shortModel.toLowerCase().includes(q) ||
        m.brand.toLowerCase().includes(q) ||
        m.series.toLowerCase().includes(q) ||
        m.defaultFormFactor.toLowerCase().includes(q)
      );
    });
  }, [brandDesktopModels, brandFilter, search]);

  const selectedModel = useMemo(
    () =>
      brandDesktopModels.find((m) => m.id === selectedModelId) ||
      filteredModels[0] ||
      null,
    [brandDesktopModels, filteredModels, selectedModelId]
  );

  const selectedModelConfigs = useMemo(() => {
    if (!selectedModel) return [];
    return brandDesktopConfigurations.filter((c) => c.modelId === selectedModel.id);
  }, [brandDesktopConfigurations, selectedModel]);

  const openCreateModel = () => {
    setModelDraft({
      ...emptyModelDraft(),
      brand: brandFilter !== 'ALL' ? brandFilter : 'HP',
    });
    setModelFormMode('create');
    setConfigFormMode('none');
    setBanner(null);
  };

  const openEditModel = (m: BrandDesktopModel) => {
    const isStandardBrand = (BRAND_DESKTOP_BRANDS as readonly string[]).includes(m.brand);
    setModelDraft({
      brand: isStandardBrand ? m.brand : '__CUSTOM__',
      customBrand: isStandardBrand ? '' : m.brand,
      series: m.series || '',
      shortModel: m.shortModel || '',
      modelName: m.modelName || '',
      defaultFormFactor: m.defaultFormFactor || 'Micro Tower',
      defaultMotherboard: m.defaultMotherboard || '',
      defaultCasing: m.defaultCasing || '',
      defaultPowerSupply: m.defaultPowerSupply || '',
      defaultGraphics: m.defaultGraphics || '',
      defaultOperatingSystem: m.defaultOperatingSystem || '',
      defaultWarranty: m.defaultWarranty || '',
      imageUrl: m.imageUrl || '',
      referenceUrl: m.referenceUrl || '',
      notes: m.notes || '',
    });
    setModelFormMode('edit');
    setConfigFormMode('none');
    setBanner(null);
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedBrand =
      modelDraft.brand === '__CUSTOM__'
        ? modelDraft.customBrand.trim()
        : modelDraft.brand.trim();
    const shortModel = modelDraft.shortModel.trim();
    if (!resolvedBrand || !shortModel) {
      setBanner({ type: 'error', text: 'Brand and Short Model name are required.' });
      return;
    }
    const fullName =
      modelDraft.modelName.trim() ||
      (shortModel.toLowerCase().startsWith(resolvedBrand.toLowerCase())
        ? shortModel
        : `${resolvedBrand} ${shortModel}`);

    const payload = {
      brand: resolvedBrand,
      series: modelDraft.series.trim() || shortModel.split(' ')[0] || 'Desktop',
      shortModel,
      modelName: fullName,
      defaultFormFactor: modelDraft.defaultFormFactor.trim() || 'Micro Tower',
      defaultMotherboard: modelDraft.defaultMotherboard.trim() || `${resolvedBrand} Original`,
      defaultCasing:
        modelDraft.defaultCasing.trim() || `${resolvedBrand} Original Tower Casing`,
      defaultPowerSupply: modelDraft.defaultPowerSupply.trim() || `${resolvedBrand} Original PSU`,
      defaultGraphics: modelDraft.defaultGraphics.trim() || 'Intel UHD Graphics',
      defaultOperatingSystem: modelDraft.defaultOperatingSystem.trim() || 'Optional',
      defaultWarranty: modelDraft.defaultWarranty.trim() || '3 Months',
      imageUrl: modelDraft.imageUrl.trim() || undefined,
      referenceUrl: modelDraft.referenceUrl.trim() || undefined,
      notes: modelDraft.notes.trim() || undefined,
    };

    if (modelFormMode === 'create') {
      const created = await addBrandDesktopModel(payload);
      setSelectedModelId(created.id);
      setModelFormMode('none');
      setBanner({
        type: 'success',
        text: `Added ${created.modelName} to Brand Desktop catalog. You can now add its configuration variants.`,
      });
    } else if (modelFormMode === 'edit' && selectedModel) {
      await updateBrandDesktopModel(selectedModel.id, payload);
      setModelFormMode('none');
      setBanner({
        type: 'success',
        text: `Updated ${payload.modelName}.`,
      });
    }
  };

  const openCreateConfig = () => {
    if (!selectedModel) return;
    setEditingConfigId(null);
    setConfigDraft(emptyConfigDraft(selectedModel));
    setConfigFormMode('create');
    setModelFormMode('none');
  };

  const openEditConfig = (cfg: BrandDesktopConfiguration) => {
    setEditingConfigId(cfg.id);
    setConfigDraft({
      label: cfg.label,
      processor: cfg.processor,
      processorGeneration: cfg.processorGeneration,
      ram: cfg.ram,
      ssd: cfg.ssd,
      hdd: cfg.hdd || '',
      graphics: cfg.graphics,
      formFactor: cfg.formFactor,
      motherboard: cfg.motherboard,
      casing: cfg.casing,
      powerSupply: cfg.powerSupply,
      operatingSystem: cfg.operatingSystem,
      warranty: cfg.warranty,
      condition: cfg.condition,
      defaultSellingPrice: Number(cfg.defaultSellingPrice) || 0,
      referenceUrl: cfg.referenceUrl || '',
    });
    setConfigFormMode('edit');
    setModelFormMode('none');
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModel) return;
    if (!configDraft.processor.trim() || !configDraft.ram.trim()) {
      setBanner({ type: 'error', text: 'Processor and RAM are required for a configuration variant.' });
      return;
    }

    const storagePart = [configDraft.ssd.trim(), configDraft.hdd.trim()]
      .filter(Boolean)
      .join(' + ');
    const autoLabel =
      configDraft.label.trim() ||
      [configDraft.processor.trim(), configDraft.ram.trim(), storagePart]
        .filter(Boolean)
        .join(' / ');

    const payload = {
      modelId: selectedModel.id,
      label: autoLabel,
      processor: configDraft.processor.trim(),
      processorGeneration: configDraft.processorGeneration.trim() || 'Standard',
      ram: configDraft.ram.trim(),
      ssd: configDraft.ssd.trim(),
      hdd: configDraft.hdd.trim() || undefined,
      graphics: configDraft.graphics.trim() || selectedModel.defaultGraphics,
      formFactor: configDraft.formFactor.trim() || selectedModel.defaultFormFactor,
      motherboard: configDraft.motherboard.trim() || selectedModel.defaultMotherboard,
      casing: configDraft.casing.trim() || selectedModel.defaultCasing,
      powerSupply: configDraft.powerSupply.trim() || selectedModel.defaultPowerSupply,
      operatingSystem: configDraft.operatingSystem.trim() || 'Optional',
      warranty: configDraft.warranty.trim() || selectedModel.defaultWarranty || '3 Months',
      condition: configDraft.condition.trim() || 'Refurbished / Imported Grade A++',
      defaultSellingPrice: Math.max(0, Number(configDraft.defaultSellingPrice) || 0),
      referenceUrl: configDraft.referenceUrl.trim() || undefined,
    };

    if (configFormMode === 'create') {
      await addBrandDesktopConfiguration(payload);
      setConfigFormMode('none');
      setBanner({
        type: 'success',
        text: `Added configuration variant "${payload.label}" for ${selectedModel.modelName}.`,
      });
    } else if (configFormMode === 'edit' && editingConfigId) {
      await updateBrandDesktopConfiguration(editingConfigId, payload);
      setConfigFormMode('none');
      setEditingConfigId(null);
      setBanner({
        type: 'success',
        text: `Updated configuration variant "${payload.label}".`,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-[55] bg-black/85 backdrop-blur-sm overflow-y-auto flex justify-center items-start p-2 sm:p-5">
      <div className="w-full max-w-6xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-2 text-xs">
        {/* HEADER */}
        <div className="bg-slate-950 px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-amber-400" />
              <span>Brand Desktop / Tower PC Model &amp; Configuration Database</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              Manage HP, Dell, Lenovo, Acer, ASUS &amp; custom Brand PC models with multi-CPU/RAM/SSD configuration variants &amp; pricing.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openCreateModel}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold px-3.5 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Brand / Model</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition"
              aria-label="Close Brand Desktop Manager"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* BANNER */}
        {banner && (
          <div
            className={`px-5 py-2.5 flex items-center justify-between border-b text-xs font-semibold ${
              banner.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* BRAND FILTER BAR */}
        <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBrandFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg font-bold transition whitespace-nowrap ${
                brandFilter === 'ALL'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
              }`}
            >
              All ({brandDesktopModels.length})
            </button>
            {availableBrands.map((b) => {
              const count = brandDesktopModels.filter(
                (m) => m.brand.toLowerCase() === b.toLowerCase()
              ).length;
              const active = brandFilter.toLowerCase() === b.toLowerCase();
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBrandFilter(b)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition whitespace-nowrap ${
                    active
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  {b} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ProDesk 400, OptiPlex, M720..."
              className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* MAIN TWO-COLUMN BODY */}
        <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
          {/* LEFT: MODEL DIRECTORY */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-800 max-h-[600px] overflow-y-auto divide-y divide-slate-800/70 bg-slate-950/30">
            {filteredModels.length === 0 ? (
              <div className="p-6 text-center text-slate-500">
                No matching Brand Desktop models found. Click &ldquo;+ Add Brand / Model&rdquo; to create one.
              </div>
            ) : (
              filteredModels.map((m) => {
                const variantCount = brandDesktopConfigurations.filter(
                  (c) => c.modelId === m.id
                ).length;
                const isSelected = selectedModel?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedModelId(m.id);
                      setModelFormMode('none');
                      setConfigFormMode('none');
                    }}
                    className={`w-full text-left p-3 flex items-center gap-3 transition ${
                      isSelected
                        ? 'bg-amber-500/15 border-r-2 border-amber-400'
                        : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 overflow-hidden">
                      {m.imageUrl && !brokenImageIds[m.id] ? (
                        <img
                          src={m.imageUrl}
                          alt={m.modelName}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImageIds((prev) => ({ ...prev, [m.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Server className="w-5 h-5 text-amber-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-extrabold text-white truncate">{m.modelName}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {m.series} • {m.defaultFormFactor}
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-amber-300">
                        {variantCount} config variant{variantCount === 1 ? '' : 's'}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* RIGHT: MODEL FORM OR SELECTED MODEL + VARIANTS */}
          <div className="lg:col-span-8 p-5 space-y-5 max-h-[600px] overflow-y-auto">
            {modelFormMode !== 'none' ? (
              <form onSubmit={handleSaveModel} className="space-y-4 bg-slate-950/70 border border-slate-800 rounded-2xl p-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <h3 className="font-extrabold text-sm text-amber-300">
                    {modelFormMode === 'create'
                      ? 'Add New Brand Desktop / Tower PC Model'
                      : `Edit Model — ${selectedModel?.modelName}`}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setModelFormMode('none')}
                    className="text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Brand *</label>
                    <select
                      value={modelDraft.brand}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, brand: e.target.value }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      {BRAND_DESKTOP_BRANDS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Custom Brand...</option>
                    </select>
                  </div>

                  {modelDraft.brand === '__CUSTOM__' && (
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1">Custom Brand Name *</label>
                      <input
                        type="text"
                        required
                        value={modelDraft.customBrand}
                        onChange={(e) =>
                          setModelDraft((d) => ({ ...d, customBrand: e.target.value }))
                        }
                        placeholder="e.g. Fujitsu / MSI / Walton"
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Series *</label>
                    <input
                      type="text"
                      value={modelDraft.series}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, series: e.target.value }))
                      }
                      placeholder="ProDesk / OptiPlex / ThinkCentre"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Short Model *</label>
                    <input
                      type="text"
                      required
                      value={modelDraft.shortModel}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, shortModel: e.target.value }))
                      }
                      placeholder="e.g. ProDesk 400 G5"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] text-slate-400 block mb-1">Full Searchable Model Name</label>
                    <input
                      type="text"
                      value={modelDraft.modelName}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, modelName: e.target.value }))
                      }
                      placeholder="Auto-filled if left blank (e.g. HP ProDesk 400 G5)"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Default Form Factor</label>
                    <select
                      value={modelDraft.defaultFormFactor}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, defaultFormFactor: e.target.value }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      {BRAND_DESKTOP_FORM_FACTORS.map((ff) => (
                        <option key={ff} value={ff}>
                          {ff}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Default Motherboard</label>
                    <input
                      type="text"
                      value={modelDraft.defaultMotherboard}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, defaultMotherboard: e.target.value }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Default Casing</label>
                    <input
                      type="text"
                      value={modelDraft.defaultCasing}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, defaultCasing: e.target.value }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Default Power Supply (PSU)</label>
                    <input
                      type="text"
                      value={modelDraft.defaultPowerSupply}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, defaultPowerSupply: e.target.value }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Default Graphics</label>
                    <input
                      type="text"
                      value={modelDraft.defaultGraphics}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, defaultGraphics: e.target.value }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Default OS</label>
                    <input
                      type="text"
                      value={modelDraft.defaultOperatingSystem}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, defaultOperatingSystem: e.target.value }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Default Warranty</label>
                    <input
                      type="text"
                      value={modelDraft.defaultWarranty}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, defaultWarranty: e.target.value }))
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Model Image URL</label>
                    <input
                      type="url"
                      value={modelDraft.imageUrl}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, imageUrl: e.target.value }))
                      }
                      placeholder="https://..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[11px] text-slate-400 block mb-1">Reference Spec Sheet URL</label>
                    <input
                      type="url"
                      value={modelDraft.referenceUrl}
                      onChange={(e) =>
                        setModelDraft((d) => ({ ...d, referenceUrl: e.target.value }))
                      }
                      placeholder="https://support.hp.com/..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setModelFormMode('none')}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>{modelFormMode === 'create' ? 'Save New Model' : 'Update Model'}</span>
                  </button>
                </div>
              </form>
            ) : !selectedModel ? (
              <div className="py-16 text-center text-slate-500">
                Select a Brand Desktop model from the left directory or click &ldquo;+ Add Brand / Model&rdquo;.
              </div>
            ) : (
              <>
                {/* SELECTED MODEL HEADER CARD */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 overflow-hidden">
                      {selectedModel.imageUrl && !brokenImageIds[selectedModel.id] ? (
                        <img
                          src={selectedModel.imageUrl}
                          alt={selectedModel.modelName}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImageIds((prev) => ({ ...prev, [selectedModel.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-600" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 font-bold text-[10px] uppercase">
                          {selectedModel.brand}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-semibold text-[10px]">
                          {selectedModel.defaultFormFactor}
                        </span>
                      </div>
                      <h3 className="text-base font-extrabold text-white">{selectedModel.modelName}</h3>
                      <div className="text-[11px] text-slate-400">
                        Board: {selectedModel.defaultMotherboard} • Casing: {selectedModel.defaultCasing} • PSU:{' '}
                        {selectedModel.defaultPowerSupply}
                      </div>
                      {selectedModel.referenceUrl && (
                        <a
                          href={selectedModel.referenceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Reference Spec URL</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {onUseModelInQuote && (
                      <button
                        type="button"
                        onClick={() => onUseModelInQuote(selectedModel, selectedModelConfigs[0])}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-xl flex items-center gap-1 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Use in Quote</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModel(selectedModel)}
                      className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold px-3 py-1.5 rounded-xl flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-amber-300" />
                      <span>Edit Model</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteModel(selectedModel)}
                      className="bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-semibold px-2.5 py-1.5 rounded-xl flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {/* CONFIGURATION VARIANT CREATE/EDIT FORM */}
                {configFormMode !== 'none' && (
                  <form
                    onSubmit={handleSaveConfig}
                    className="bg-slate-950/80 border border-amber-500/40 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <h4 className="font-extrabold text-amber-300 flex items-center gap-1.5">
                        <Cpu className="w-4 h-4" />
                        <span>
                          {configFormMode === 'create'
                            ? `Add Configuration Variant for ${selectedModel.modelName}`
                            : `Edit Variant — ${configDraft.label}`}
                        </span>
                      </h4>
                      <button
                        type="button"
                        onClick={() => setConfigFormMode('none')}
                        className="text-slate-400 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="text-[10px] text-slate-400 block mb-0.5">
                          Variant Label (shown in selector)
                        </label>
                        <input
                          type="text"
                          value={configDraft.label}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, label: e.target.value }))
                          }
                          placeholder="e.g. Core i5 / 8GB / 256GB SSD"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">
                          Default Selling Price (BDT) *
                        </label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={configDraft.defaultSellingPrice}
                          onChange={(e) =>
                            setConfigDraft((d) => ({
                              ...d,
                              defaultSellingPrice: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-emerald-300 font-mono font-bold text-right"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Processor *</label>
                        <input
                          type="text"
                          required
                          value={configDraft.processor}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, processor: e.target.value }))
                          }
                          placeholder="Intel Core i5"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Processor Generation</label>
                        <input
                          type="text"
                          value={configDraft.processorGeneration}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, processorGeneration: e.target.value }))
                          }
                          placeholder="8th Gen"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">RAM *</label>
                        <input
                          type="text"
                          required
                          value={configDraft.ram}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, ram: e.target.value }))
                          }
                          placeholder="8GB DDR4"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">SSD Storage</label>
                        <input
                          type="text"
                          value={configDraft.ssd}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, ssd: e.target.value }))
                          }
                          placeholder="256GB NVMe SSD"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">HDD Storage (Optional)</label>
                        <input
                          type="text"
                          value={configDraft.hdd}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, hdd: e.target.value }))
                          }
                          placeholder="1TB HDD"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Graphics</label>
                        <input
                          type="text"
                          value={configDraft.graphics}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, graphics: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Form Factor</label>
                        <input
                          type="text"
                          value={configDraft.formFactor}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, formFactor: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Motherboard</label>
                        <input
                          type="text"
                          value={configDraft.motherboard}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, motherboard: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Power Supply</label>
                        <input
                          type="text"
                          value={configDraft.powerSupply}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, powerSupply: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Casing</label>
                        <input
                          type="text"
                          value={configDraft.casing}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, casing: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Operating System</label>
                        <input
                          type="text"
                          value={configDraft.operatingSystem}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, operatingSystem: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Warranty</label>
                        <input
                          type="text"
                          value={configDraft.warranty}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, warranty: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="text-[10px] text-slate-400 block mb-0.5">Condition</label>
                        <input
                          type="text"
                          value={configDraft.condition}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, condition: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Variant Reference URL</label>
                        <input
                          type="url"
                          value={configDraft.referenceUrl}
                          onChange={(e) =>
                            setConfigDraft((d) => ({ ...d, referenceUrl: e.target.value }))
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => setConfigFormMode('none')}
                        className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{configFormMode === 'create' ? 'Save Variant' : 'Update Variant'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* CONFIGURATION VARIANTS LIST */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-amber-400" />
                      <span>Configuration Variants ({selectedModelConfigs.length})</span>
                    </h4>
                    <button
                      type="button"
                      onClick={openCreateConfig}
                      className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Configuration Variant</span>
                    </button>
                  </div>

                  {selectedModelConfigs.length === 0 ? (
                    <div className="border border-dashed border-slate-800 rounded-xl p-6 text-center text-slate-500">
                      No configuration variants defined for this model yet. Click &ldquo;+ Add Configuration Variant&rdquo; to add Core i3/i5/i7 options.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedModelConfigs.map((cfg) => (
                        <div
                          key={cfg.id}
                          className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-white">{cfg.label}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                                {cfg.condition}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                {cfg.processor} ({cfg.processorGeneration})
                              </span>
                              <span>•</span>
                              <span>{cfg.ram}</span>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1">
                                <HardDrive className="w-3 h-3 text-slate-500" />
                                {[cfg.ssd, cfg.hdd].filter(Boolean).join(' + ')}
                              </span>
                              <span>•</span>
                              <span>{cfg.graphics}</span>
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Warranty: {cfg.warranty} | OS: {cfg.operatingSystem} | Form: {cfg.formFactor}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="text-right mr-2">
                              <div className="text-[10px] text-slate-500 uppercase">Default Price</div>
                              <div className="text-sm font-extrabold font-mono text-emerald-400 tabular-nums">
                                {formatBDT(cfg.defaultSellingPrice)}
                              </div>
                            </div>
                            {onUseModelInQuote && (
                              <button
                                type="button"
                                onClick={() => onUseModelInQuote(selectedModel, cfg)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                              >
                                Use
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditConfig(cfg)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700"
                              title="Edit Variant"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteConfig(cfg)}
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30"
                              title="Delete Variant"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* CONFIRM DELETE MODEL MODAL */}
      {confirmDeleteModel && (
        <div className="fixed inset-0 z-[70] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>Delete {confirmDeleteModel.modelName}?</span>
            </div>
            <p className="text-slate-300">
              This will permanently remove <strong>{confirmDeleteModel.modelName}</strong> and all its linked configuration variants from Firestore. Existing saved quotations are not affected.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmDeleteModel(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const name = confirmDeleteModel.modelName;
                  await deleteBrandDesktopModel(confirmDeleteModel.id);
                  setConfirmDeleteModel(null);
                  setSelectedModelId('');
                  setBanner({ type: 'success', text: `Deleted model "${name}".` });
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold"
              >
                Delete Model
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE CONFIG MODAL */}
      {confirmDeleteConfig && (
        <div className="fixed inset-0 z-[70] bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-5 space-y-4 text-xs shadow-2xl">
            <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>Delete Variant?</span>
            </div>
            <p className="text-slate-300">
              Remove configuration variant <strong>{confirmDeleteConfig.label}</strong>?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmDeleteConfig(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const lbl = confirmDeleteConfig.label;
                  await deleteBrandDesktopConfiguration(confirmDeleteConfig.id);
                  setConfirmDeleteConfig(null);
                  setBanner({ type: 'success', text: `Removed variant "${lbl}".` });
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold"
              >
                Delete Variant
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
