import React, { useMemo, useState } from 'react';
import {
  X,
  Laptop,
  Monitor,
  Layers,
  Server,
  Plus,
  Trash2,
  Search,
  Globe,
  RefreshCw,
  ExternalLink,
  Check,
  Sparkles,
  Copy,
  AlertCircle,
  UserCheck,
  Building2,
  ArrowUp,
  ArrowDown,
  Save,
  RotateCcw,
  Sliders,
  Database,
} from 'lucide-react';
import {
  BrandDesktopConfiguration,
  BrandDesktopLineMeta,
  BrandDesktopModel,
  Customer,
  Product,
  Quotation,
  QuotationCategory,
  QuotationLineItem,
  QuotationOnlinePriceRef,
  QuotationStatus,
} from '../../types';
import { useAdminStore } from '../../adminStore';
import { useAdminAuth } from '../../authContext';
import { numberToWordsBDT } from '../SalesInvoiceModal';
import { BrandDesktopModelsModal } from './BrandDesktopModelsModal';
import {
  BRAND_DESKTOP_BRANDS,
  BRAND_DESKTOP_FORM_FACTORS,
  buildDefaultQuotationTerms,
  DESKTOP_COMPONENT_CATEGORIES,
  ensureQuotationPdfRegistered,
  formatBDT,
  formatBrandDesktopSpec,
} from './quotationHelpers';

interface OnlinePriceSuggestionItem {
  retailer: string;
  productName: string;
  brand: string;
  model: string;
  price: number;
  url: string;
  availability: string;
  conditionTag?: 'Brand New' | 'Used / Refurbished' | 'Condition Unspecified';
  checkedAt: string;
  sourceMethod: 'direct_retailer' | 'search_index';
}

interface RetailerLookupStatus {
  retailer: string;
  priority: number;
  status: 'ok' | 'blocked' | 'unavailable' | 'no_match';
  resultCount: number;
  searchUrl: string;
  checkedAt: string;
  message: string;
}

interface PriceLookupResponse {
  ok: boolean;
  query: string;
  checkedAt: string;
  suggestions: OnlinePriceSuggestionItem[];
  summary: {
    lowestPrice: number | null;
    highestPrice: number | null;
    averagePrice: number | null;
    count: number;
  };
  retailerStatuses: RetailerLookupStatus[];
  error?: string;
}

interface QuotationBuilderModalProps {
  initialQuotation?: Quotation | null;
  initialCategory?: QuotationCategory;
  onClose: () => void;
  onSaved: (quotation: Quotation) => void;
}

const makeItemId = () => `qitem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function formatLaptopSpec(p: Product): string {
  const storage = [p.ssd, p.hdd].filter(Boolean).join(' + ') || p.storage || '';
  return [p.processor, p.ram, storage, p.display, p.graphics].filter(Boolean).join(' • ');
}

interface BrandDesktopDraft {
  brand: string;
  shortModel: string;
  modelName: string;
  formFactor: string;
  processor: string;
  processorGeneration: string;
  ram: string;
  ssd: string;
  hdd: string;
  graphics: string;
  motherboard: string;
  casing: string;
  powerSupply: string;
  operatingSystem: string;
  warranty: string;
  condition: string;
  quantity: number;
  sellingPrice: number;
}

const createEmptyBrandDraft = (): BrandDesktopDraft => ({
  brand: 'HP',
  shortModel: '',
  modelName: '',
  formFactor: 'Micro Tower',
  processor: 'Intel Core i5',
  processorGeneration: '8th Gen',
  ram: '8GB DDR4',
  ssd: '256GB SSD',
  hdd: '',
  graphics: 'Intel UHD Graphics',
  motherboard: 'HP Original',
  casing: 'HP Original Tower Casing',
  powerSupply: 'HP Original PSU',
  operatingSystem: 'Optional',
  warranty: '3 Months',
  condition: 'Refurbished / Imported Grade A++',
  quantity: 1,
  sellingPrice: 0,
});

export const QuotationBuilderModal: React.FC<QuotationBuilderModalProps> = ({
  initialQuotation,
  initialCategory = 'laptop',
  onClose,
  onSaved,
}) => {
  const {
    products,
    customers,
    brandDesktopModels,
    brandDesktopConfigurations,
    createQuotation,
    updateQuotation,
  } = useAdminStore();
  const { currentUser } = useAdminAuth();

  const todayStr = new Date().toISOString().slice(0, 10);
  const plus7Str = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const isEditing = Boolean(initialQuotation);
  const isConvertedLocked = initialQuotation?.status === 'converted';

  const [category, setCategory] = useState<QuotationCategory>(
    initialQuotation?.category || initialCategory
  );
  const [status, setStatus] = useState<QuotationStatus>(initialQuotation?.status || 'draft');
  const [quotationDate, setQuotationDate] = useState(initialQuotation?.quotationDate || todayStr);
  const [validUntil, setValidUntil] = useState(initialQuotation?.validUntil || plus7Str);

  // Customer info
  const [customerId, setCustomerId] = useState<string | undefined>(initialQuotation?.customerId);
  const [customerName, setCustomerName] = useState(initialQuotation?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(initialQuotation?.customerPhone || '');
  const [customerEmail, setCustomerEmail] = useState(initialQuotation?.customerEmail || '');
  const [companyName, setCompanyName] = useState(initialQuotation?.companyName || '');
  const [customerAddress, setCustomerAddress] = useState(initialQuotation?.customerAddress || '');
  const [salesBy, setSalesBy] = useState(
    initialQuotation?.salesBy || currentUser?.name || 'Jahid Hasan'
  );
  const [referenceNotes, setReferenceNotes] = useState(initialQuotation?.referenceNotes || '');
  const [showCustomerMatches, setShowCustomerMatches] = useState(false);

  // Items & pricing
  const [items, setItems] = useState<QuotationLineItem[]>(
    initialQuotation?.items?.length
      ? initialQuotation.items.map((it) => ({ ...it }))
      : initialCategory === 'desktop'
        ? [
            {
              id: makeItemId(),
              itemType: 'desktop_component',
              componentCategory: 'Processor (CPU)',
              productSource: 'Manual Entry',
              brand: '',
              model: '',
              productName: '',
              specification: '',
              condition: 'Brand New',
              warranty: '3 Years Official Warranty',
              quantity: 1,
              unitPrice: 0,
              totalPrice: 0,
            },
          ]
        : []
  );

  const [additionalAccessories, setAdditionalAccessories] = useState<number>(
    initialQuotation?.additionalAccessories || 0
  );
  const [assemblyCharge, setAssemblyCharge] = useState<number>(
    initialQuotation?.assemblyCharge || 0
  );
  const [deliveryCharge, setDeliveryCharge] = useState<number>(
    initialQuotation?.deliveryCharge || 0
  );
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>(
    initialQuotation?.discountType || 'fixed'
  );
  const [discountValue, setDiscountValue] = useState<number>(
    initialQuotation?.discountValue || 0
  );
  const [vatEnabled, setVatEnabled] = useState<boolean>(initialQuotation?.vatEnabled || false);
  const [vatPercent, setVatPercent] = useState<number>(initialQuotation?.vatPercent || 5);

  const [termsAndConditions, setTermsAndConditions] = useState<string[]>(
    initialQuotation?.termsAndConditions?.length
      ? initialQuotation.termsAndConditions
      : buildDefaultQuotationTerms(plus7Str)
  );

  // Laptop picker state
  const [laptopSearch, setLaptopSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');

  // Desktop component quick add selector
  const [nextComponentCategory, setNextComponentCategory] = useState<string>(
    DESKTOP_COMPONENT_CATEGORIES[0]
  );

  // Online market price lookup state
  const [priceLookupOpen, setPriceLookupOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [targetRowId, setTargetRowId] = useState<string | null>(null);
  const [lookupAppliesToBrandDraft, setLookupAppliesToBrandDraft] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<PriceLookupResponse | null>(null);
  const [lookupCategoryFallback, setLookupCategoryFallback] = useState<string>('Processor (CPU)');

  // Brand Desktop / Tower PC state
  const [brandDesktopBrandFilter, setBrandDesktopBrandFilter] = useState<string>('ALL');
  const [brandDesktopSearch, setBrandDesktopSearch] = useState('');
  const [showBrandSuggestions, setShowBrandSuggestions] = useState(false);
  const [selectedBrandModel, setSelectedBrandModel] = useState<BrandDesktopModel | null>(null);
  const [selectedBrandConfig, setSelectedBrandConfig] =
    useState<BrandDesktopConfiguration | null>(null);
  const [customizeSpecs, setCustomizeSpecs] = useState(false);
  const [brandDraft, setBrandDraft] = useState<BrandDesktopDraft>(createEmptyBrandDraft());
  const [brandDraftOnlineRef, setBrandDraftOnlineRef] =
    useState<QuotationOnlinePriceRef | undefined>(undefined);
  const [modelsModalOpen, setModelsModalOpen] = useState(false);
  const [expandedBrandRowIds, setExpandedBrandRowIds] = useState<Record<string, boolean>>({});

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => !p.isDeleted),
    [products]
  );

  const brandDesktopBrandsList = useMemo(() => {
    const set = new Set<string>(BRAND_DESKTOP_BRANDS as unknown as string[]);
    brandDesktopModels.forEach((m) => {
      if (m.brand?.trim()) set.add(m.brand.trim());
    });
    return Array.from(set);
  }, [brandDesktopModels]);

  const filteredBrandDesktopModels = useMemo(() => {
    const q = brandDesktopSearch.trim().toLowerCase();
    return brandDesktopModels
      .filter((m) => {
        if (
          brandDesktopBrandFilter !== 'ALL' &&
          m.brand.toLowerCase() !== brandDesktopBrandFilter.toLowerCase()
        ) {
          return false;
        }
        if (!q) return true;
        return (
          m.modelName.toLowerCase().includes(q) ||
          m.shortModel.toLowerCase().includes(q) ||
          m.series.toLowerCase().includes(q) ||
          m.brand.toLowerCase().includes(q) ||
          m.defaultFormFactor.toLowerCase().includes(q)
        );
      })
      .slice(0, 18);
  }, [brandDesktopModels, brandDesktopBrandFilter, brandDesktopSearch]);

  const selectedModelConfigs = useMemo(() => {
    if (!selectedBrandModel) return [];
    return brandDesktopConfigurations.filter((c) => c.modelId === selectedBrandModel.id);
  }, [brandDesktopConfigurations, selectedBrandModel]);

  const filteredInventoryLaptops = useMemo(() => {
    const q = laptopSearch.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 40);
    return activeProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.model.toLowerCase().includes(q) ||
          (p.processor || '').toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [activeProducts, laptopSearch]);

  const customerMatches = useMemo(() => {
    const phoneDigits = customerPhone.replace(/\D/g, '');
    const nameQ = customerName.trim().toLowerCase();
    if (phoneDigits.length < 3 && nameQ.length < 2) return [];
    return customers
      .filter((c) => {
        const cp = (c.phoneNumber || '').replace(/\D/g, '');
        const cn = (c.fullName || '').toLowerCase();
        return (
          (phoneDigits.length >= 3 && cp.includes(phoneDigits)) ||
          (nameQ.length >= 2 && cn.includes(nameQ))
        );
      })
      .slice(0, 6);
  }, [customers, customerPhone, customerName]);

  // Real-time financial calculation
  const pricing = useMemo(() => {
    const productSubtotal = items.reduce((sum, it) => sum + (Number(it.totalPrice) || 0), 0);
    const grossBeforeDiscount =
      productSubtotal +
      (Number(additionalAccessories) || 0) +
      (Number(assemblyCharge) || 0) +
      (Number(deliveryCharge) || 0);

    const rawDiscount =
      discountType === 'percent'
        ? Math.round((productSubtotal * (Number(discountValue) || 0)) / 100)
        : Number(discountValue) || 0;
    const discountAmount = Math.max(0, Math.min(rawDiscount, grossBeforeDiscount));
    const afterDiscount = Math.max(0, grossBeforeDiscount - discountAmount);
    const vatAmount = vatEnabled
      ? Math.round((afterDiscount * (Number(vatPercent) || 0)) / 100)
      : 0;
    const grandTotal = afterDiscount + vatAmount;

    return {
      productSubtotal,
      discountAmount,
      vatAmount,
      grandTotal,
    };
  }, [
    items,
    additionalAccessories,
    assemblyCharge,
    deliveryCharge,
    discountType,
    discountValue,
    vatEnabled,
    vatPercent,
  ]);

  const handleSelectCustomer = (c: Customer) => {
    setCustomerId(c.id);
    setCustomerName(c.fullName || '');
    setCustomerPhone(c.phoneNumber || '');
    setCustomerEmail(c.email || '');
    setCustomerAddress(c.address || c.district || '');
    setShowCustomerMatches(false);
  };

  const handleAddInventoryLaptop = (productOverride?: Product) => {
    const prod = productOverride || activeProducts.find((p) => p.id === selectedProductId);
    if (!prod) return;
    const price = prod.discountPrice && prod.discountPrice > 0 ? prod.discountPrice : prod.sellingPrice;
    const newRow: QuotationLineItem = {
      id: makeItemId(),
      itemType: 'laptop',
      productId: prod.id,
      productSource: 'Inventory',
      brand: prod.brand,
      model: prod.model,
      productName: prod.name,
      specification: formatLaptopSpec(prod),
      condition: prod.condition,
      warranty: prod.warranty || '1 Month Replacement + 5 Years Service',
      quantity: 1,
      unitPrice: Number(price) || 0,
      totalPrice: Number(price) || 0,
    };
    setItems((prev) => [...prev, newRow]);
    setSelectedProductId('');
  };

  const handleAddManualLaptop = () => {
    setItems((prev) => [
      ...prev,
      {
        id: makeItemId(),
        itemType: 'laptop',
        productSource: 'Manual Entry',
        brand: 'HP',
        model: '',
        productName: '',
        specification: 'Processor, RAM, SSD/HDD, Display, Graphics',
        condition: 'Dubai Grade A++',
        warranty: '1 Month Replacement + 5 Years Free Service',
        quantity: 1,
        unitPrice: 0,
        totalPrice: 0,
      },
    ]);
  };

  const handleAddDesktopComponent = (catName: string) => {
    setItems((prev) => [
      ...prev,
      {
        id: makeItemId(),
        itemType: 'desktop_component',
        componentCategory: catName,
        productSource: 'Manual Entry',
        brand: '',
        model: '',
        productName: '',
        specification: '',
        condition: 'Brand New',
        warranty: 'Official Brand Warranty',
        quantity: 1,
        unitPrice: 0,
        totalPrice: 0,
      },
    ]);
  };

  const handleLoadAll15Slots = () => {
    const existingCats = new Set(items.map((it) => it.componentCategory).filter(Boolean));
    const missing = DESKTOP_COMPONENT_CATEGORIES.filter((cat) => !existingCats.has(cat));
    if (missing.length === 0) return;
    const newRows: QuotationLineItem[] = missing.map((cat) => ({
      id: makeItemId(),
      itemType: 'desktop_component',
      componentCategory: cat,
      productSource: 'Manual Entry',
      brand: '',
      model: '',
      productName: '',
      specification: '',
      condition: 'Brand New',
      warranty: 'Official Warranty',
      quantity: 1,
      unitPrice: 0,
      totalPrice: 0,
    }));
    setItems((prev) => [...prev, ...newRows]);
  };

  const updateRowField = (rowId: string, field: keyof QuotationLineItem, value: any) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const next: QuotationLineItem = { ...row, [field]: value };
        if (field === 'quantity' || field === 'unitPrice') {
          const qty = Math.max(1, Number(field === 'quantity' ? value : next.quantity) || 1);
          const price = Math.max(0, Number(field === 'unitPrice' ? value : next.unitPrice) || 0);
          next.quantity = qty;
          next.unitPrice = price;
          next.totalPrice = qty * price;
        }
        return next;
      })
    );
  };

  const moveRow = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIdx];
      next[targetIdx] = temp;
      return next;
    });
  };

  const runOnlinePriceLookup = async (queryText: string) => {
    const clean = queryText.trim();
    if (clean.length < 2) {
      setLookupError('Enter at least 2 characters (e.g. "AMD Ryzen 5 5600G Processor" or "HP EliteBook 840 G6").');
      return;
    }
    setLookupLoading(true);
    setLookupError(null);
    try {
      const resp = await fetch('/api/quotations/price-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: clean }),
      });
      const data = (await resp.json()) as PriceLookupResponse;
      if (!resp.ok || !data.ok) {
        setLookupError(data.error || 'Price lookup request failed.');
      } else {
        setLookupResult(data);
      }
    } catch {
      setLookupError('Could not connect to backend price lookup service.');
    } finally {
      setLookupLoading(false);
    }
  };

  const populateBrandDraftFromModelConfig = (
    model: BrandDesktopModel,
    config?: BrandDesktopConfiguration | null
  ) => {
    setSelectedBrandModel(model);
    setBrandDesktopSearch(model.modelName);
    setShowBrandSuggestions(false);
    setBrandDraftOnlineRef(undefined);

    if (config) {
      setSelectedBrandConfig(config);
      setBrandDraft({
        brand: model.brand,
        shortModel: model.shortModel,
        modelName: model.modelName,
        formFactor: config.formFactor || model.defaultFormFactor,
        processor: config.processor,
        processorGeneration: config.processorGeneration,
        ram: config.ram,
        ssd: config.ssd,
        hdd: config.hdd || '',
        graphics: config.graphics || model.defaultGraphics,
        motherboard: config.motherboard || model.defaultMotherboard,
        casing: config.casing || model.defaultCasing,
        powerSupply: config.powerSupply || model.defaultPowerSupply,
        operatingSystem: config.operatingSystem || model.defaultOperatingSystem || 'Optional',
        warranty: config.warranty || model.defaultWarranty || 'Optional',
        condition: config.condition || 'Refurbished / Imported Grade A++',
        quantity: 1,
        sellingPrice: Number(config.defaultSellingPrice) || 0,
      });
    } else {
      setSelectedBrandConfig(null);
      setBrandDraft({
        brand: model.brand,
        shortModel: model.shortModel,
        modelName: model.modelName,
        formFactor: model.defaultFormFactor,
        processor: 'Intel Core i5',
        processorGeneration: '8th Gen',
        ram: '8GB DDR4',
        ssd: '256GB SSD',
        hdd: '',
        graphics: model.defaultGraphics,
        motherboard: model.defaultMotherboard,
        casing: model.defaultCasing,
        powerSupply: model.defaultPowerSupply,
        operatingSystem: model.defaultOperatingSystem || 'Optional',
        warranty: model.defaultWarranty || 'Optional',
        condition: 'Refurbished / Imported Grade A++',
        quantity: 1,
        sellingPrice: 0,
      });
    }
  };

  const handleSelectBrandModel = (model: BrandDesktopModel) => {
    const configs = brandDesktopConfigurations.filter((c) => c.modelId === model.id);
    const defaultCfg = configs[0] || null;
    populateBrandDraftFromModelConfig(model, defaultCfg);
    setCustomizeSpecs(false);
  };

  const handleResetBrandDraftToDefaults = () => {
    if (!selectedBrandModel) return;
    populateBrandDraftFromModelConfig(selectedBrandModel, selectedBrandConfig);
    setCustomizeSpecs(false);
  };

  const handleAddBrandDesktopToQuote = () => {
    const cleanModelName = brandDraft.modelName.trim() || brandDesktopSearch.trim();
    if (!cleanModelName) {
      setFormError('Select or enter a Brand Desktop model name first.');
      return;
    }

    const meta: BrandDesktopLineMeta = {
      modelId: selectedBrandModel?.id,
      configurationId: selectedBrandConfig?.id,
      formFactor: brandDraft.formFactor.trim(),
      processor: brandDraft.processor.trim(),
      processorGeneration: brandDraft.processorGeneration.trim(),
      ram: brandDraft.ram.trim(),
      ssd: brandDraft.ssd.trim(),
      hdd: brandDraft.hdd.trim() || undefined,
      graphics: brandDraft.graphics.trim(),
      motherboard: brandDraft.motherboard.trim(),
      casing: brandDraft.casing.trim(),
      powerSupply: brandDraft.powerSupply.trim(),
      operatingSystem: brandDraft.operatingSystem.trim(),
    };

    const qty = Math.max(1, Number(brandDraft.quantity) || 1);
    const price = Math.max(0, Number(brandDraft.sellingPrice) || 0);
    const productTitle = brandDraft.formFactor
      ? `${cleanModelName} (${brandDraft.formFactor})`
      : cleanModelName;

    const newRow: QuotationLineItem = {
      id: makeItemId(),
      itemType: 'brand_desktop',
      productSource: selectedBrandModel ? 'Brand Desktop Catalog' : 'Manual Entry',
      brand: brandDraft.brand.trim() || 'Other',
      model: brandDraft.shortModel.trim() || cleanModelName,
      productName: productTitle,
      specification: formatBrandDesktopSpec(meta),
      condition: brandDraft.condition.trim() || undefined,
      warranty: brandDraft.warranty.trim() || undefined,
      quantity: qty,
      unitPrice: price,
      totalPrice: qty * price,
      onlinePriceRef: brandDraftOnlineRef,
      brandDesktopMeta: meta,
    };

    setItems((prev) => [...prev, newRow]);
    setFormError(null);
  };

  const handleResetBrandRowToDefaults = (rowId: string) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.id !== rowId || !row.brandDesktopMeta?.modelId) return row;
        const mdl = brandDesktopModels.find((m) => m.id === row.brandDesktopMeta?.modelId);
        const cfg = brandDesktopConfigurations.find(
          (c) => c.id === row.brandDesktopMeta?.configurationId
        );
        if (!mdl) return row;

        const restoredMeta: BrandDesktopLineMeta = {
          modelId: mdl.id,
          configurationId: cfg?.id,
          formFactor: cfg?.formFactor || mdl.defaultFormFactor,
          processor: cfg?.processor || 'Intel Core i5',
          processorGeneration: cfg?.processorGeneration || '',
          ram: cfg?.ram || '8GB DDR4',
          ssd: cfg?.ssd || '256GB SSD',
          hdd: cfg?.hdd || undefined,
          graphics: cfg?.graphics || mdl.defaultGraphics,
          motherboard: cfg?.motherboard || mdl.defaultMotherboard,
          casing: cfg?.casing || mdl.defaultCasing,
          powerSupply: cfg?.powerSupply || mdl.defaultPowerSupply,
          operatingSystem: cfg?.operatingSystem || mdl.defaultOperatingSystem || 'Optional',
        };
        const unitPrice = cfg ? Number(cfg.defaultSellingPrice) || 0 : row.unitPrice;
        const qty = Math.max(1, Number(row.quantity) || 1);
        return {
          ...row,
          brand: mdl.brand,
          model: mdl.shortModel,
          productName: restoredMeta.formFactor
            ? `${mdl.modelName} (${restoredMeta.formFactor})`
            : mdl.modelName,
          specification: formatBrandDesktopSpec(restoredMeta),
          condition: cfg?.condition || row.condition,
          warranty: cfg?.warranty || mdl.defaultWarranty || row.warranty,
          unitPrice,
          totalPrice: qty * unitPrice,
          brandDesktopMeta: restoredMeta,
        };
      })
    );
  };

  const updateBrandRowMeta = (
    rowId: string,
    field: keyof BrandDesktopLineMeta,
    val: string
  ) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const nextMeta: BrandDesktopLineMeta = {
          ...(row.brandDesktopMeta || {}),
          [field]: val,
        };
        return {
          ...row,
          brandDesktopMeta: nextMeta,
          specification: formatBrandDesktopSpec(nextMeta),
        };
      })
    );
  };

  const openPriceLookupForRow = (row: QuotationLineItem) => {
    const defaultQuery =
      row.itemType === 'brand_desktop'
        ? [row.brand, row.model, row.brandDesktopMeta?.processor]
            .filter(Boolean)
            .join(' ')
            .trim()
        : [row.brand, row.model || row.productName || row.componentCategory]
            .filter(Boolean)
            .join(' ')
            .trim();
    setTargetRowId(row.id);
    setLookupAppliesToBrandDraft(false);
    setLookupQuery(defaultQuery);
    setPriceLookupOpen(true);
    if (defaultQuery.length >= 2) {
      runOnlinePriceLookup(defaultQuery);
    }
  };

  const openPriceLookupForBrandDraft = () => {
    const q = [
      brandDraft.brand,
      brandDraft.shortModel || brandDraft.modelName,
      brandDraft.processor,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    setTargetRowId(null);
    setLookupAppliesToBrandDraft(true);
    setLookupQuery(q || 'HP ProDesk 400 G5');
    setPriceLookupOpen(true);
    if (q.length >= 2) {
      runOnlinePriceLookup(q);
    }
  };

  const applySuggestionPrice = (s: OnlinePriceSuggestionItem) => {
    const priceRef: QuotationOnlinePriceRef = {
      retailer: s.retailer,
      productName: s.productName,
      brand: s.brand,
      model: s.model,
      price: s.price,
      url: s.url,
      availability: s.availability,
      conditionTag: s.conditionTag,
      checkedAt: s.checkedAt,
    };

    if (lookupAppliesToBrandDraft) {
      setBrandDraft((d) => ({ ...d, sellingPrice: s.price }));
      setBrandDraftOnlineRef(priceRef);
      return;
    }

    if (targetRowId && items.some((it) => it.id === targetRowId)) {
      setItems((prev) =>
        prev.map((row) => {
          if (row.id !== targetRowId) return row;
          const nextName = row.productName?.trim() ? row.productName : s.productName;
          const nextBrand = row.brand?.trim() ? row.brand : s.brand;
          const nextModel = row.model?.trim() ? row.model : s.model;
          const qty = Math.max(1, Number(row.quantity) || 1);
          return {
            ...row,
            productName: nextName,
            brand: nextBrand,
            model: nextModel,
            productSource:
              row.productId || row.itemType === 'brand_desktop'
                ? row.productSource
                : 'Online Lookup',
            unitPrice: s.price,
            totalPrice: qty * s.price,
            onlinePriceRef: priceRef,
          };
        })
      );
    } else {
      const isDesktopMode = category === 'desktop' || category === 'mixed';
      const newRow: QuotationLineItem = {
        id: makeItemId(),
        itemType:
          category === 'brand_desktop'
            ? 'brand_desktop'
            : isDesktopMode
            ? 'desktop_component'
            : 'laptop',
        componentCategory: isDesktopMode ? lookupCategoryFallback : undefined,
        productSource: 'Online Lookup',
        brand: s.brand || 'Other',
        model: s.model || s.productName.slice(0, 40),
        productName: s.productName,
        specification: `Reference: ${s.retailer} (${s.availability}${
          s.conditionTag ? `, ${s.conditionTag}` : ''
        })`,
        condition: s.conditionTag || 'Brand New',
        warranty: 'Official Brand Warranty',
        quantity: 1,
        unitPrice: s.price,
        totalPrice: s.price,
        onlinePriceRef: priceRef,
      };
      setItems((prev) => [...prev, newRow]);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!customerName.trim() || !customerPhone.trim()) {
      setFormError('Customer Name and Phone Number are required.');
      return;
    }

    const cleanItems = items
      .filter((it) => it.productName.trim() || it.model.trim() || it.componentCategory)
      .map((it) => ({
        ...it,
        productName: it.productName.trim() || `${it.componentCategory || 'Item'} ${it.model}`.trim(),
        quantity: Math.max(1, Number(it.quantity) || 1),
        unitPrice: Math.max(0, Number(it.unitPrice) || 0),
        totalPrice: Math.max(1, Number(it.quantity) || 1) * Math.max(0, Number(it.unitPrice) || 0),
      }));

    if (cleanItems.length === 0) {
      setFormError('Please add at least one laptop or Desktop PC component to the quotation.');
      return;
    }

    setSaving(true);
    try {
      const collectedRefs = cleanItems
        .map((it) => it.onlinePriceRef)
        .filter((r): r is QuotationOnlinePriceRef => Boolean(r));

      const payload = {
        category,
        status,
        quotationDate,
        validUntil,
        customerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        companyName: companyName.trim() || undefined,
        customerAddress: customerAddress.trim() || 'Dhaka, Bangladesh',
        referenceNotes: referenceNotes.trim() || undefined,
        salesBy: salesBy.trim() || 'Jahid Hasan',
        items: cleanItems,
        productSubtotal: pricing.productSubtotal,
        additionalAccessories: Number(additionalAccessories) || 0,
        assemblyCharge: Number(assemblyCharge) || 0,
        deliveryCharge: Number(deliveryCharge) || 0,
        discountType,
        discountValue: Number(discountValue) || 0,
        discountAmount: pricing.discountAmount,
        vatEnabled,
        vatPercent: Number(vatPercent) || 0,
        vatAmount: pricing.vatAmount,
        grandTotal: pricing.grandTotal,
        termsAndConditions: termsAndConditions.map((t) => t.trim()).filter(Boolean),
        onlinePriceReferences: collectedRefs,
      };

      if (isEditing && initialQuotation) {
        updateQuotation(
          initialQuotation.id,
          payload,
          'Quotation Edited',
          `Updated items (${cleanItems.length}) & pricing (Grand Total: BDT ${Math.round(
            pricing.grandTotal
          ).toLocaleString()}).`
        );
        const updatedSnapshot: Quotation = {
          ...initialQuotation,
          ...payload,
          updatedAt: new Date().toISOString(),
        };
        await ensureQuotationPdfRegistered(updatedSnapshot);
        onSaved(updatedSnapshot);
      } else {
        const created = await createQuotation(payload);
        await ensureQuotationPdfRegistered(created);
        onSaved(created);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm overflow-y-auto flex justify-center items-start p-2 sm:p-5">
      <div className="w-full max-w-6xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-2">
        {/* Modal Header */}
        <div className="bg-slate-950 px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-400" />
              <span>
                {isEditing
                  ? `Edit Quotation — ${initialQuotation?.quotationNumber}`
                  : 'Create Official Quotation'}
              </span>
            </h2>
            <p className="text-[11px] text-slate-400">
              Supports Laptop Quotations, Custom 15-Component Desktop PC Builds &amp; Live BD Retailer Market Price Suggestions.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5 text-xs">
          {isConvertedLocked && (
            <div className="bg-purple-500/15 border border-purple-500/35 text-purple-200 rounded-xl px-4 py-2.5 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-purple-400 shrink-0" />
              <span>
                This quotation was already converted to Invoice{' '}
                <strong className="font-mono">{initialQuotation?.convertedInvoiceNo}</strong>. Core pricing changes should be carefully reviewed.
              </span>
            </div>
          )}

          {formError && (
            <div className="bg-rose-500/15 border border-rose-500/40 text-rose-200 rounded-xl px-4 py-2.5 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* CATEGORY & STATUS BAR */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-slate-950/60 border border-slate-800 rounded-2xl p-4">
            <div className="lg:col-span-6 space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Quotation Category
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'laptop', label: 'Laptop Quote', icon: Laptop },
                    { id: 'desktop', label: 'Custom Desktop PC', icon: Monitor },
                    { id: 'brand_desktop', label: 'Brand Desktop / Tower', icon: Server },
                    { id: 'mixed', label: 'Mixed', icon: Layers },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = category === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategory(tab.id)}
                      className={`px-2.5 py-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                        active
                          ? tab.id === 'brand_desktop'
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                            : 'bg-blue-600 text-white border-blue-500 shadow'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                Quotation Date
              </label>
              <input
                type="date"
                value={quotationDate}
                onChange={(e) => setQuotationDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                Valid Until
              </label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                Status
              </label>
              <select
                value={status}
                disabled={isConvertedLocked}
                onChange={(e) => setStatus(e.target.value as QuotationStatus)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold disabled:opacity-60"
              >
                <option value="draft">Draft</option>
                <option value="pending">Pending</option>
                <option value="sent">Sent</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="expired">Expired</option>
                {status === 'converted' && <option value="converted">Converted</option>}
              </select>
            </div>
          </div>

          {/* CUSTOMER INFORMATION SECTION */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-400" />
                <span>Customer Information (Auto-Links CRM Directory)</span>
              </h3>
              {customerId && (
                <span className="text-[11px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 rounded-lg font-semibold">
                  Linked Customer ID: {customerId.slice(0, 10)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 relative">
              <div>
                <label className="text-slate-400 text-[11px] block mb-1">Phone Number *</label>
                <input
                  type="text"
                  required
                  value={customerPhone}
                  onFocus={() => setShowCustomerMatches(true)}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    setShowCustomerMatches(true);
                  }}
                  placeholder="017XXXXXXXX (auto-suggests existing)"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="text-slate-400 text-[11px] block mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onFocus={() => setShowCustomerMatches(true)}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setShowCustomerMatches(true);
                  }}
                  placeholder="Full Customer Name"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="text-slate-400 text-[11px] block mb-1 flex items-center gap-1">
                  <Building2 className="w-3 h-3" />
                  <span>Company Name (Optional)</span>
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Corporate / Organization Name"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              {showCustomerMatches && customerMatches.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-3 bg-slate-900 border border-blue-500/40 rounded-xl p-2 shadow-xl space-y-1">
                  <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase text-blue-300">
                    <span>Matching Existing Customers — Click to Auto-Fill</span>
                    <button
                      type="button"
                      onClick={() => setShowCustomerMatches(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      Hide
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                    {customerMatches.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectCustomer(c)}
                        className="text-left p-2 rounded-lg bg-slate-950 hover:bg-blue-600/20 border border-slate-800 hover:border-blue-500/40 transition"
                      >
                        <div className="font-bold text-white truncate">{c.fullName}</div>
                        <div className="font-mono text-[11px] text-emerald-400">{c.phoneNumber}</div>
                        <div className="text-[10px] text-slate-400 truncate">{c.address || c.district}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-slate-400 text-[11px] block mb-1">Email Address</label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="customer@email.com"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="text-slate-400 text-[11px] block mb-1">Address</label>
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Dhaka / Delivery Address"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="text-slate-400 text-[11px] block mb-1">Prepared By (Sales Staff)</label>
                <input
                  type="text"
                  value={salesBy}
                  onChange={(e) => setSalesBy(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="text-slate-400 text-[11px] block mb-1">Reference / Client Requirement Notes</label>
                <input
                  type="text"
                  value={referenceNotes}
                  onChange={(e) => setReferenceNotes(e.target.value)}
                  placeholder="e.g. Corporate tender quote, 5x units upgradeable to 16GB RAM, video editing build..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
            </div>
          </div>

          {/* A. LAPTOP QUOTATION PICKER */}
          {(category === 'laptop' || category === 'mixed') && (
            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-300 flex items-center gap-2">
                  <Laptop className="w-4 h-4" />
                  <span>Laptop Quotation — Select From Inventory or Add Manual Laptop</span>
                </h3>
                <button
                  type="button"
                  onClick={handleAddManualLaptop}
                  className="bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Add Manual Laptop</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                <div className="lg:col-span-4 relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={laptopSearch}
                    onChange={(e) => setLaptopSearch(e.target.value)}
                    placeholder="Filter inventory by brand, model, CPU..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-white"
                  />
                </div>
                <div className="lg:col-span-6">
                  <select
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="">-- Choose Laptop from Live Product Database ({filteredInventoryLaptops.length}) --</option>
                    {filteredInventoryLaptops.map((p) => {
                      const effectivePrice = p.discountPrice && p.discountPrice > 0 ? p.discountPrice : p.sellingPrice;
                      return (
                        <option key={p.id} value={p.id}>
                          {p.brand} {p.model} | {p.processor} | {p.ram} | {p.storage} — ৳
                          {effectivePrice.toLocaleString()} (Stock: {p.stockQuantity})
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="lg:col-span-2">
                  <button
                    type="button"
                    onClick={() => handleAddInventoryLaptop()}
                    disabled={!selectedProductId}
                    className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold py-2 px-3 rounded-xl transition flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Laptop</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* B.2 BRAND DESKTOP / TOWER PC QUOTATION CONFIGURATOR */}
          {(category === 'brand_desktop' || category === 'mixed') && (
            <div className="bg-slate-950/70 border border-amber-500/35 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                    <Server className="w-4 h-4" />
                    <span>Brand Desktop / Tower PC Quotation Configurator</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Search HP, Dell, Lenovo, Acer, ASUS or custom Brand Tower models, pick CPU/RAM/SSD configuration variants, customize any spec, or reset to model defaults.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModelsModalOpen(true)}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/35 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Manage Model Database ({brandDesktopModels.length})</span>
                </button>
              </div>

              {/* Brand Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                  Supported Brands:
                </span>
                <button
                  type="button"
                  onClick={() => setBrandDesktopBrandFilter('ALL')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    brandDesktopBrandFilter === 'ALL'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                  }`}
                >
                  All Brands
                </button>
                {brandDesktopBrandsList.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => {
                      setBrandDesktopBrandFilter(b);
                      setShowBrandSuggestions(true);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      brandDesktopBrandFilter.toLowerCase() === b.toLowerCase()
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 border border-slate-800 hover:bg-slate-800'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>

              {/* Smart Model Auto-Suggestion Input */}
              <div className="relative">
                <label className="text-[11px] text-slate-300 font-semibold block mb-1">
                  Smart Brand Desktop Model Search (Type e.g. &ldquo;HP ProDesk 400&rdquo;, &ldquo;OptiPlex 3060&rdquo;, &ldquo;M720&rdquo;)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[260px]">
                    <Search className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={brandDesktopSearch}
                      onFocus={() => setShowBrandSuggestions(true)}
                      onChange={(e) => {
                        setBrandDesktopSearch(e.target.value);
                        setBrandDraft((d) => ({ ...d, modelName: e.target.value }));
                        setShowBrandSuggestions(true);
                      }}
                      placeholder="Type HP ProDesk 400, Dell OptiPlex 3070, Lenovo ThinkCentre M720..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-16 py-2 text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                    {brandDesktopSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setBrandDesktopSearch('');
                          setShowBrandSuggestions(true);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 hover:text-white px-1.5 py-0.5 bg-slate-800 rounded"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBrandSuggestions((s) => !s)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-xl font-semibold whitespace-nowrap"
                  >
                    {showBrandSuggestions ? 'Hide Suggestions' : 'Browse Models'}
                  </button>
                </div>

                {/* Autocomplete Dropdown Suggestions */}
                {showBrandSuggestions && (
                  <div className="mt-1.5 bg-slate-900 border border-amber-500/40 rounded-xl shadow-2xl max-h-64 overflow-y-auto divide-y divide-slate-800">
                    <div className="px-3 py-1.5 bg-slate-950/80 flex items-center justify-between text-[10px] font-bold uppercase text-amber-300 sticky top-0">
                      <span>
                        Matching Brand Desktop Models ({filteredBrandDesktopModels.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowBrandSuggestions(false)}
                        className="text-slate-400 hover:text-white"
                      >
                        Close
                      </button>
                    </div>
                    {filteredBrandDesktopModels.length === 0 ? (
                      <div className="p-4 text-center text-slate-400 text-[11px]">
                        No model matched &ldquo;{brandDesktopSearch}&rdquo;. You can type specs below or add this model in Manage Model Database.
                      </div>
                    ) : (
                      filteredBrandDesktopModels.map((mdl) => {
                        const vCount = brandDesktopConfigurations.filter(
                          (c) => c.modelId === mdl.id
                        ).length;
                        return (
                          <button
                            key={mdl.id}
                            type="button"
                            onClick={() => handleSelectBrandModel(mdl)}
                            className="w-full text-left px-3 py-2 hover:bg-amber-500/15 flex items-center justify-between gap-3 transition"
                          >
                            <div>
                              <div className="font-extrabold text-white">{mdl.modelName}</div>
                              <div className="text-[10px] text-slate-400">
                                {mdl.brand} • {mdl.series} • Form Factor: {mdl.defaultFormFactor} •{' '}
                                {mdl.defaultMotherboard}
                              </div>
                            </div>
                            <span className="text-[10px] font-mono bg-slate-950 border border-slate-700 text-amber-300 px-2 py-0.5 rounded whitespace-nowrap">
                              {vCount} variant{vCount === 1 ? '' : 's'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Configuration Variant Selector */}
              {selectedBrandModel && (
                <div className="space-y-2 bg-slate-900/75 border border-slate-800 rounded-xl p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-bold text-white">
                      Available Configurations for{' '}
                      <span className="text-amber-300">{selectedBrandModel.modelName}</span>
                    </div>
                    <span className="text-[10px] text-slate-400">
                      Select an exact CPU / RAM / Storage configuration to auto-fill specs &amp; price
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {selectedModelConfigs.map((cfg) => {
                      const active = selectedBrandConfig?.id === cfg.id;
                      return (
                        <button
                          key={cfg.id}
                          type="button"
                          onClick={() => {
                            populateBrandDraftFromModelConfig(selectedBrandModel, cfg);
                            setCustomizeSpecs(false);
                          }}
                          className={`text-left p-2.5 rounded-xl border transition ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-white shadow'
                              : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="font-extrabold text-[11px] truncate">{cfg.label}</div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {cfg.processor} ({cfg.processorGeneration}) • {cfg.formFactor}
                          </div>
                          <div className="mt-1 font-mono font-extrabold text-emerald-400 text-xs tabular-nums">
                            {formatBDT(cfg.defaultSellingPrice)}
                          </div>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBrandConfig(null);
                        setCustomizeSpecs(true);
                      }}
                      className={`text-left p-2.5 rounded-xl border border-dashed transition ${
                        !selectedBrandConfig
                          ? 'bg-slate-800 border-amber-400 text-amber-200'
                          : 'bg-slate-950/60 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      <div className="font-bold text-[11px]">Custom Configuration</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Enter custom CPU / RAM / SSD / PSU manually
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* Auto-Populated Specification Preview + Customize & Reset Controls */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-white">
                      {brandDraft.modelName || 'Brand Desktop Specification Draft'}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                      {brandDraft.formFactor}
                    </span>
                    {brandDraftOnlineRef && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                        Market Ref: {brandDraftOnlineRef.retailer} (
                        {formatBDT(brandDraftOnlineRef.price)} •{' '}
                        {brandDraftOnlineRef.conditionTag || 'Check Condition'})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCustomizeSpecs((prev) => !prev)}
                      className={`px-3 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1.5 border transition whitespace-nowrap ${
                        customizeSpecs
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-slate-800 hover:bg-slate-700 text-blue-300 border-slate-700'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>
                        {customizeSpecs ? 'LOCK / VIEW SUMMARY' : 'CUSTOMIZE SPECIFICATION'}
                      </span>
                    </button>

                    {selectedBrandModel && (
                      <button
                        type="button"
                        onClick={handleResetBrandDraftToDefaults}
                        className="px-3 py-1.5 rounded-lg font-bold text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 flex items-center gap-1.5 whitespace-nowrap transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>RESET TO MODEL DEFAULTS</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={openPriceLookupForBrandDraft}
                      className="px-3 py-1.5 rounded-lg font-bold text-[11px] bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40 flex items-center gap-1.5 whitespace-nowrap transition"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Check Market Price</span>
                    </button>
                  </div>
                </div>

                {!customizeSpecs ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">Brand / Model</span>
                      <span className="font-bold text-white">
                        {brandDraft.brand} • {brandDraft.shortModel || brandDraft.modelName || '—'}
                      </span>
                    </div>
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">Processor &amp; Gen</span>
                      <span className="font-bold text-white">
                        {brandDraft.processor}{' '}
                        {brandDraft.processorGeneration
                          ? `(${brandDraft.processorGeneration})`
                          : ''}
                      </span>
                    </div>
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">RAM &amp; Storage</span>
                      <span className="font-bold text-white">
                        {brandDraft.ram} • {[brandDraft.ssd, brandDraft.hdd].filter(Boolean).join(' + ') || 'N/A'}
                      </span>
                    </div>
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">Graphics</span>
                      <span className="font-bold text-white">{brandDraft.graphics || 'Integrated'}</span>
                    </div>
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">Motherboard</span>
                      <span className="font-semibold text-slate-200">{brandDraft.motherboard}</span>
                    </div>
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">Casing &amp; PSU</span>
                      <span className="font-semibold text-slate-200">
                        {brandDraft.casing} • {brandDraft.powerSupply}
                      </span>
                    </div>
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">OS &amp; Warranty</span>
                      <span className="font-semibold text-slate-200">
                        OS: {brandDraft.operatingSystem || 'Optional'} • {brandDraft.warranty || 'Optional'}
                      </span>
                    </div>
                    <div className="bg-slate-950/70 rounded-lg p-2 border border-slate-800">
                      <span className="text-slate-500 block text-[10px]">Condition</span>
                      <span className="font-semibold text-amber-300">{brandDraft.condition}</span>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Brand</label>
                      <input
                        type="text"
                        value={brandDraft.brand}
                        onChange={(e) => setBrandDraft((d) => ({ ...d, brand: e.target.value }))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Model Name *</label>
                      <input
                        type="text"
                        value={brandDraft.modelName}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, modelName: e.target.value }))
                        }
                        placeholder="e.g. HP ProDesk 400 G5"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-semibold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Form Factor</label>
                      <select
                        value={brandDraft.formFactor}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, formFactor: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      >
                        {BRAND_DESKTOP_FORM_FACTORS.map((ff) => (
                          <option key={ff} value={ff}>
                            {ff}
                          </option>
                        ))}
                        {!BRAND_DESKTOP_FORM_FACTORS.includes(brandDraft.formFactor as any) &&
                          brandDraft.formFactor && (
                            <option value={brandDraft.formFactor}>{brandDraft.formFactor}</option>
                          )}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Processor</label>
                      <input
                        type="text"
                        value={brandDraft.processor}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, processor: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Processor Gen</label>
                      <input
                        type="text"
                        value={brandDraft.processorGeneration}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, processorGeneration: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">RAM</label>
                      <input
                        type="text"
                        value={brandDraft.ram}
                        onChange={(e) => setBrandDraft((d) => ({ ...d, ram: e.target.value }))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">SSD</label>
                      <input
                        type="text"
                        value={brandDraft.ssd}
                        onChange={(e) => setBrandDraft((d) => ({ ...d, ssd: e.target.value }))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">HDD (Optional)</label>
                      <input
                        type="text"
                        value={brandDraft.hdd}
                        onChange={(e) => setBrandDraft((d) => ({ ...d, hdd: e.target.value }))}
                        placeholder="e.g. 1TB SATA HDD"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Graphics</label>
                      <input
                        type="text"
                        value={brandDraft.graphics}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, graphics: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Motherboard</label>
                      <input
                        type="text"
                        value={brandDraft.motherboard}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, motherboard: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Casing</label>
                      <input
                        type="text"
                        value={brandDraft.casing}
                        onChange={(e) => setBrandDraft((d) => ({ ...d, casing: e.target.value }))}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Power Supply</label>
                      <input
                        type="text"
                        value={brandDraft.powerSupply}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, powerSupply: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Operating System</label>
                      <input
                        type="text"
                        value={brandDraft.operatingSystem}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, operatingSystem: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">Warranty</label>
                      <input
                        type="text"
                        value={brandDraft.warranty}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, warranty: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Condition</label>
                      <input
                        type="text"
                        value={brandDraft.condition}
                        onChange={(e) =>
                          setBrandDraft((d) => ({ ...d, condition: e.target.value }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    </div>
                  </div>
                )}

                {/* Always-visible Quantity, Selling Price (Manual Editable), and Add to Quotation Action */}
                <div className="pt-2 border-t border-slate-800 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="w-24">
                      <label className="text-[10px] text-slate-400 block mb-0.5">Quantity</label>
                      <input
                        type="number"
                        min={1}
                        value={brandDraft.quantity}
                        onChange={(e) =>
                          setBrandDraft((d) => ({
                            ...d,
                            quantity: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono text-center"
                      />
                    </div>
                    <div className="w-44">
                      <label className="text-[10px] text-slate-400 block mb-0.5">
                        Selling Price per Unit (৳)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={brandDraft.sellingPrice}
                        onChange={(e) =>
                          setBrandDraft((d) => ({
                            ...d,
                            sellingPrice: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-emerald-300 font-mono font-extrabold text-right"
                      />
                    </div>
                    <div className="pb-1.5">
                      <span className="text-[10px] text-slate-500 block">Line Total</span>
                      <span className="font-mono font-extrabold text-white tabular-nums text-sm">
                        {formatBDT(
                          Math.max(1, brandDraft.quantity) * Math.max(0, brandDraft.sellingPrice)
                        )}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddBrandDesktopToQuote}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold px-4 py-2 rounded-xl shadow flex items-center gap-1.5 whitespace-nowrap transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Brand Desktop to Quotation</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* B. DESKTOP PC BUILDER */}
          {(category === 'desktop' || category === 'mixed') && (
            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-2">
                    <Monitor className="w-4 h-4" />
                    <span>Custom Desktop PC Builder (15 Component Categories)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Add custom PC parts even if not listed in your laptop inventory, and query live BD retailer pricing.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLoadAll15Slots}
                  className="bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Load Full 15-Part PC Build Template</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={nextComponentCategory}
                  onChange={(e) => setNextComponentCategory(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold"
                >
                  {DESKTOP_COMPONENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleAddDesktopComponent(nextComponentCategory)}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Component</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetRowId(null);
                    setLookupAppliesToBrandDraft(false);
                    setLookupCategoryFallback(nextComponentCategory);
                    setPriceLookupOpen((prev) => !prev);
                  }}
                  className="bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40 font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 ml-auto"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{priceLookupOpen ? 'Hide BD Online Price Lookup' : 'Open BD Online Price Lookup'}</span>
                </button>
              </div>
            </div>
          )}

          {/* ONLINE MARKET PRICE SUGGESTION PANEL (Star Tech, Ryans, Smart Tech, Computer Source, TechLand) */}
          {priceLookupOpen && (
            <div className="bg-indigo-950/30 border border-indigo-500/40 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold text-indigo-200 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-indigo-400" />
                    <span>Bangladeshi Tech Market Live Price Lookup</span>
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Queries Star Tech, Ryans Computers, Smart Technologies, Computer Source, TechLand BD &amp; Skyland BD. Only applies price when you click &ldquo;Select Price&rdquo;.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPriceLookupOpen(false)}
                  className="text-slate-400 hover:text-white p-1 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      runOnlinePriceLookup(lookupQuery);
                    }
                  }}
                  placeholder="Search model (e.g. AMD Ryzen 5 5600G Processor, Corsair 16GB DDR4, HP EliteBook 840 G6)..."
                  className="flex-1 min-w-[240px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
                {!targetRowId && (category === 'desktop' || category === 'mixed') && (
                  <select
                    value={lookupCategoryFallback}
                    onChange={(e) => setLookupCategoryFallback(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-slate-200"
                  >
                    {DESKTOP_COMPONENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        Target: {c}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => runOnlinePriceLookup(lookupQuery)}
                  disabled={lookupLoading}
                  className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-xl flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${lookupLoading ? 'animate-spin' : ''}`} />
                  <span>{lookupLoading ? 'Checking Retailers...' : lookupResult ? 'Refresh Price' : 'Search Market Prices'}</span>
                </button>
              </div>

              {lookupError && (
                <div className="bg-rose-500/15 border border-rose-500/40 text-rose-200 rounded-xl px-3 py-2 text-[11px]">
                  {lookupError}
                </div>
              )}

              {lookupResult && (
                <div className="space-y-3">
                  {/* Summary Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Lowest Listed Price</div>
                      <div className="text-sm font-extrabold text-emerald-400 font-mono tabular-nums mt-0.5">
                        {lookupResult.summary.lowestPrice ? formatBDT(lookupResult.summary.lowestPrice) : 'N/A'}
                      </div>
                    </div>
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Average Price</div>
                      <div className="text-sm font-extrabold text-blue-400 font-mono tabular-nums mt-0.5">
                        {lookupResult.summary.averagePrice ? formatBDT(lookupResult.summary.averagePrice) : 'N/A'}
                      </div>
                    </div>
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Highest Listed Price</div>
                      <div className="text-sm font-extrabold text-amber-400 font-mono tabular-nums mt-0.5">
                        {lookupResult.summary.highestPrice ? formatBDT(lookupResult.summary.highestPrice) : 'N/A'}
                      </div>
                    </div>
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Checked Timestamp</div>
                      <div className="text-[11px] font-mono text-slate-300 mt-1">
                        {new Date(lookupResult.checkedAt).toLocaleTimeString()} ({lookupResult.summary.count} hits)
                      </div>
                    </div>
                  </div>

                  {/* Retailer Status Transparency Row */}
                  <div className="flex flex-wrap gap-1.5">
                    {lookupResult.retailerStatuses.map((rs) => (
                      <a
                        key={rs.retailer}
                        href={rs.searchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={rs.message}
                        className={`text-[10px] px-2.5 py-1 rounded-lg border flex items-center gap-1 transition ${
                          rs.status === 'ok'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : rs.status === 'blocked'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                              : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        <span className="font-bold">{rs.retailer}:</span>
                        <span>
                          {rs.status === 'ok'
                            ? `${rs.resultCount} found`
                            : rs.status === 'blocked'
                              ? 'Open Direct Link'
                              : rs.status === 'no_match'
                                ? 'No Match'
                                : 'Unavailable'}
                        </span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>

                  {/* Results List */}
                  {lookupResult.suggestions.length === 0 ? (
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-center text-slate-400 text-[11px]">
                      No automated price matches could be parsed directly for &ldquo;{lookupResult.query}&rdquo; (some retailers use anti-bot protection). Click any retailer pill above to inspect live prices on their site or enter the unit price manually.
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-800 bg-slate-950/90 border border-slate-800 rounded-xl">
                      {lookupResult.suggestions.map((s, idx) => (
                        <div
                          key={`${s.retailer}-${idx}`}
                          className="p-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-900/70 transition"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                                {s.retailer}
                              </span>
                              <span className="font-bold text-white truncate">{s.productName}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                              <span>Availability: {s.availability}</span>
                              <span>•</span>
                              <span>Checked: {new Date(s.checkedAt).toLocaleTimeString()}</span>
                              <a
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                              >
                                <span>Product Page</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span className="text-sm font-extrabold font-mono text-emerald-400 tabular-nums">
                              {formatBDT(s.price)}
                            </span>
                            <button
                              type="button"
                              onClick={() => applySuggestionPrice(s)}
                              className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 transition"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{targetRowId ? 'Use Price' : 'Add to Quote'}</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* QUOTATION LINE ITEMS EDITOR */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                Quotation Items &amp; Specifications ({items.length})
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTargetRowId(null);
                    setPriceLookupOpen(true);
                  }}
                  className="text-[11px] bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 border border-indigo-500/35 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Market Price Lookup</span>
                </button>
                {category !== 'laptop' && (
                  <button
                    type="button"
                    onClick={() => handleAddDesktopComponent('Other Accessories')}
                    className="text-[11px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Accessory / Part</span>
                  </button>
                )}
              </div>
            </div>

            {items.length === 0 ? (
              <div className="border border-dashed border-slate-700 rounded-xl p-6 text-center text-slate-400">
                No quotation items added yet. Select a laptop above or add Desktop PC components.
              </div>
            ) : (
              <div className="space-y-2.5">
                {items.map((row, idx) => (
                  <div
                    key={row.id}
                    className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-400">#{idx + 1}</span>
                        {row.itemType === 'brand_desktop' ? (
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35">
                            Brand Desktop / Tower PC
                          </span>
                        ) : row.itemType === 'desktop_component' || row.componentCategory ? (
                          <select
                            value={row.componentCategory || 'Other Accessories'}
                            onChange={(e) => updateRowField(row.id, 'componentCategory', e.target.value)}
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-emerald-300"
                          >
                            {DESKTOP_COMPONENT_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                            Laptop Unit
                          </span>
                        )}
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                          Source: {row.productSource}
                        </span>
                        {row.onlinePriceRef && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                            Ref: {row.onlinePriceRef.retailer} ({formatBDT(row.onlinePriceRef.price)})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {row.itemType === 'brand_desktop' && row.brandDesktopMeta && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBrandRowIds((prev) => ({
                                  ...prev,
                                  [row.id]: !prev[row.id],
                                }))
                              }
                              className="text-[11px] bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/35 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1"
                            >
                              <Sliders className="w-3 h-3" />
                              <span>{expandedBrandRowIds[row.id] ? 'Hide Specs' : 'Edit Specs'}</span>
                            </button>
                            {row.brandDesktopMeta.modelId && (
                              <button
                                type="button"
                                onClick={() => handleResetBrandRowToDefaults(row.id)}
                                className="text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1"
                                title="Reset specifications and price back to model defaults"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Reset Defaults</span>
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openPriceLookupForRow(row)}
                          className="text-[11px] bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40 px-2.5 py-1 rounded-lg font-bold flex items-center gap-1"
                        >
                          <Globe className="w-3 h-3" />
                          <span>Check Market Price</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => moveRow(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
                          title="Move Up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveRow(idx, 1)}
                          disabled={idx === items.length - 1}
                          className="p-1 rounded bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
                          title="Move Down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) => [
                              ...prev,
                              { ...row, id: makeItemId() },
                            ])
                          }
                          className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white"
                          title="Duplicate Item"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((it) => it.id !== row.id))}
                          className="p-1 rounded bg-rose-500/15 text-rose-400 hover:bg-rose-500/25"
                          title="Remove Component"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-4">
                        <label className="text-[10px] text-slate-400 block mb-0.5">Product Name *</label>
                        <input
                          type="text"
                          value={row.productName}
                          onChange={(e) => updateRowField(row.id, 'productName', e.target.value)}
                          placeholder={
                            row.componentCategory
                              ? `e.g. ${row.componentCategory} model name`
                              : 'e.g. HP EliteBook 840 G6'
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-semibold"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] text-slate-400 block mb-0.5">Brand</label>
                        <input
                          type="text"
                          value={row.brand}
                          onChange={(e) => updateRowField(row.id, 'brand', e.target.value)}
                          placeholder="HP / AMD / ASUS"
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] text-slate-400 block mb-0.5">Model</label>
                        <input
                          type="text"
                          value={row.model}
                          onChange={(e) => updateRowField(row.id, 'model', e.target.value)}
                          placeholder="Model code"
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="text-[10px] text-slate-400 block mb-0.5">Qty</label>
                        <input
                          type="number"
                          min={1}
                          value={row.quantity}
                          onChange={(e) => updateRowField(row.id, 'quantity', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-center"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] text-slate-400 block mb-0.5">Unit Price (৳)</label>
                        <input
                          type="number"
                          min={0}
                          value={row.unitPrice}
                          onChange={(e) => updateRowField(row.id, 'unitPrice', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono text-right"
                        />
                      </div>
                      <div className="sm:col-span-1 flex flex-col justify-end text-right">
                        <span className="text-[10px] text-slate-400">Total</span>
                        <span className="font-mono font-extrabold text-emerald-400 py-1.5 tabular-nums">
                          {formatBDT(row.totalPrice)}
                        </span>
                      </div>

                      <div className="sm:col-span-7">
                        <input
                          type="text"
                          value={row.specification}
                          onChange={(e) => updateRowField(row.id, 'specification', e.target.value)}
                          placeholder="Full specification (Cores/Clock, RAM Speed, NVMe Gen, Display Panel, Condition)"
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          value={row.condition || ''}
                          onChange={(e) => updateRowField(row.id, 'condition', e.target.value)}
                          placeholder="Condition"
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={row.warranty || ''}
                          onChange={(e) => updateRowField(row.id, 'warranty', e.target.value)}
                          placeholder="Warranty (e.g. 3 Years Official)"
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
                        />
                      </div>
                    </div>

                    {row.itemType === 'brand_desktop' &&
                      row.brandDesktopMeta &&
                      expandedBrandRowIds[row.id] && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800 bg-slate-950/60 p-2.5 rounded-lg">
                          {(
                            [
                              ['formFactor', 'Form Factor'],
                              ['processor', 'Processor'],
                              ['processorGeneration', 'Processor Gen'],
                              ['ram', 'RAM'],
                              ['ssd', 'SSD'],
                              ['hdd', 'HDD'],
                              ['graphics', 'Graphics'],
                              ['motherboard', 'Motherboard'],
                              ['casing', 'Casing'],
                              ['powerSupply', 'Power Supply'],
                              ['operatingSystem', 'Operating System'],
                            ] as Array<[keyof BrandDesktopLineMeta, string]>
                          ).map(([metaKey, metaLabel]) => (
                            <div key={metaKey}>
                              <label className="text-[10px] text-slate-400 block mb-0.5">
                                {metaLabel}
                              </label>
                              <input
                                type="text"
                                value={row.brandDesktopMeta?.[metaKey] || ''}
                                onChange={(e) =>
                                  updateBrandRowMeta(row.id, metaKey, e.target.value)
                                }
                                className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-white"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SMART CALCULATION & TERMS GRID */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Editable Terms & Conditions */}
            <div className="lg:col-span-7 bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Editable Terms &amp; Conditions
                </h3>
                <button
                  type="button"
                  onClick={() => setTermsAndConditions((prev) => [...prev, ''])}
                  className="text-[11px] bg-slate-800 hover:bg-slate-700 text-white px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Term</span>
                </button>
              </div>
              <div className="space-y-1.5">
                {termsAndConditions.map((term, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="font-mono text-slate-500 w-4 text-right">{idx + 1}.</span>
                    <input
                      type="text"
                      value={term}
                      onChange={(e) => {
                        const next = [...termsAndConditions];
                        next[idx] = e.target.value;
                        setTermsAndConditions(next);
                      }}
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setTermsAndConditions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-rose-400 hover:text-rose-300 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Smart Financial Summary */}
            <div className="lg:col-span-5 bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                Smart Quotation Price Breakdown
              </h3>

              <div className="flex items-center justify-between py-1 border-b border-slate-800">
                <span className="text-slate-400">Product Subtotal</span>
                <span className="font-mono font-bold text-white tabular-nums">
                  {formatBDT(pricing.productSubtotal)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 items-center">
                <label className="text-slate-400">Additional Accessories (৳)</label>
                <input
                  type="number"
                  min={0}
                  value={additionalAccessories}
                  onChange={(e) => setAdditionalAccessories(Number(e.target.value) || 0)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 items-center">
                <label className="text-slate-400">Assembly Charge (৳)</label>
                <input
                  type="number"
                  min={0}
                  value={assemblyCharge}
                  onChange={(e) => setAssemblyCharge(Number(e.target.value) || 0)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 items-center">
                <label className="text-slate-400">Delivery Charge (৳)</label>
                <input
                  type="number"
                  min={0}
                  value={deliveryCharge}
                  onChange={(e) => setDeliveryCharge(Number(e.target.value) || 0)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 items-center">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">Discount</span>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as 'fixed' | 'percent')}
                    className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200"
                  >
                    <option value="fixed">৳ Fixed</option>
                    <option value="percent">% Percent</option>
                  </select>
                </div>
                <input
                  type="number"
                  min={0}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(Number(e.target.value) || 0)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono text-rose-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 items-center">
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vatEnabled}
                    onChange={(e) => setVatEnabled(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 accent-blue-500"
                  />
                  <span>Include Optional VAT (%)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  disabled={!vatEnabled}
                  value={vatPercent}
                  onChange={(e) => setVatPercent(Number(e.target.value) || 0)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-right font-mono text-white disabled:opacity-40"
                />
              </div>

              <div className="pt-2 border-t border-slate-700 flex items-center justify-between">
                <span className="text-sm font-extrabold text-white">Grand Total</span>
                <span className="text-xl font-black font-mono text-emerald-400 tabular-nums">
                  {formatBDT(pricing.grandTotal)}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 text-right italic">
                In Words: {numberToWordsBDT(pricing.grandTotal)}
              </div>
            </div>
          </div>

          {/* FOOTER SAVE BUTTONS */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold px-4 py-2 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold px-5 py-2 rounded-xl shadow-lg flex items-center gap-2 transition"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving Quotation...' : isEditing ? 'Update Quotation & Preview' : 'Save Quotation & Generate PDF'}</span>
            </button>
          </div>
        </form>
      </div>

      {modelsModalOpen && (
        <BrandDesktopModelsModal
          onClose={() => setModelsModalOpen(false)}
          onUseModelInQuote={(mdl, cfg) => {
            populateBrandDraftFromModelConfig(mdl, cfg || null);
            setModelsModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
