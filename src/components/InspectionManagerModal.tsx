import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ClipboardList,
  Edit3,
  FileText,
  Image as ImageIcon,
  Moon,
  Plus,
  Search,
  Settings2,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  AlertHandlingState,
  AlertRuleConfig,
  GisDataset,
  InspectionAlertSummary,
  InspectionRecord,
  PowerLineRoute,
  Tower,
} from '../types/gis';
import { analyzeInspectionRecord } from '../utils/anomalyAnalyzer';
import { readImageFileAsDataUrl } from '../utils/image';
import {
  exportInspectionRecordToWord,
  formatVnDate,
} from '../utils/exportInspectionWord';
import { AlertDetailModal } from './AlertDetailModal';
import { AlertRulesConfigModal } from './AlertRulesConfigModal';
import { InspectionBatchSection } from './InspectionBatchSection';

export type InspectionTarget =
  | { kind: 'all' }
  | { kind: 'route'; id: string }
  | { kind: 'tower'; id: string };

interface InspectionManagerModalProps {
  dataset: GisDataset;
  initialTarget?: { kind: 'route' | 'tower'; id: string } | null;
  canEdit?: boolean;
  isAdmin?: boolean;
  currentUserName?: string;
  alertConfig: AlertRuleConfig;
  alertStates: Record<string, AlertHandlingState>;
  onSaveAlertConfig: (nextConfig: AlertRuleConfig) => void;
  onUpdateAlertState: (nextState: AlertHandlingState) => void;
  onClose: () => void;
  onUpdateRoute: (updated: PowerLineRoute) => void;
  onUpdateTower: (updated: Tower) => void;
  onOpenLightbox: (src: string, caption?: string, capturedAt?: string) => void;
}

function getTowerDisplayLabel(tower: Tower): string {
  if (tower.code === 'Xà Pooc tích') {
    return `Xà Pooc tích (${tower.id.endsWith('-CT') ? 'CT' : 'OPY'})`;
  }
  return `Trụ ${tower.code}`;
}

function getTowerShortPosition(tower: Tower): string {
  if (tower.code === 'Xà Pooc tích') {
    return `Xà Pooc tích (${tower.id.endsWith('-CT') ? 'CT' : 'OPY'})`;
  }
  return tower.code;
}

function countImages(rec: InspectionRecord): number {
  if (rec.imageItems && rec.imageItems.length > 0) return rec.imageItems.length;
  return rec.images?.length ?? 0;
}

interface FlattenedBatch {
  ownerKind: 'route' | 'tower';
  ownerId: string;
  ownerLabel: string;
  ownerColorHex: string;
  routeId: string;
  record: InspectionRecord;
}

export const InspectionManagerModal: React.FC<InspectionManagerModalProps> = ({
  dataset,
  initialTarget = null,
  canEdit = true,
  isAdmin = false,
  currentUserName = 'Thành viên',
  alertConfig,
  alertStates,
  onSaveAlertConfig,
  onUpdateAlertState,
  onClose,
  onUpdateRoute,
  onUpdateTower,
  onOpenLightbox,
}) => {
  const [target, setTarget] = useState<InspectionTarget>(() =>
    initialTarget ? { kind: initialTarget.kind, id: initialTarget.id } : { kind: 'all' },
  );
  const [towerRouteFilter, setTowerRouteFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [shiftFilter, setShiftFilter] = useState<'all' | 'day' | 'night'>('all');
  const [alertFilter, setAlertFilter] = useState<'all' | 'alerts' | 'serious' | 'clean'>('all');
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickTargetKey, setQuickTargetKey] = useState<string>(() =>
    dataset.routes[0] ? `route:${dataset.routes[0].id}` : '',
  );
  const [pendingEditId, setPendingEditId] = useState<string | null>(null);
  const [pendingNew, setPendingNew] = useState(false);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeAlertModal, setActiveAlertModal] = useState<{
    recordId: string;
    ownerKind: 'route' | 'tower';
    ownerId: string;
    ownerLabel: string;
    routeName: string;
  } | null>(null);
  const [showRulesConfigModal, setShowRulesConfigModal] = useState(false);
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeAlertModal) {
          setActiveAlertModal(null);
        } else if (showRulesConfigModal) {
          setShowRulesConfigModal(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, [onClose, activeAlertModal, showRulesConfigModal]);

  const notify = (msg: string) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setFeedback(msg);
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 2600);
  };

  const routeMap = useMemo(
    () => new Map(dataset.routes.map((r) => [r.id, r])),
    [dataset.routes],
  );

  const allBatches = useMemo<FlattenedBatch[]>(() => {
    const list: FlattenedBatch[] = [];
    dataset.routes.forEach((r) => {
      r.inspections.forEach((rec) => {
        list.push({
          ownerKind: 'route',
          ownerId: r.id,
          ownerLabel: r.code,
          ownerColorHex: r.colorHex,
          routeId: r.id,
          record: rec,
        });
      });
    });
    dataset.towers.forEach((t) => {
      const route = routeMap.get(t.routeId);
      t.inspections.forEach((rec) => {
        list.push({
          ownerKind: 'tower',
          ownerId: t.id,
          ownerLabel: getTowerDisplayLabel(t),
          ownerColorHex: route?.colorHex ?? '#38BDF8',
          routeId: t.routeId,
          record: rec,
        });
      });
    });
    return list.sort((a, b) => (b.record.date || '').localeCompare(a.record.date || ''));
  }, [dataset.routes, dataset.towers, routeMap]);

  const totalImages = useMemo(
    () => allBatches.reduce((sum, item) => sum + countImages(item.record), 0),
    [allBatches],
  );

  const handlingStatesMap = useMemo(() => {
    const map = new Map<string, AlertHandlingState>();
    Object.values(alertStates).forEach((st) => {
      map.set(st.id, st);
      map.set(`${st.inspectionId}__${st.anomalyKey}`, st);
    });
    return map;
  }, [alertStates]);

  const alertSummariesMap = useMemo(() => {
    const map = new Map<string, InspectionAlertSummary>();
    allBatches.forEach((b) => {
      map.set(
        b.record.id,
        analyzeInspectionRecord(b.record, alertConfig, handlingStatesMap),
      );
    });
    return map;
  }, [allBatches, alertConfig, handlingStatesMap]);

  const overviewAlertStats = useMemo(() => {
    let withAlerts = 0;
    let seriousBatches = 0;
    let cleanBatches = 0;
    allBatches.forEach((b) => {
      const s = alertSummariesMap.get(b.record.id);
      if (!s || s.unresolvedActiveCount === 0) {
        cleanBatches += 1;
      } else {
        withAlerts += 1;
        if (s.seriousCount > 0) seriousBatches += 1;
      }
    });
    return { withAlerts, seriousBatches, cleanBatches };
  }, [allBatches, alertSummariesMap]);

  const filteredBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allBatches.filter((item) => {
      if (dateFilter && item.record.date !== dateFilter) return false;
      const shift = item.record.report?.shift ?? 'day';
      if (shiftFilter !== 'all' && shift !== shiftFilter) return false;

      const summary = alertSummariesMap.get(item.record.id);
      if (alertFilter === 'alerts' && (!summary || summary.unresolvedActiveCount === 0)) {
        return false;
      }
      if (alertFilter === 'serious' && (!summary || summary.seriousCount === 0)) {
        return false;
      }
      if (alertFilter === 'clean' && summary && summary.unresolvedActiveCount > 0) {
        return false;
      }

      if (q) {
        const hay = [
          item.ownerLabel,
          item.record.title,
          item.record.description,
          item.record.inspector,
          item.record.content,
          item.record.findings,
          item.record.createdByName,
          item.record.updatedByName,
          item.record.report?.docNumber,
          item.record.report?.feederLine,
          item.record.report?.fromPosition,
          item.record.report?.toPosition,
          ...(summary?.items.map((a) => `${a.keyword} ${a.objectName}`) ?? []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allBatches, searchQuery, dateFilter, shiftFilter, alertFilter, alertSummariesMap]);

  const sidebarTowers = useMemo(() => {
    const base =
      towerRouteFilter === 'all'
        ? dataset.towers
        : dataset.towers.filter((t) => t.routeId === towerRouteFilter);
    return [...base].sort((a, b) => {
      if (a.routeId !== b.routeId) return a.routeId.localeCompare(b.routeId);
      return a.order - b.order;
    });
  }, [dataset.towers, towerRouteFilter]);

  const selectedRoute =
    target.kind === 'route' ? dataset.routes.find((r) => r.id === target.id) ?? null : null;
  const selectedTower =
    target.kind === 'tower' ? dataset.towers.find((t) => t.id === target.id) ?? null : null;

  const handleOpenQuickCreate = () => {
    if (!quickTargetKey) return;
    const [kind, id] = quickTargetKey.split(':');
    if ((kind === 'route' || kind === 'tower') && id) {
      setTarget({ kind, id });
      setPendingEditId(null);
      setPendingNew(true);
      setShowQuickCreate(false);
    }
  };

  const handleExportFromOverview = async (item: FlattenedBatch) => {
    try {
      setExportingId(item.record.id);
      const route = routeMap.get(item.routeId);
      await exportInspectionRecordToWord(item.record, {
        fallbackUnit: route?.managementUnit,
        fallbackFeeder: route?.name,
        filePrefix: item.ownerLabel,
      });
    } finally {
      setExportingId(null);
    }
  };

  const handleDeleteFromOverview = (item: FlattenedBatch) => {
    const today = new Date().toISOString().slice(0, 10);
    if (item.ownerKind === 'route') {
      const route = dataset.routes.find((r) => r.id === item.ownerId);
      if (!route) return;
      onUpdateRoute({
        ...route,
        inspections: route.inspections.filter((r) => r.id !== item.record.id),
        updatedAt: today,
      });
    } else {
      const tower = dataset.towers.find((t) => t.id === item.ownerId);
      if (!tower) return;
      onUpdateTower({
        ...tower,
        inspections: tower.inspections.filter((r) => r.id !== item.record.id),
        updatedAt: today,
      });
    }
    notify('Đã xóa đợt kiểm tra.');
  };

  const allManagementUnits = useMemo(
    () => [
      ...dataset.routes.map((r) => r.managementUnit),
      ...dataset.towers.map((t) => t.managementUnit),
    ],
    [dataset.routes, dataset.towers],
  );

  const allFeederLines = useMemo(
    () => dataset.routes.map((r) => r.name),
    [dataset.routes],
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 lg:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[90vh] bg-[#0A1322] border border-slate-700/90 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 bg-[#080F1B] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-600/20 border border-amber-500/40 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4.5 h-4.5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm lg:text-base font-semibold text-white truncate">
                Quản lý đợt kiểm tra đường dây &amp; trụ 500 kV
              </h2>
              <div className="text-[11px] text-slate-400 font-mono-tabular">
                {allBatches.length} đợt kiểm tra · {totalImages} ảnh kiểm tra · Xuất phiếu Word (.docx) chuẩn A4 ngày/đêm
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowRulesConfigModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F1B2E] hover:bg-slate-800 border border-slate-700 text-sky-300 text-xs font-medium cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Từ khóa cảnh báo ({alertConfig.keywords.filter((k) => k.enabled).length})
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
              aria-label="Đóng quản lý đợt kiểm tra"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Selector Column */}
          <aside className="w-64 lg:w-72 shrink-0 border-r border-slate-800 bg-[#080F1B]/80 flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setTarget({ kind: 'all' });
                  setPendingEditId(null);
                  setPendingNew(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  target.kind === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#0F1B2E] text-slate-200 hover:bg-slate-800 border border-slate-800'
                }`}
              >
                <span>Tất cả đợt kiểm tra</span>
                <span className="font-mono-tabular text-[11px] opacity-90">
                  {allBatches.length}
                </span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {/* Routes */}
              <div className="space-y-1.5">
                <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Tuyến đường dây ({dataset.routes.length})
                </div>
                {dataset.routes.map((route) => {
                  const isActive = target.kind === 'route' && target.id === route.id;
                  return (
                    <button
                      key={route.id}
                      type="button"
                      onClick={() => {
                        setTarget({ kind: 'route', id: route.id });
                        setPendingEditId(null);
                        setPendingNew(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-600/25 border border-sky-500/60 text-white font-medium'
                          : 'text-slate-200 hover:bg-slate-800/80 border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: route.colorHex }}
                        />
                        <span className="truncate">{route.code}</span>
                      </span>
                      <span
                        className={`font-mono-tabular text-[10px] shrink-0 ${
                          route.inspections.length > 0 ? 'text-amber-300' : 'text-slate-500'
                        }`}
                      >
                        {route.inspections.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Towers */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1 gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Trụ điện ({sidebarTowers.length})
                  </span>
                  <select
                    value={towerRouteFilter}
                    onChange={(e) => setTowerRouteFilter(e.target.value)}
                    className="bg-[#0F1B2E] border border-slate-700 rounded px-1.5 py-0.5 text-[10px] text-slate-200 focus:outline-none focus:border-sky-500"
                  >
                    <option value="all">Mọi tuyến</option>
                    {dataset.routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-0.5">
                  {sidebarTowers.map((tower) => {
                    const isActive = target.kind === 'tower' && target.id === tower.id;
                    const route = routeMap.get(tower.routeId);
                    return (
                      <button
                        key={tower.id}
                        type="button"
                        onClick={() => {
                          setTarget({ kind: 'tower', id: tower.id });
                          setPendingEditId(null);
                          setPendingNew(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-blue-600/25 border border-sky-500/60 text-white font-medium'
                            : 'text-slate-300 hover:bg-slate-800/80 border border-transparent'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: route?.colorHex ?? '#38BDF8' }}
                          />
                          <span className="truncate">{getTowerDisplayLabel(tower)}</span>
                        </span>
                        <span
                          className={`font-mono-tabular text-[10px] shrink-0 ${
                            tower.inspections.length > 0 ? 'text-amber-300' : 'text-slate-600'
                          }`}
                        >
                          {tower.inspections.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>

          {/* Right Workspace */}
          <div className="flex-1 min-w-0 overflow-y-auto p-4 lg:p-5 space-y-4">
            {feedback && (
              <div className="px-3.5 py-2 rounded-lg bg-emerald-950/80 border border-emerald-600/60 text-emerald-200 text-xs flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}

            {/* OVERVIEW OF ALL INSPECTION BATCHES */}
            {target.kind === 'all' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm theo tuyến, trụ, số phiếu, mô tả, nhân sự..."
                      className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0F1B2E] border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      <input
                        type="date"
                        value={dateFilter}
                        onChange={(e) => setDateFilter(e.target.value)}
                        title="Lọc theo ngày kiểm tra"
                        className="h-9 px-2.5 rounded-lg bg-[#0F1B2E] border border-slate-700 text-xs text-slate-100 font-mono-tabular focus:outline-none focus:border-sky-500"
                      />
                      {dateFilter && (
                        <button
                          type="button"
                          onClick={() => setDateFilter('')}
                          title="Xóa lọc ngày"
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center p-0.5 rounded-lg bg-[#0F1B2E] border border-slate-700 text-xs">
                      {(
                        [
                          { id: 'all', label: 'Tất cả' },
                          { id: 'day', label: 'Ngày' },
                          { id: 'night', label: 'Đêm' },
                        ] as { id: 'all' | 'day' | 'night'; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setShiftFilter(opt.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                            shiftFilter === opt.id
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setShowQuickCreate((v) => !v)}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Lập phiếu kiểm tra mới
                      </button>
                    )}
                  </div>
                </div>

                {/* Alert Filter Strip */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-400 mr-1">Lọc cảnh báo:</span>
                  {(
                    [
                      { id: 'all', label: `Tất cả (${allBatches.length})` },
                      {
                        id: 'alerts',
                        label: `Có bất thường / cần xác minh (${overviewAlertStats.withAlerts})`,
                      },
                      {
                        id: 'serious',
                        label: `🔴 Nghiêm trọng (${overviewAlertStats.seriousBatches})`,
                      },
                      {
                        id: 'clean',
                        label: `🟢 Không bất thường (${overviewAlertStats.cleanBatches})`,
                      },
                    ] as Array<{ id: typeof alertFilter; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAlertFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                        alertFilter === opt.id
                          ? 'bg-blue-600/30 border-sky-500/70 text-white font-medium'
                          : 'bg-[#0F1B2E] border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Inline Target Picker when creating from Overview */}
                {canEdit && showQuickCreate && (
                  <div className="p-3.5 rounded-xl bg-[#0F1B2E] border border-sky-500/50 flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[220px]">
                      <label className="block text-[11px] text-sky-300 font-medium mb-1">
                        Chọn tuyến đường dây hoặc trụ áp dụng cho đợt kiểm tra
                      </label>
                      <select
                        value={quickTargetKey}
                        onChange={(e) => setQuickTargetKey(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#0A1322] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
                      >
                        <optgroup label="Tuyến đường dây">
                          {dataset.routes.map((r) => (
                            <option key={`route:${r.id}`} value={`route:${r.id}`}>
                              {r.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Trụ điện">
                          {dataset.towers
                            .slice()
                            .sort((a, b) =>
                              a.routeId !== b.routeId
                                ? a.routeId.localeCompare(b.routeId)
                                : a.order - b.order,
                            )
                            .map((t) => (
                              <option key={`tower:${t.id}`} value={`tower:${t.id}`}>
                                {getTowerDisplayLabel(t)} ({routeMap.get(t.routeId)?.code ?? t.routeId})
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleOpenQuickCreate}
                        className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                      >
                        Mở biểu mẫu
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowQuickCreate(false)}
                        className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                )}

                {filteredBatches.length === 0 ? (
                  <div className="py-16 text-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-400 space-y-2">
                    <ClipboardList className="w-8 h-8 text-slate-600 mx-auto" />
                    <div className="text-slate-300 font-medium">
                      {allBatches.length === 0
                        ? 'Chưa có đợt kiểm tra nào được lưu.'
                        : 'Không tìm thấy đợt kiểm tra phù hợp.'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Chọn một tuyến đường dây/trụ ở danh sách bên trái hoặc nhấn &ldquo;Lập phiếu kiểm tra mới&rdquo; để bắt đầu.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredBatches.map((item) => {
                      const rec = item.record;
                      const isNight = rec.report?.shift === 'night';
                      const imgCount = countImages(rec);
                      const summary =
                        alertSummariesMap.get(rec.id) ??
                        analyzeInspectionRecord(rec, alertConfig, handlingStatesMap);
                      const routeName = routeMap.get(item.routeId)?.name ?? item.ownerLabel;

                      return (
                        <div
                          key={`${item.ownerKind}-${item.ownerId}-${rec.id}`}
                          className="p-3.5 rounded-xl bg-[#0F1B2E] border border-slate-800 hover:border-slate-700 transition-colors space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] mb-1">
                                <span className="inline-flex items-center gap-1.5 font-medium text-slate-100">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: item.ownerColorHex }}
                                  />
                                  {item.ownerLabel}
                                </span>
                                <span className="text-slate-600">·</span>
                                {isNight ? (
                                  <span className="inline-flex items-center gap-1 text-indigo-300 font-medium">
                                    <Moon className="w-3 h-3" />
                                    Kiểm tra đêm
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                                    <Sun className="w-3 h-3" />
                                    Kiểm tra ngày
                                  </span>
                                )}
                                {rec.report?.docNumber && (
                                  <span className="text-slate-400 font-mono-tabular">
                                    · Số: {rec.report.docNumber}
                                  </span>
                                )}
                              </div>
                              <div className="text-sm font-semibold text-white">
                                {rec.title || rec.content || `Đợt kiểm tra ${rec.date}`}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-mono-tabular text-sky-400">
                                  {formatVnDate(rec.date)}
                                </span>
                                {rec.inspector && <span>· {rec.inspector}</span>}
                                <span className="inline-flex items-center gap-1 text-emerald-300">
                                  <ImageIcon className="w-3 h-3" />
                                  {imgCount} ảnh
                                </span>
                              </div>
                              {(rec.createdByName || rec.updatedByName) && (
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  {rec.createdByName && <span>Tạo: {rec.createdByName}</span>}
                                  {rec.createdByName && rec.updatedByName && <span> · </span>}
                                  {rec.updatedByName && <span>Sửa: {rec.updatedByName}</span>}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleExportFromOverview(item)}
                                disabled={exportingId === rec.id}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white text-[11px] font-medium cursor-pointer"
                              >
                                <FileText className="w-3 h-3" />
                                Word
                              </button>
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTarget({ kind: item.ownerKind, id: item.ownerId });
                                      setPendingNew(false);
                                      setPendingEditId(rec.id);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    Mở sửa
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteFromOverview(item)}
                                    title="Xóa đợt kiểm tra"
                                    className="p-1.5 rounded-lg text-red-400 hover:text-red-300 hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Contextual Alert Badge (Clickable to inspect original findings & images) */}
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setActiveAlertModal({
                                  recordId: rec.id,
                                  ownerKind: item.ownerKind,
                                  ownerId: item.ownerId,
                                  ownerLabel: item.ownerLabel,
                                  routeName,
                                })
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer hover:brightness-110 ${
                                summary.badgeTone === 'red'
                                  ? 'bg-red-950/75 border-red-600/60 text-red-200'
                                  : summary.badgeTone === 'yellow'
                                    ? 'bg-amber-950/75 border-amber-500/60 text-amber-200'
                                    : summary.badgeTone === 'purple'
                                      ? 'bg-orange-950/75 border-orange-500/60 text-orange-200'
                                      : 'bg-emerald-950/60 border-emerald-700/50 text-emerald-300'
                              }`}
                            >
                              <span>{summary.badgeText}</span>
                              {summary.activeItems.length > 0 && (
                                <span className="text-[10px] opacity-85 underline ml-1">
                                  Xem cảnh báo
                                </span>
                              )}
                            </button>

                            {summary.activeItems
                              .filter((a) => {
                                const st = handlingStatesMap.get(`${rec.id}__${a.anomalyKey}`);
                                return !st || (st.status !== 'resolved' && st.status !== 'verified_ok');
                              })
                              .slice(0, 3)
                              .map((a) => (
                                <button
                                  key={`${a.anomalyKey}-${a.fieldKey}`}
                                  type="button"
                                  onClick={() =>
                                    setActiveAlertModal({
                                      recordId: rec.id,
                                      ownerKind: item.ownerKind,
                                      ownerId: item.ownerId,
                                      ownerLabel: item.ownerLabel,
                                      routeName,
                                    })
                                  }
                                  className="px-2 py-0.5 rounded bg-[#0A1322] border border-slate-700/80 text-[10px] text-slate-300 hover:text-white hover:border-sky-500/60 cursor-pointer"
                                >
                                  {a.keyword}
                                  {a.objectName ? ` (${a.objectName})` : ''}
                                </button>
                              ))}

                            {summary.resolvedCount > 0 && summary.unresolvedActiveCount > 0 && (
                              <span className="text-[10px] text-emerald-300">
                                · {summary.resolvedCount} đã khắc phục
                              </span>
                            )}
                          </div>

                          {rec.description && (
                            <p className="text-[11px] text-slate-300 bg-[#0A1322] border border-slate-800/80 rounded-lg px-2.5 py-1.5 leading-relaxed line-clamp-2">
                              <span className="text-sky-300 font-medium">Mô tả: </span>
                              {rec.description}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* SELECTED ROUTE INSPECTIONS */}
            {selectedRoute && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTarget({ kind: 'all' });
                        setPendingEditId(null);
                        setPendingNew(false);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 mb-1 cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      Tất cả đợt kiểm tra
                    </button>
                    <h3 className="text-base font-semibold text-white flex items-center gap-2 truncate">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: selectedRoute.colorHex }}
                      />
                      <span>{selectedRoute.name}</span>
                    </h3>
                  </div>
                </div>

                <InspectionBatchSection
                  key={`route-${selectedRoute.id}`}
                  inspections={selectedRoute.inspections}
                  entityLabel={selectedRoute.code}
                  canEdit={canEdit}
                  defaults={{
                    managementUnit: selectedRoute.managementUnit,
                    feederLine: selectedRoute.name,
                    fromPosition: selectedRoute.technicalSpecs.startPoint,
                    toPosition: selectedRoute.technicalSpecs.endPoint,
                  }}
                  suggestions={{
                    managementUnits: allManagementUnits,
                    positions: dataset.towers
                      .filter((t) => t.routeId === selectedRoute.id)
                      .sort((a, b) => a.order - b.order)
                      .map(getTowerShortPosition),
                    feederLines: [selectedRoute.name, ...allFeederLines],
                  }}
                  initialEditingId={pendingEditId}
                  initialShowNew={pendingNew}
                  onConsumedInitial={() => {
                    setPendingEditId(null);
                    setPendingNew(false);
                  }}
                  readImageFile={readImageFileAsDataUrl}
                  onChangeInspections={(next, msg) => {
                    onUpdateRoute({
                      ...selectedRoute,
                      inspections: next,
                      updatedAt: new Date().toISOString().slice(0, 10),
                    });
                    notify(msg);
                  }}
                  onOpenLightbox={onOpenLightbox}
                  alertConfig={alertConfig}
                  alertStatesMap={handlingStatesMap}
                  onOpenAlertDetail={(rec) =>
                    setActiveAlertModal({
                      recordId: rec.id,
                      ownerKind: 'route',
                      ownerId: selectedRoute.id,
                      ownerLabel: selectedRoute.code,
                      routeName: selectedRoute.name,
                    })
                  }
                />
              </div>
            )}

            {/* SELECTED TOWER INSPECTIONS */}
            {selectedTower && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTarget({ kind: 'all' });
                        setPendingEditId(null);
                        setPendingNew(false);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 mb-1 cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      Tất cả đợt kiểm tra
                    </button>
                    <h3 className="text-base font-semibold text-white flex items-center gap-2 truncate">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            routeMap.get(selectedTower.routeId)?.colorHex ?? '#38BDF8',
                        }}
                      />
                      <span>
                        {getTowerDisplayLabel(selectedTower)} ·{' '}
                        {routeMap.get(selectedTower.routeId)?.code ?? selectedTower.routeId}
                      </span>
                    </h3>
                  </div>
                </div>

                <InspectionBatchSection
                  key={`tower-${selectedTower.id}`}
                  inspections={selectedTower.inspections}
                  entityLabel={getTowerDisplayLabel(selectedTower)}
                  canEdit={canEdit}
                  defaults={{
                    managementUnit: selectedTower.managementUnit,
                    feederLine:
                      routeMap.get(selectedTower.routeId)?.name ?? selectedTower.routeId,
                    fromPosition: getTowerShortPosition(selectedTower),
                    toPosition: getTowerShortPosition(selectedTower),
                  }}
                  suggestions={{
                    managementUnits: allManagementUnits,
                    positions: dataset.towers
                      .filter((t) => t.routeId === selectedTower.routeId)
                      .sort((a, b) => a.order - b.order)
                      .map(getTowerShortPosition),
                    feederLines: allFeederLines,
                  }}
                  initialEditingId={pendingEditId}
                  initialShowNew={pendingNew}
                  onConsumedInitial={() => {
                    setPendingEditId(null);
                    setPendingNew(false);
                  }}
                  readImageFile={readImageFileAsDataUrl}
                  onChangeInspections={(next, msg) => {
                    onUpdateTower({
                      ...selectedTower,
                      inspections: next,
                      updatedAt: new Date().toISOString().slice(0, 10),
                    });
                    notify(msg);
                  }}
                  onOpenLightbox={onOpenLightbox}
                  alertConfig={alertConfig}
                  alertStatesMap={handlingStatesMap}
                  onOpenAlertDetail={(rec) =>
                    setActiveAlertModal({
                      recordId: rec.id,
                      ownerKind: 'tower',
                      ownerId: selectedTower.id,
                      ownerLabel: getTowerDisplayLabel(selectedTower),
                      routeName:
                        routeMap.get(selectedTower.routeId)?.name ?? selectedTower.routeId,
                    })
                  }
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Alert Detail Modal linked directly to original InspectionRecord */}
      {activeAlertModal && (() => {
        const liveBatch = allBatches.find(
          (b) =>
            b.record.id === activeAlertModal.recordId &&
            b.ownerKind === activeAlertModal.ownerKind &&
            b.ownerId === activeAlertModal.ownerId,
        );
        if (!liveBatch) return null;
        const summary =
          alertSummariesMap.get(liveBatch.record.id) ??
          analyzeInspectionRecord(liveBatch.record, alertConfig, handlingStatesMap);
        const statesForInsp = Object.values(alertStates).filter(
          (s) => s.inspectionId === liveBatch.record.id,
        );
        return (
          <AlertDetailModal
            record={liveBatch.record}
            summary={summary}
            routeName={activeAlertModal.routeName}
            targetKind={activeAlertModal.ownerKind}
            targetId={activeAlertModal.ownerId}
            targetLabel={activeAlertModal.ownerLabel}
            handlingStatesMap={handlingStatesMap}
            allStatesForInspection={statesForInsp}
            canEdit={canEdit}
            currentUserName={currentUserName}
            onUpdateAlertState={onUpdateAlertState}
            onOpenOriginalRecord={() => {
              setTarget({ kind: activeAlertModal.ownerKind, id: activeAlertModal.ownerId });
              setPendingNew(false);
              if (canEdit) {
                setPendingEditId(liveBatch.record.id);
              }
            }}
            onOpenLightbox={onOpenLightbox}
            onClose={() => setActiveAlertModal(null)}
          />
        );
      })()}

      {/* Alert Rules & Keyword Config Modal */}
      {showRulesConfigModal && (
        <AlertRulesConfigModal
          config={alertConfig}
          isAdmin={isAdmin}
          onSaveConfig={(nextConfig) => {
            onSaveAlertConfig(nextConfig);
            notify('Đã cập nhật bộ từ khóa và quy tắc cảnh báo.');
          }}
          onClose={() => setShowRulesConfigModal(false)}
        />
      )}
    </div>
  );
};
