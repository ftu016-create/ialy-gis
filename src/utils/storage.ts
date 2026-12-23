import { createDefaultAlertRuleConfig } from '../data/defaultAlertRules';
import { createInitialDataset, DATASET_SCHEMA_VERSION } from '../data/initialData';
import { AlertHandlingState, AlertRuleConfig, GisDataset } from '../types/gis';

const DB_NAME = 'ialy_3d_gis_db';
const DB_VERSION = 1;
const STORE_NAME = 'datasets';
const RECORD_KEY = 'primary_gis_dataset';
const LOCAL_STORAGE_KEY = 'ialy_3d_gis_dataset_fallback_v3';
const ALERT_CONFIG_LOCAL_KEY = 'ialy_3d_gis_alert_config_v1';
const ALERT_STATES_LOCAL_KEY = 'ialy_3d_gis_alert_states_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB không khả dụng trên trình duyệt này.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Lỗi mở IndexedDB.'));
  });
}

function isCompatibleSchema(ds: GisDataset | undefined): ds is GisDataset {
  return Boolean(
    ds &&
      ds.version >= 3 &&
      Array.isArray(ds.facilities) &&
      Array.isArray(ds.routes) &&
      ds.routes.every((r) => Boolean(r.technicalSpecs && r.operationalSpecs && Array.isArray(r.inspections))) &&
      Array.isArray(ds.towers),
  );
}

export function migrateDatasetIfNeeded(ds: GisDataset): { dataset: GisDataset; changed: boolean } {
  if (ds.version >= DATASET_SCHEMA_VERSION) {
    return { dataset: ds, changed: false };
  }

  const today = new Date().toISOString().slice(0, 10);
  let updatedTowers = ds.towers;

  if (ds.version < 4) {
    updatedTowers = updatedTowers.map((t) => {
      if (t.id === '1L-OPY') {
        return {
          ...t,
          latitude: 14.208383396617,
          longitude: 107.80802223284377,
          status: t.status === 'Chưa cập nhật tọa độ' ? ('Đang cập nhật hồ sơ' as const) : t.status,
          updatedAt: today,
        };
      }
      if (t.id === '2L-OPY') {
        const nextNotes =
          t.technicalSpecs.technicalNotes === 'Chưa cập nhật tọa độ trên bản đồ.'
            ? 'Điểm cuối tuyến ĐDK 2L đấu nối Trạm phân phối OPY 500kV.'
            : t.technicalSpecs.technicalNotes;
        return {
          ...t,
          latitude: 14.209229937166237,
          longitude: 107.80789962416651,
          status: t.status === 'Chưa cập nhật tọa độ' ? ('Đang cập nhật hồ sơ' as const) : t.status,
          updatedAt: today,
          technicalSpecs: {
            ...t.technicalSpecs,
            technicalNotes: nextNotes,
          },
        };
      }
      return t;
    });
  }

  if (ds.version < 5) {
    updatedTowers = updatedTowers.map((t) => {
      if (t.id === '1L6') {
        return {
          ...t,
          latitude: 14.208427459773768,
          longitude: 107.80779302534957,
          status: t.status === 'Chưa cập nhật tọa độ' ? ('Đang cập nhật hồ sơ' as const) : t.status,
          updatedAt: today,
        };
      }
      return t;
    });
  }

  let updatedRoutes = ds.routes;
  if (ds.version < 6) {
    const toTru = (text: string) =>
      text
        .replace(/Trụ cột/g, 'Trụ')
        .replace(/trụ cột/g, 'trụ')
        .replace(/CỘT/g, 'TRỤ')
        .replace(/Cột/g, 'Trụ')
        .replace(/cột/g, 'trụ');

    updatedTowers = updatedTowers.map((t) => ({
      ...t,
      name: toTru(t.name),
      technicalSpecs: {
        ...t.technicalSpecs,
        towerType: toTru(t.technicalSpecs.towerType),
        foundationType: toTru(t.technicalSpecs.foundationType),
        technicalNotes: toTru(t.technicalSpecs.technicalNotes),
      },
    }));

    updatedRoutes = updatedRoutes.map((r) => ({
      ...r,
      description: toTru(r.description),
      technicalSpecs: {
        ...r.technicalSpecs,
        towerSummary: toTru(r.technicalSpecs.towerSummary),
        technicalNotes: toTru(r.technicalSpecs.technicalNotes),
      },
    }));
  }

  return {
    dataset: {
      ...ds,
      version: DATASET_SCHEMA_VERSION,
      routes: updatedRoutes,
      towers: updatedTowers,
    },
    changed: true,
  };
}

export async function loadDataset(): Promise<GisDataset> {
  try {
    const db = await openDatabase();
    const result = await new Promise<GisDataset | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result as GisDataset | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (isCompatibleSchema(result)) {
      const migrated = migrateDatasetIfNeeded(result);
      if (migrated.changed) await saveDataset(migrated.dataset);
      return migrated.dataset;
    }
  } catch {
    // Fallback to localStorage if IndexedDB fails
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GisDataset;
      if (isCompatibleSchema(parsed)) {
        const migrated = migrateDatasetIfNeeded(parsed);
        if (migrated.changed) await saveDataset(migrated.dataset);
        return migrated.dataset;
      }
    }
  } catch {
    // Ignore parse error and fall back to initial dataset
  }

  const initial = createInitialDataset();
  await saveDataset(initial);
  return initial;
}

export async function saveDataset(dataset: GisDataset): Promise<void> {
  const payload: GisDataset = {
    ...dataset,
    lastSavedAt: new Date().toISOString(),
  };

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(payload, RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Continue to localStorage backup
  }

  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // localStorage may exceed quota when many large images are stored; IndexedDB still holds full data
  }
}

export async function resetDatasetToInitial(): Promise<GisDataset> {
  const initial = createInitialDataset();
  await saveDataset(initial);
  return initial;
}

export function validateBackupDataset(input: unknown): input is GisDataset {
  if (!input || typeof input !== 'object') return false;
  const candidate = input as Partial<GisDataset>;
  if (!Array.isArray(candidate.facilities) || !Array.isArray(candidate.routes) || !Array.isArray(candidate.towers)) {
    return false;
  }
  const hasValidFacilities = candidate.facilities.every(
    (f) => typeof f?.code === 'string' && typeof f?.name === 'string' && typeof f?.latitude === 'number' && typeof f?.longitude === 'number',
  );
  const hasValidRoutes = candidate.routes.every(
    (r) => typeof r?.id === 'string' && typeof r?.name === 'string' && typeof r?.colorHex === 'string',
  );
  const hasValidTowers = candidate.towers.every(
    (t) => typeof t?.code === 'string' && typeof t?.routeId === 'string',
  );
  return hasValidFacilities && hasValidRoutes && hasValidTowers;
}

export function loadLocalAlertConfig(): AlertRuleConfig {
  try {
    const raw = window.localStorage.getItem(ALERT_CONFIG_LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AlertRuleConfig>;
      if (Array.isArray(parsed.keywords) && Array.isArray(parsed.negationPhrases)) {
        const defaults = createDefaultAlertRuleConfig();
        return {
          ...defaults,
          ...parsed,
          id: defaults.id,
          keywords: parsed.keywords,
          negationPhrases: parsed.negationPhrases ?? defaults.negationPhrases,
          riskPhrases: parsed.riskPhrases ?? defaults.riskPhrases,
          preventionPhrases: parsed.preventionPhrases ?? defaults.preventionPhrases,
          remediationPhrases: parsed.remediationPhrases ?? defaults.remediationPhrases,
          verificationPhrases: parsed.verificationPhrases ?? defaults.verificationPhrases,
          objectPatterns: parsed.objectPatterns ?? defaults.objectPatterns,
        };
      }
    }
  } catch {
    // Fallback to defaults
  }
  return createDefaultAlertRuleConfig();
}

export function saveLocalAlertConfig(config: AlertRuleConfig): void {
  try {
    window.localStorage.setItem(ALERT_CONFIG_LOCAL_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalAlertStates(): Record<string, AlertHandlingState> {
  try {
    const raw = window.localStorage.getItem(ALERT_STATES_LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, AlertHandlingState>;
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    }
  } catch {
    // Ignore parse error
  }
  return {};
}

export function saveLocalAlertStates(states: Record<string, AlertHandlingState>): void {
  try {
    window.localStorage.setItem(ALERT_STATES_LOCAL_KEY, JSON.stringify(states));
  } catch {
    // Ignore storage quota errors
  }
}

