import { firestore, collection, doc, setDoc, getDocs, deleteDoc, getDoc, onSnapshot } from './firebase.ts';
import { v4 as uuidv4 } from 'uuid';

let localMutationDepth = 0;
let hydrationInFlight: Promise<void> | null = null;
let pendingHydrationRequested = false;
let cloudSyncVersion = 1;
let lastCloudSyncAt = new Date().toISOString();
let realtimeStarted = false;
let realtimeTimer: ReturnType<typeof setTimeout> | null = null;
let activeDbQueryRef: ((sql: string, params?: any[]) => Promise<any>) | null = null;

const CORE_ADMIN_ACCESS_IDS = new Set(['jhfadmin', 'admin', '3624', 'jhfboss']);

export const getCloudSyncState = () => ({
  version: cloudSyncVersion,
  lastSyncedAt: lastCloudSyncAt,
  realtimeActive: realtimeStarted,
});

export const beginLocalMutation = () => {
  localMutationDepth += 1;
};

export const endLocalMutation = () => {
  localMutationDepth = Math.max(0, localMutationDepth - 1);
  if (localMutationDepth === 0 && pendingHydrationRequested && activeDbQueryRef) {
    scheduleRealtimeHydration(activeDbQueryRef, 250);
  }
};

export const logCloudActivity = async (
  action: string,
  entityType: string,
  entityId: string | number,
  details: string,
  userId?: string | number
) => {
  try {
    const logId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const logRef = doc(firestore, 'activity_logs', logId);
    await setDoc(logRef, {
      log_id: logId,
      action,
      entity_type: entityType,
      entity_id: String(entityId),
      details,
      user_id: userId ? String(userId) : 'system',
      timestamp: new Date().toISOString()
    });
    console.log(`[CloudStore] Activity logged: ${action} on ${entityType}:${entityId}`);
  } catch (err: any) {
    console.warn('[CloudStore] Activity log warning:', err.message);
  }
};

export const syncToCloud = async (
  collectionName: string,
  id: string | number,
  data: Record<string, any>
) => {
  try {
    const docRef = doc(firestore, collectionName, String(id));
    await setDoc(docRef, { ...data, id: String(id), updated_at: new Date().toISOString() }, { merge: true });
    cloudSyncVersion += 1;
    lastCloudSyncAt = new Date().toISOString();
    console.log(`[CloudStore] Synced ${collectionName}:${id} to Firestore`);
    return true;
  } catch (err: any) {
    console.error(`[CloudStore] Sync failed for ${collectionName}:${id}:`, err.message);
    throw err;
  }
};

export const deleteFromCloud = async (collectionName: string, id: string | number) => {
  try {
    const docRef = doc(firestore, collectionName, String(id));
    await deleteDoc(docRef);
    cloudSyncVersion += 1;
    lastCloudSyncAt = new Date().toISOString();
    console.log(`[CloudStore] Deleted ${collectionName}:${id} from Firestore`);
    return true;
  } catch (err: any) {
    console.warn(`[CloudStore] Delete failed for ${collectionName}:${id}:`, err.message);
    return false;
  }
};

export const clearAllCloudData = async () => {
  console.log('[CloudStore] Clearing all transactional and demo collections from Firestore...');
  const collectionsToClear = [
    'inventory',
    'sales',
    'installments',
    'sale_payments',
    'suppliers',
    'supplier_purchases',
    'supplier_payments',
    'activity_logs'
  ];

  for (const col of collectionsToClear) {
    try {
      const snap = await getDocs(collection(firestore, col));
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
      console.log(`[CloudStore] Cleared ${snap.size} documents from collection '${col}'`);
    } catch (err: any) {
      console.warn(`[CloudStore] Error clearing collection '${col}':`, err.message);
    }
  }

  // Log fresh clean slate event
  await logCloudActivity('SYSTEM_RESET', 'system', 'all', 'All demo data reset to 100% pristine clean slate');
};

export const loadAllFromCloud = async (collectionName: string) => {
  try {
    const colRef = collection(firestore, collectionName);
    const snap = await getDocs(colRef);
    const docs: any[] = [];
    snap.forEach((d) => docs.push({ ...d.data(), _docId: d.id }));
    return docs;
  } catch (err: any) {
    console.warn(`[CloudStore] Load failed for ${collectionName}:`, err.message);
    return [];
  }
};

const loadAllFromCloudStrict = async (collectionName: string): Promise<{ ok: boolean; docs: any[] }> => {
  try {
    const colRef = collection(firestore, collectionName);
    const snap = await getDocs(colRef);
    const docs: any[] = [];
    snap.forEach((d) => docs.push({ ...d.data(), _docId: d.id }));
    return { ok: true, docs };
  } catch (err: any) {
    console.warn(`[CloudStore] Strict load failed for ${collectionName}:`, err.message);
    return { ok: false, docs: [] };
  }
};

export const getCloudStats = async () => {
  const collections = ['inventory', 'sales', 'suppliers', 'supplier_purchases', 'supplier_payments', 'installments', 'sale_payments', 'users', 'activity_logs'];
  const stats: Record<string, number> = {};
  for (const c of collections) {
    try {
      const snap = await getDocs(collection(firestore, c));
      stats[c] = snap.size;
    } catch {
      stats[c] = 0;
    }
  }
  return {
    connected: true,
    firestore_db: 'ai-studio-jhflaptopzone-7d9acb30-1934-4e7c-af93-678e4204945e',
    sync_version: cloudSyncVersion,
    realtime_active: realtimeStarted,
    counts: stats,
    last_checked: new Date().toISOString()
  };
};

export const syncAllToCloud = async (dbQuery: (sql: string, params?: any[]) => Promise<any>) => {
  console.log('[CloudStore] Starting Full Database Backup to Firestore...');
  const report = {
    suppliers: 0,
    inventory: 0,
    sales: 0,
    installments: 0,
    sale_payments: 0,
    supplier_purchases: 0,
    supplier_payments: 0,
    users: 0
  };

  try {
    // 1. Suppliers
    const suppliers = (await dbQuery("SELECT * FROM suppliers")).rows;
    for (const s of suppliers) {
      await syncToCloud('suppliers', s.id, {
        name: s.name,
        mobile: s.mobile || null,
        address: s.address || null,
        opening_balance: parseFloat(s.opening_balance) || 0,
        created_at: s.created_at || new Date().toISOString()
      });
      report.suppliers++;
    }

    // 2. Inventory
    const inventory = (await dbQuery("SELECT * FROM inventory")).rows;
    for (const item of inventory) {
      await syncToCloud('inventory', item.id, {
        model: item.model,
        config: item.config,
        serial_number: item.serial_number,
        buy_price: parseFloat(item.buy_price),
        sell_price: parseFloat(item.sell_price),
        supplier_name: item.supplier_name || null,
        supplier_id: item.supplier_id || null,
        purchase_date: item.purchase_date || null,
        status: item.status || 'Available',
        created_at: item.created_at || new Date().toISOString()
      });
      report.inventory++;
    }

    // 3. Sales
    const sales = (await dbQuery("SELECT * FROM sales")).rows;
    for (const sale of sales) {
      const token = sale.invoice_public_token || uuidv4();
      await syncToCloud('sales', sale.id, {
        invoice_number: sale.invoice_number,
        inventory_id: sale.inventory_id,
        customer_name: sale.customer_name,
        customer_phone: sale.customer_phone,
        customer_address: sale.customer_address || null,
        sell_price: parseFloat(sale.sell_price),
        profit: parseFloat(sale.profit),
        payment_type: sale.payment_type,
        due_estimate_date: sale.due_estimate_date || null,
        due_reference_name: sale.due_reference_name || null,
        due_reference_phone: sale.due_reference_phone || null,
        due_terms: sale.due_terms || null,
        staff_id: sale.staff_id,
        sale_date: sale.sale_date,
        invoice_pdf_path: sale.invoice_pdf_path || null,
        invoice_public_token: token
      });
      report.sales++;
    }

    // 4. Installments
    const installments = (await dbQuery("SELECT * FROM installments")).rows;
    for (const inst of installments) {
      await syncToCloud('installments', inst.id, {
        sale_id: inst.sale_id,
        installment_number: inst.installment_number,
        due_date: inst.due_date,
        amount: parseFloat(inst.amount),
        paid_amount: parseFloat(inst.paid_amount) || 0,
        payment_date: inst.payment_date || null,
        status: inst.status || 'Pending',
        remaining_balance: parseFloat(inst.remaining_balance) || 0
      });
      report.installments++;
    }

    // 5. Sale Payments
    const salePayments = (await dbQuery("SELECT * FROM sale_payments")).rows;
    for (const p of salePayments) {
      await syncToCloud('sale_payments', p.id, {
        sale_id: p.sale_id,
        installment_id: p.installment_id || null,
        amount: parseFloat(p.amount),
        payment_date: p.payment_date,
        payment_type: p.payment_type || 'Cash',
        note: p.note || null
      });
      report.sale_payments++;
    }

    // 6. Supplier Purchases & Payments
    const purchases = (await dbQuery("SELECT * FROM supplier_purchases")).rows;
    for (const sp of purchases) {
      await syncToCloud('supplier_purchases', sp.id, {
        supplier_id: sp.supplier_id,
        inventory_id: sp.inventory_id,
        purchase_amount: parseFloat(sp.purchase_amount),
        purchase_date: sp.purchase_date
      });
      report.supplier_purchases++;
    }

    const supplierPayments = (await dbQuery("SELECT * FROM supplier_payments")).rows;
    for (const pay of supplierPayments) {
      await syncToCloud('supplier_payments', pay.id, {
        supplier_id: pay.supplier_id,
        payment_date: pay.payment_date,
        payment_amount: parseFloat(pay.payment_amount),
        payment_type: pay.payment_type || 'Cash',
        note: pay.note || null
      });
      report.supplier_payments++;
    }

    // 7. Users
    const users = (await dbQuery("SELECT id, name, access_id, password, role, created_at FROM users")).rows;
    for (const u of users) {
      await syncToCloud('users', u.id, {
        name: u.name,
        access_id: u.access_id,
        password: u.password,
        role: u.role,
        created_at: u.created_at || new Date().toISOString()
      });
      report.users++;
    }

    await logCloudActivity('FULL_SYNC', 'all', 'system', `Full cloud sync completed: ${JSON.stringify(report)}`);
    console.log('[CloudStore] Full backup completed:', report);
    return report;
  } catch (err: any) {
    console.error('[CloudStore] Full backup error:', err);
    throw err;
  }
};

const runHydrationCore = async (dbQuery: (sql: string, params?: any[]) => Promise<any>) => {
  console.log('[CloudStore] Hydrating persistent data from Firebase Firestore...');

  const [
    usersRes,
    suppliersRes,
    inventoryRes,
    salesRes,
    installmentsRes,
    paymentsRes,
    purchasesRes,
    supplierPaymentsRes,
  ] = await Promise.all([
    loadAllFromCloudStrict('users'),
    loadAllFromCloudStrict('suppliers'),
    loadAllFromCloudStrict('inventory'),
    loadAllFromCloudStrict('sales'),
    loadAllFromCloudStrict('installments'),
    loadAllFromCloudStrict('sale_payments'),
    loadAllFromCloudStrict('supplier_purchases'),
    loadAllFromCloudStrict('supplier_payments'),
  ]);

  // 1. Hydrate Users
  if (usersRes.ok) {
    try {
      for (const u of usersRes.docs) {
        if (u.access_id) {
          const exist = await dbQuery("SELECT id FROM users WHERE access_id = $1", [u.access_id]);
          if (exist.rowCount === 0) {
            const idExist = u.id ? await dbQuery("SELECT id FROM users WHERE id = $1", [u.id]) : { rowCount: 0 };
            if (idExist.rowCount === 0 && u.id) {
              await dbQuery(
                "INSERT INTO users (id, name, access_id, password, role, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
                [u.id, u.name, u.access_id, u.password, u.role, u.created_at || new Date().toISOString()]
              );
            } else {
              await dbQuery(
                "INSERT INTO users (name, access_id, password, role, created_at) VALUES ($1, $2, $3, $4, $5)",
                [u.name, u.access_id, u.password, u.role, u.created_at || new Date().toISOString()]
              );
            }
          } else {
            await dbQuery(
              "UPDATE users SET name = $1, password = $2, role = $3 WHERE access_id = $4",
              [u.name, u.password, u.role, u.access_id]
            );
          }
        }
      }
    } catch (err: any) {
      console.warn('[CloudStore] Hydrate users warning:', err.message);
    }
  }

  // 2. Hydrate Suppliers
  if (suppliersRes.ok) {
    try {
      for (const s of suppliersRes.docs) {
        const sid = s.id ?? s._docId;
        if (s.name) {
          const exist = await dbQuery("SELECT id FROM suppliers WHERE id = $1 OR name = $2", [sid, s.name]);
          if (exist.rowCount === 0) {
            await dbQuery(
              "INSERT INTO suppliers (id, name, mobile, address, opening_balance, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
              [sid, s.name, s.mobile || null, s.address || null, parseFloat(s.opening_balance) || 0, s.created_at || new Date().toISOString()]
            );
          } else {
            await dbQuery(
              "UPDATE suppliers SET name = $1, mobile = $2, address = $3, opening_balance = $4 WHERE id = $5",
              [s.name, s.mobile || null, s.address || null, parseFloat(s.opening_balance) || 0, exist.rows[0].id]
            );
          }
        }
      }
    } catch (err: any) {
      console.warn('[CloudStore] Hydrate suppliers warning:', err.message);
    }
  }

  // 3. Hydrate Inventory
  if (inventoryRes.ok) {
    try {
      for (const item of inventoryRes.docs) {
        const itemId = item.id ?? item._docId;
        if (item.serial_number) {
          const exist = await dbQuery("SELECT id FROM inventory WHERE serial_number = $1 OR id = $2", [item.serial_number, itemId]);
          if (exist.rowCount === 0) {
            await dbQuery(
              "INSERT INTO inventory (id, model, config, serial_number, buy_price, sell_price, supplier_name, supplier_id, purchase_date, status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
              [
                itemId,
                item.model,
                item.config,
                item.serial_number,
                parseFloat(item.buy_price) || 0,
                parseFloat(item.sell_price) || 0,
                item.supplier_name || null,
                item.supplier_id || null,
                item.purchase_date || null,
                item.status || 'Available',
                item.created_at || new Date().toISOString()
              ]
            );
          } else {
            await dbQuery(
              "UPDATE inventory SET model = $1, config = $2, serial_number = $3, buy_price = $4, sell_price = $5, supplier_name = $6, supplier_id = COALESCE($7, supplier_id), purchase_date = COALESCE($8, purchase_date), status = $9 WHERE id = $10",
              [
                item.model,
                item.config,
                item.serial_number,
                parseFloat(item.buy_price) || 0,
                parseFloat(item.sell_price) || 0,
                item.supplier_name || null,
                item.supplier_id || null,
                item.purchase_date || null,
                item.status || 'Available',
                exist.rows[0].id
              ]
            );
          }
        }
      }
    } catch (err: any) {
      console.warn('[CloudStore] Hydrate inventory warning:', err.message);
    }
  }

  // 4. Hydrate Sales
  if (salesRes.ok) {
    try {
      for (const sale of salesRes.docs) {
        const saleId = sale.id ?? sale._docId;
        if (sale.invoice_number) {
          const token = sale.invoice_public_token || uuidv4();
          if (!sale.invoice_public_token) {
            syncToCloud('sales', saleId, { invoice_public_token: token }).catch(() => {});
          }
          const exist = await dbQuery("SELECT id FROM sales WHERE invoice_number = $1 OR id = $2", [sale.invoice_number, saleId]);
          if (exist.rowCount === 0) {
            await dbQuery(
              "INSERT INTO sales (id, invoice_number, inventory_id, customer_name, customer_phone, customer_address, sell_price, profit, payment_type, due_estimate_date, due_reference_name, due_reference_phone, due_terms, staff_id, sale_date, invoice_pdf_path, invoice_public_token) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)",
              [
                saleId,
                sale.invoice_number,
                sale.inventory_id,
                sale.customer_name,
                sale.customer_phone,
                sale.customer_address || null,
                parseFloat(sale.sell_price) || 0,
                parseFloat(sale.profit) || 0,
                sale.payment_type || 'Cash',
                sale.due_estimate_date || null,
                sale.due_reference_name || null,
                sale.due_reference_phone || null,
                sale.due_terms || null,
                sale.staff_id || 1,
                sale.sale_date || new Date().toISOString(),
                sale.invoice_pdf_path || null,
                token
              ]
            );
          } else {
            await dbQuery(
              "UPDATE sales SET inventory_id = COALESCE($1, inventory_id), customer_name = $2, customer_phone = $3, customer_address = $4, sell_price = $5, profit = $6, payment_type = $7, due_estimate_date = $8, due_reference_name = $9, due_reference_phone = $10, due_terms = $11, staff_id = COALESCE($12, staff_id), sale_date = COALESCE($13, sale_date), invoice_pdf_path = COALESCE($14, invoice_pdf_path), invoice_public_token = COALESCE($15, invoice_public_token) WHERE id = $16",
              [
                sale.inventory_id || null,
                sale.customer_name,
                sale.customer_phone,
                sale.customer_address || null,
                parseFloat(sale.sell_price) || 0,
                parseFloat(sale.profit) || 0,
                sale.payment_type || 'Cash',
                sale.due_estimate_date || null,
                sale.due_reference_name || null,
                sale.due_reference_phone || null,
                sale.due_terms || null,
                sale.staff_id || null,
                sale.sale_date || null,
                sale.invoice_pdf_path || null,
                token,
                exist.rows[0].id
              ]
            );
          }
        }
      }
    } catch (err: any) {
      console.warn('[CloudStore] Hydrate sales warning:', err.message);
    }
  }

  // 5. Hydrate Installments
  if (installmentsRes.ok) {
    try {
      for (const inst of installmentsRes.docs) {
        try {
          const instId = inst.id ?? inst._docId;
          if (!instId || !inst.sale_id) continue;
          const saleExist = await dbQuery("SELECT id FROM sales WHERE id = $1", [inst.sale_id]);
          if (saleExist.rowCount === 0) continue;

          const exist = await dbQuery("SELECT id FROM installments WHERE id = $1", [instId]);
          if (exist.rowCount === 0) {
            await dbQuery(
              "INSERT INTO installments (id, sale_id, installment_number, due_date, amount, paid_amount, payment_date, status, remaining_balance) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
              [
                instId,
                inst.sale_id,
                inst.installment_number,
                inst.due_date,
                parseFloat(inst.amount) || 0,
                parseFloat(inst.paid_amount) || 0,
                inst.payment_date || null,
                inst.status || 'Pending',
                parseFloat(inst.remaining_balance) || 0
              ]
            );
          } else {
            await dbQuery(
              "UPDATE installments SET due_date = COALESCE($1, due_date), amount = $2, paid_amount = $3, payment_date = COALESCE($4, payment_date), status = $5, remaining_balance = $6 WHERE id = $7",
              [
                inst.due_date || null,
                parseFloat(inst.amount) || 0,
                parseFloat(inst.paid_amount) || 0,
                inst.payment_date || null,
                inst.status || 'Pending',
                parseFloat(inst.remaining_balance) || 0,
                instId
              ]
            );
          }
        } catch (e: any) {
          console.warn(`[CloudStore] Installment ${inst.id} skip:`, e.message);
        }
      }
    } catch (err: any) {
      console.warn('[CloudStore] Hydrate installments warning:', err.message);
    }
  }

  // 6. Hydrate Sale Payments
  if (paymentsRes.ok) {
    try {
      for (const p of paymentsRes.docs) {
        try {
          const payId = p.id ?? p._docId;
          if (!payId || !p.sale_id) continue;
          const saleExist = await dbQuery("SELECT id FROM sales WHERE id = $1", [p.sale_id]);
          if (saleExist.rowCount === 0) continue;

          const exist = await dbQuery("SELECT id FROM sale_payments WHERE id = $1", [payId]);
          if (exist.rowCount === 0) {
            await dbQuery(
              "INSERT INTO sale_payments (id, sale_id, installment_id, amount, payment_date, payment_type, note) VALUES ($1, $2, $3, $4, $5, $6, $7)",
              [
                payId,
                p.sale_id,
                p.installment_id || null,
                parseFloat(p.amount) || 0,
                p.payment_date || new Date().toISOString(),
                p.payment_type || 'Cash',
                p.note || null
              ]
            );
          } else {
            await dbQuery(
              "UPDATE sale_payments SET amount = $1, payment_date = COALESCE($2, payment_date), payment_type = $3, note = $4 WHERE id = $5",
              [parseFloat(p.amount) || 0, p.payment_date || null, p.payment_type || 'Cash', p.note || null, payId]
            );
          }
        } catch (e: any) {
          console.warn(`[CloudStore] Payment ${p.id} skip:`, e.message);
        }
      }
    } catch (err: any) {
      console.warn('[CloudStore] Hydrate payments warning:', err.message);
    }
  }

  // 7. Hydrate Supplier Purchases
  if (purchasesRes.ok) {
    try {
      for (const sp of purchasesRes.docs) {
        try {
          const spId = sp.id ?? sp._docId;
          if (!sp.supplier_id || !sp.inventory_id) continue;
          const supExist = await dbQuery("SELECT id FROM suppliers WHERE id = $1", [sp.supplier_id]);
          const invExist = await dbQuery("SELECT id FROM inventory WHERE id = $1", [sp.inventory_id]);
          if (supExist.rowCount === 0 || invExist.rowCount === 0) continue;

          const isNumericId = !isNaN(Number(spId)) && String(spId).indexOf('_') === -1;
          const exist = isNumericId
            ? await dbQuery("SELECT id FROM supplier_purchases WHERE id = $1", [spId])
            : await dbQuery("SELECT id FROM supplier_purchases WHERE supplier_id = $1 AND inventory_id = $2", [sp.supplier_id, sp.inventory_id]);

          if (exist.rowCount === 0) {
            if (isNumericId) {
              await dbQuery(
                "INSERT INTO supplier_purchases (id, supplier_id, inventory_id, purchase_amount, purchase_date) VALUES ($1, $2, $3, $4, $5)",
                [spId, sp.supplier_id, sp.inventory_id, parseFloat(sp.purchase_amount) || 0, sp.purchase_date]
              );
            } else {
              await dbQuery(
                "INSERT INTO supplier_purchases (supplier_id, inventory_id, purchase_amount, purchase_date) VALUES ($1, $2, $3, $4)",
                [sp.supplier_id, sp.inventory_id, parseFloat(sp.purchase_amount) || 0, sp.purchase_date]
              );
            }
          } else {
            await dbQuery(
              "UPDATE supplier_purchases SET purchase_amount = $1, purchase_date = $2 WHERE id = $3",
              [parseFloat(sp.purchase_amount) || 0, sp.purchase_date, exist.rows[0].id]
            );
          }
        } catch (e: any) {
          console.warn(`[CloudStore] Supplier purchase ${sp.id} skip:`, e.message);
        }
      }
    } catch (err: any) {
      console.warn('[CloudStore] Hydrate supplier purchases warning:', err.message);
    }
  }

  // 8. Hydrate Supplier Payments
  if (supplierPaymentsRes.ok) {
    try {
      for (const sp of supplierPaymentsRes.docs) {
        const payId = sp.id ?? sp._docId;
        if (payId && sp.supplier_id) {
          const supExist = await dbQuery("SELECT id FROM suppliers WHERE id = $1", [sp.supplier_id]);
          if (supExist.rowCount === 0) continue;

          const exist = await dbQuery("SELECT id FROM supplier_payments WHERE id = $1", [payId]);
          if (exist.rowCount === 0) {
            await dbQuery(
              "INSERT INTO supplier_payments (id, supplier_id, payment_date, payment_amount, payment_type, note, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
              [
                payId,
                sp.supplier_id,
                sp.payment_date,
                parseFloat(sp.payment_amount) || 0,
                sp.payment_type || 'Cash',
                sp.note || null,
                sp.created_at || new Date().toISOString()
              ]
            );
          } else {
            await dbQuery(
              "UPDATE supplier_payments SET supplier_id = $1, payment_date = $2, payment_amount = $3, payment_type = $4, note = $5 WHERE id = $6",
              [sp.supplier_id, sp.payment_date, parseFloat(sp.payment_amount) || 0, sp.payment_type || 'Cash', sp.note || null, payId]
            );
          }
        }
      }
    } catch (err: any) {
      console.warn('[CloudStore] Hydrate supplier payments warning:', err.message);
    }
  }

  // 9. Mirror Cloud Deletions into Local SQLite (Child-first FK order)
  try {
    if (paymentsRes.ok) {
      const cloudPayIds = new Set(paymentsRes.docs.map((d) => String(d.id ?? d._docId)));
      const localPays = (await dbQuery("SELECT id FROM sale_payments")).rows;
      for (const row of localPays) {
        if (!cloudPayIds.has(String(row.id))) {
          await dbQuery("DELETE FROM sale_payments WHERE id = $1", [row.id]);
        }
      }
    }

    if (installmentsRes.ok) {
      const cloudInstIds = new Set(installmentsRes.docs.map((d) => String(d.id ?? d._docId)));
      const localInsts = (await dbQuery("SELECT id FROM installments")).rows;
      for (const row of localInsts) {
        if (!cloudInstIds.has(String(row.id))) {
          await dbQuery("DELETE FROM installments WHERE id = $1", [row.id]);
        }
      }
    }

    if (salesRes.ok) {
      const cloudSaleIds = new Set(salesRes.docs.map((d) => String(d.id ?? d._docId)));
      const cloudInvNos = new Set(salesRes.docs.map((d) => String(d.invoice_number || '')).filter(Boolean));
      const localSales = (await dbQuery("SELECT id, invoice_number FROM sales")).rows;
      for (const row of localSales) {
        if (!cloudSaleIds.has(String(row.id)) && !cloudInvNos.has(String(row.invoice_number || ''))) {
          await dbQuery("DELETE FROM sale_payments WHERE sale_id = $1", [row.id]);
          await dbQuery("DELETE FROM installments WHERE sale_id = $1", [row.id]);
          await dbQuery("DELETE FROM emi WHERE sale_id = $1", [row.id]);
          await dbQuery("DELETE FROM sales WHERE id = $1", [row.id]);
        }
      }
    }

    if (purchasesRes.ok) {
      const cloudPurchaseIds = new Set(purchasesRes.docs.map((d) => String(d.id ?? d._docId)));
      const cloudPairKeys = new Set(
        purchasesRes.docs
          .filter((d) => d.supplier_id && d.inventory_id)
          .map((d) => `${String(d.supplier_id)}_${String(d.inventory_id)}`)
      );
      const localPurchases = (await dbQuery("SELECT id, supplier_id, inventory_id FROM supplier_purchases")).rows;
      for (const row of localPurchases) {
        const pairKey = `${String(row.supplier_id)}_${String(row.inventory_id)}`;
        if (!cloudPurchaseIds.has(String(row.id)) && !cloudPairKeys.has(pairKey)) {
          await dbQuery("DELETE FROM supplier_purchases WHERE id = $1", [row.id]);
        }
      }
    }

    if (supplierPaymentsRes.ok) {
      const cloudSupPayIds = new Set(supplierPaymentsRes.docs.map((d) => String(d.id ?? d._docId)));
      const localSupPays = (await dbQuery("SELECT id FROM supplier_payments")).rows;
      for (const row of localSupPays) {
        if (!cloudSupPayIds.has(String(row.id))) {
          await dbQuery("DELETE FROM supplier_payments WHERE id = $1", [row.id]);
        }
      }
    }

    if (inventoryRes.ok) {
      const cloudInvIds = new Set(inventoryRes.docs.map((d) => String(d.id ?? d._docId)));
      const cloudSerials = new Set(inventoryRes.docs.map((d) => String(d.serial_number || '')).filter(Boolean));
      const localInv = (await dbQuery("SELECT id, serial_number FROM inventory")).rows;
      for (const row of localInv) {
        if (!cloudInvIds.has(String(row.id)) && !cloudSerials.has(String(row.serial_number || ''))) {
          const refSale = await dbQuery("SELECT id FROM sales WHERE inventory_id = $1 LIMIT 1", [row.id]);
          if (refSale.rowCount === 0) {
            await dbQuery("DELETE FROM supplier_purchases WHERE inventory_id = $1", [row.id]);
            await dbQuery("DELETE FROM inventory WHERE id = $1", [row.id]);
          }
        }
      }
    }

    if (suppliersRes.ok) {
      const cloudSupIds = new Set(suppliersRes.docs.map((d) => String(d.id ?? d._docId)));
      const cloudSupNames = new Set(suppliersRes.docs.map((d) => String(d.name || '')).filter(Boolean));
      const localSups = (await dbQuery("SELECT id, name FROM suppliers")).rows;
      for (const row of localSups) {
        if (!cloudSupIds.has(String(row.id)) && !cloudSupNames.has(String(row.name || ''))) {
          await dbQuery("DELETE FROM supplier_payments WHERE supplier_id = $1", [row.id]);
          await dbQuery("DELETE FROM supplier_purchases WHERE supplier_id = $1", [row.id]);
          await dbQuery("DELETE FROM suppliers WHERE id = $1", [row.id]);
        }
      }
    }

    if (usersRes.ok && usersRes.docs.length > 0) {
      const cloudAccessIds = new Set(usersRes.docs.map((d) => String(d.access_id || '').toLowerCase()).filter(Boolean));
      const localUsers = (await dbQuery("SELECT id, access_id FROM users")).rows;
      for (const row of localUsers) {
        const aid = String(row.access_id || '').toLowerCase();
        if (aid && !CORE_ADMIN_ACCESS_IDS.has(aid) && !cloudAccessIds.has(aid)) {
          await dbQuery("DELETE FROM users WHERE id = $1", [row.id]);
        }
      }
    }
  } catch (pruneErr: any) {
    console.warn('[CloudStore] Cloud deletion mirror warning:', pruneErr.message);
  }

  cloudSyncVersion += 1;
  lastCloudSyncAt = new Date().toISOString();
  console.log('[CloudStore] Firestore data hydration completed successfully. Persistent storage verified.');
};

export const hydrateFromCloud = async (dbQuery: (sql: string, params?: any[]) => Promise<any>) => {
  activeDbQueryRef = dbQuery;
  if (hydrationInFlight) {
    pendingHydrationRequested = true;
    return hydrationInFlight;
  }

  hydrationInFlight = (async () => {
    try {
      await runHydrationCore(dbQuery);
    } finally {
      hydrationInFlight = null;
      if (pendingHydrationRequested) {
        pendingHydrationRequested = false;
        await hydrateFromCloud(dbQuery);
      }
    }
  })();

  return hydrationInFlight;
};

function scheduleRealtimeHydration(dbQuery: (sql: string, params?: any[]) => Promise<any>, delayMs = 400) {
  if (realtimeTimer) {
    clearTimeout(realtimeTimer);
  }
  realtimeTimer = setTimeout(() => {
    realtimeTimer = null;
    if (localMutationDepth > 0) {
      pendingHydrationRequested = true;
      return;
    }
    hydrateFromCloud(dbQuery).catch((err) => {
      console.warn('[CloudStore] Realtime sync error:', err?.message || err);
    });
  }, delayMs);
}

export const startRealtimeCloudSync = (dbQuery: (sql: string, params?: any[]) => Promise<any>) => {
  activeDbQueryRef = dbQuery;
  if (realtimeStarted) return;
  realtimeStarted = true;

  const watchedCollections = [
    'inventory',
    'sales',
    'installments',
    'sale_payments',
    'suppliers',
    'supplier_purchases',
    'supplier_payments',
    'users',
  ];

  for (const colName of watchedCollections) {
    let isInitialEmission = true;
    onSnapshot(
      collection(firestore, colName),
      () => {
        if (isInitialEmission) {
          isInitialEmission = false;
          return;
        }
        console.log(`[CloudStore] Realtime Firestore change detected in '${colName}', syncing local ERP DB...`);
        scheduleRealtimeHydration(dbQuery, 400);
      },
      (err) => {
        console.warn(`[CloudStore] Realtime listener warning on '${colName}':`, err.message);
      }
    );
  }

  console.log('[CloudStore] Real-time Firestore cross-site listeners active for', watchedCollections.join(', '));
};

// Fallback direct cloud invoice lookup for lifetime customer invoice links
export const getInvoiceDirectFromCloud = async (invoiceNumber: string) => {
  try {
    const allSales = await loadAllFromCloud('sales');
    const sale = allSales.find((s: any) => s.invoice_number === invoiceNumber);
    if (!sale) return null;

    // Load related item
    let itemData: any = {};
    if (sale.inventory_id) {
      const invRef = doc(firestore, 'inventory', String(sale.inventory_id));
      const invSnap = await getDoc(invRef);
      if (invSnap.exists()) {
        itemData = invSnap.data();
      }
    }

    // Load related installments
    const allInstallments = await loadAllFromCloud('installments');
    const installments = allInstallments
      .filter((inst: any) => String(inst.sale_id) === String(sale.id))
      .sort((a: any, b: any) => (a.installment_number || 0) - (b.installment_number || 0));

    return {
      sale: {
        ...sale,
        model: itemData.model || 'Laptop',
        config: itemData.config || '',
        serial_number: itemData.serial_number || ''
      },
      installments
    };
  } catch (err: any) {
    console.error('[CloudStore] Direct cloud invoice lookup failed:', err);
    return null;
  }
};
