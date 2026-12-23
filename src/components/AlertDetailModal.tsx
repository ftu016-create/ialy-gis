import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  HelpCircle,
  History,
  Image as ImageIcon,
  MapPin,
  Moon,
  Save,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import {
  ALERT_CATEGORY_LABELS,
  ALERT_GROUP_LABELS,
  ALERT_SEVERITY_LABELS,
  ALERT_STATUS_LABELS,
} from '../data/defaultAlertRules';
import {
  AlertHandlingState,
  AlertHandlingStatus,
  AnalyzedAnomalyItem,
  InspectionAlertSummary,
  InspectionImageItem,
  InspectionRecord,
} from '../types/gis';
import { formatVnDate } from '../utils/exportInspectionWord';

interface AlertDetailModalProps {
  record: InspectionRecord;
  summary: InspectionAlertSummary;
  routeName: string;
  targetKind: 'route' | 'tower';
  targetId: string;
  targetLabel: string;
  handlingStatesMap: Map<string, AlertHandlingState>;
  allStatesForInspection: AlertHandlingState[];
  canEdit: boolean;
  currentUserName: string;
  onUpdateAlertState: (nextState: AlertHandlingState) => void;
  onOpenOriginalRecord?: () => void;
  onOpenLightbox: (src: string, caption?: string, capturedAt?: string) => void;
  onClose: () => void;
}

function getBatchImages(rec: InspectionRecord): InspectionImageItem[] {
  if (rec.imageItems && rec.imageItems.length > 0) return rec.imageItems;
  return (rec.images ?? []).map((src, idx) => ({
    id: `${rec.id}-img-${idx}`,
    dataUrl: src,
    caption: rec.title || rec.content || `Ảnh kiểm tra ${idx + 1}`,
    capturedAt: rec.date,
  }));
}

function highlightPhrase(excerpt: string, matchedPhrase: string): React.ReactNode {
  if (!matchedPhrase.trim()) return excerpt;
  const idx = excerpt.toLowerCase().indexOf(matchedPhrase.toLowerCase());
  if (idx === -1) return excerpt;
  const before = excerpt.slice(0, idx);
  const hit = excerpt.slice(idx, idx + matchedPhrase.length);
  const after = excerpt.slice(idx + matchedPhrase.length);
  return (
    <>
      {before}
      <mark className="px-1 py-0.5 rounded bg-amber-400/25 text-amber-200 border border-amber-400/40 font-medium">
        {hit}
      </mark>
      {after}
    </>
  );
}

export const AlertDetailModal: React.FC<AlertDetailModalProps> = ({
  record,
  summary,
  routeName,
  targetKind,
  targetId,
  targetLabel,
  handlingStatesMap,
  allStatesForInspection,
  canEdit,
  currentUserName,
  onUpdateAlertState,
  onOpenOriginalRecord,
  onOpenLightbox,
  onClose,
}) => {
  const [draftStatusByKey, setDraftStatusByKey] = useState<
    Record<string, AlertHandlingStatus>
  >({});
  const [draftNoteByKey, setDraftNoteByKey] = useState<Record<string, string>>({});
  const [savedNoticeKey, setSavedNoticeKey] = useState<string | null>(null);

  const images = useMemo(() => getBatchImages(record), [record]);
  const isNight = record.report?.shift === 'night';

  // Preserve handling history even if inspection text changed and removed the old anomalyKey
  const currentKeys = useMemo(
    () => new Set(summary.items.map((i) => i.anomalyKey)),
    [summary.items],
  );
  const historicalStatesAfterEdit = useMemo(
    () => allStatesForInspection.filter((s) => !currentKeys.has(s.anomalyKey)),
    [allStatesForInspection, currentKeys],
  );

  const getItemState = (item: AnalyzedAnomalyItem): AlertHandlingState | undefined =>
    handlingStatesMap.get(`${record.id}__${item.anomalyKey}`) ??
    allStatesForInspection.find((s) => s.anomalyKey === item.anomalyKey);

  const handleSaveItemState = (item: AnalyzedAnomalyItem) => {
    if (!canEdit) return;
    const existing = getItemState(item);
    const nextStatus =
      draftStatusByKey[item.anomalyKey] ?? existing?.status ?? 'pending';
    const nextNote = (
      draftNoteByKey[item.anomalyKey] ??
      existing?.note ??
      ''
    ).trim();
    const nowIso = new Date().toISOString();

    const nextHistory = [
      ...(existing?.history ?? []),
      {
        status: nextStatus,
        note: nextNote,
        updatedByName: currentUserName || 'Thành viên',
        updatedAt: nowIso,
      },
    ].slice(-40);

    const nextState: AlertHandlingState = {
      id: existing?.id ?? `${record.id}__${item.anomalyKey}`,
      inspectionId: record.id,
      targetKind,
      targetId,
      anomalyKey: item.anomalyKey,
      keyword: item.keyword,
      category: item.category,
      excerpt: item.originalExcerpt.slice(0, 1000),
      status: nextStatus,
      note: nextNote,
      history: nextHistory,
      updatedByName: currentUserName || 'Thành viên',
      updatedAt: nowIso,
    };

    onUpdateAlertState(nextState);
    setSavedNoticeKey(item.anomalyKey);
    window.setTimeout(() => {
      setSavedNoticeKey((curr) => (curr === item.anomalyKey ? null : curr));
    }, 2400);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 lg:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] bg-[#0A1322] border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 bg-[#080F1B] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1 text-sky-300 font-medium">
                <MapPin className="w-3 h-3" />
                {targetLabel}
              </span>
              <span>·</span>
              <span className="truncate">{routeName}</span>
              <span>·</span>
              {isNight ? (
                <span className="inline-flex items-center gap-1 text-indigo-300">
                  <Moon className="w-3 h-3" />
                  Kiểm tra đêm
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Sun className="w-3 h-3" />
                  Kiểm tra ngày
                </span>
              )}
            </div>
            <h3 className="text-sm lg:text-base font-semibold text-white mt-0.5">
              Chi tiết cảnh báo — {record.title || `Đợt kiểm tra ${formatVnDate(record.date)}`}
            </h3>
            <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono-tabular text-sky-400">
                Ngày KT: {formatVnDate(record.date)}
              </span>
              {record.inspector && <span>· Tổ KT: {record.inspector}</span>}
              {record.report?.docNumber && (
                <span className="font-mono-tabular">· Số phiếu: {record.report.docNumber}</span>
              )}
              {(record.report?.fromPosition || record.report?.toPosition) && (
                <span>
                  · Đoạn: {record.report.fromPosition || '...'} → {record.report.toPosition || '...'}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Đóng chi tiết cảnh báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="px-5 py-2.5 border-b border-slate-800 bg-[#0C1729] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-md font-medium border ${
                summary.badgeTone === 'red'
                  ? 'bg-red-950/70 border-red-600/60 text-red-200'
                  : summary.badgeTone === 'yellow'
                    ? 'bg-amber-950/70 border-amber-500/60 text-amber-200'
                    : summary.badgeTone === 'purple'
                      ? 'bg-orange-950/70 border-orange-500/60 text-orange-200'
                      : 'bg-emerald-950/70 border-emerald-600/60 text-emerald-200'
              }`}
            >
              {summary.badgeText}
            </span>
            {summary.resolvedCount > 0 && (
              <span className="px-2 py-1 rounded-md bg-emerald-950/50 border border-emerald-700/50 text-emerald-300 text-[11px]">
                ✓ {summary.resolvedCount} nội dung đã khắc phục / xác nhận
              </span>
            )}
          </div>

          {onOpenOriginalRecord && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOriginalRecord();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] font-medium cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Mở phiếu kiểm tra gốc
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {summary.items.length === 0 ? (
            <div className="p-6 rounded-xl bg-emerald-950/25 border border-emerald-700/40 text-center space-y-1.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <div className="text-sm font-medium text-emerald-200">
                Không phát hiện dấu hiệu bất thường trong nội dung đợt kiểm tra này
              </div>
              <div className="text-xs text-slate-400">
                Hệ thống đã phân tích ngữ cảnh các câu phủ định, bình thường và biện pháp phòng ngừa định kỳ.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {summary.items.map((item) => {
                const state = getItemState(item);
                const currentStatus: AlertHandlingStatus =
                  draftStatusByKey[item.anomalyKey] ??
                  state?.status ??
                  (item.category === 'resolved' ? 'resolved' : 'pending');
                const currentNote =
                  draftNoteByKey[item.anomalyKey] ?? state?.note ?? '';
                const isWorkflowDone =
                  state?.status === 'resolved' || state?.status === 'verified_ok';

                return (
                  <div
                    key={`${item.anomalyKey}-${item.fieldKey}`}
                    className={`p-4 rounded-xl border space-y-3 ${
                      item.category === 'resolved' || isWorkflowDone
                        ? 'bg-[#0C1926] border-emerald-700/40'
                        : item.category === 'needs_verification'
                          ? 'bg-[#17120C] border-orange-600/50'
                          : item.severity === 'serious'
                            ? 'bg-[#1A0E14] border-red-600/50'
                            : 'bg-[#17140B] border-amber-500/50'
                    }`}
                  >
                    {/* Top Row: Classification & Keyword */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${
                            item.category === 'resolved' || isWorkflowDone
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : item.category === 'needs_verification'
                                ? 'bg-orange-500/20 text-orange-300'
                                : item.category === 'risk_watch'
                                  ? 'bg-amber-500/20 text-amber-200'
                                  : item.severity === 'serious'
                                    ? 'bg-red-500/20 text-red-300'
                                    : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {item.category === 'resolved' || isWorkflowDone ? (
                            <ShieldCheck className="w-3 h-3" />
                          ) : item.category === 'needs_verification' ? (
                            <HelpCircle className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {isWorkflowDone && item.category !== 'resolved'
                            ? `${ALERT_STATUS_LABELS[state!.status]} (${ALERT_CATEGORY_LABELS[item.category]})`
                            : ALERT_CATEGORY_LABELS[item.category]}
                        </span>

                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-medium">
                          Từ khóa: {item.keyword}
                        </span>

                        <span
                          className={`px-2 py-0.5 rounded font-medium ${
                            item.severity === 'serious'
                              ? 'bg-red-950 text-red-300 border border-red-700/50'
                              : item.severity === 'attention'
                                ? 'bg-amber-950 text-amber-300 border border-amber-700/50'
                                : 'bg-slate-800 text-sky-300 border border-slate-700'
                          }`}
                        >
                          {ALERT_SEVERITY_LABELS[item.severity]}
                        </span>

                        {item.objectName && (
                          <span className="px-2 py-0.5 rounded bg-sky-950/70 border border-sky-700/40 text-sky-200">
                            Đối tượng: {item.objectName}
                          </span>
                        )}
                      </div>

                      <div className="text-[10px] text-slate-400">
                        Nhóm: {ALERT_GROUP_LABELS[item.group]}
                      </div>
                    </div>

                    {/* Exact Original Excerpt */}
                    <div className="p-3 rounded-lg bg-[#080F1B] border border-slate-800 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span className="font-medium text-sky-300">
                          Mục biên bản gốc: {item.fieldLabel}
                        </span>
                        {item.temporalCue && (
                          <span className="inline-flex items-center gap-1 text-amber-300">
                            <Clock className="w-3 h-3" />
                            {item.temporalCue}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {highlightPhrase(item.originalExcerpt, item.matchedPhrase)}
                      </p>
                      <div className="text-[11px] text-slate-400 pt-0.5">
                        Phân tích ngữ cảnh: <span className="text-slate-300">{item.reason}</span>
                      </div>
                    </div>

                    {/* Alert Workflow Controls (Saved separately in alert_states) */}
                    <div className="pt-1 border-t border-slate-800/80 space-y-2.5">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            Trạng thái xử lý cảnh báo
                          </label>
                          <select
                            disabled={!canEdit}
                            value={currentStatus}
                            onChange={(e) =>
                              setDraftStatusByKey((prev) => ({
                                ...prev,
                                [item.anomalyKey]: e.target.value as AlertHandlingStatus,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#080F1B] border border-slate-700 text-slate-100 text-xs disabled:opacity-70 focus:outline-none focus:border-sky-500"
                          >
                            <option value="pending">Chưa xử lý</option>
                            <option value="in_progress">Đang xử lý</option>
                            <option value="resolved">Đã xử lý</option>
                            <option value="verified_ok">Đã kiểm tra, xác nhận</option>
                          </select>
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[10px] text-slate-400 mb-1">
                            Ghi chú kiểm tra / biện pháp khắc phục
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              disabled={!canEdit}
                              value={currentNote}
                              onChange={(e) =>
                                setDraftNoteByKey((prev) => ({
                                  ...prev,
                                  [item.anomalyKey]: e.target.value,
                                }))
                              }
                              placeholder={
                                canEdit
                                  ? 'Nhập kết quả xác minh, nhân sự xử lý hoặc ghi chú...'
                                  : 'Chưa có ghi chú xử lý'
                              }
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#080F1B] border border-slate-700 text-slate-100 text-xs placeholder:text-slate-600 disabled:opacity-70 focus:outline-none focus:border-sky-500"
                            />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleSaveItemState(item)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer shrink-0"
                              >
                                <Save className="w-3.5 h-3.5" />
                                Lưu xử lý
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {savedNoticeKey === item.anomalyKey && (
                        <div className="text-[11px] text-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Đã lưu trạng thái xử lý &amp; cập nhật lịch sử cảnh báo.
                        </div>
                      )}

                      {state && state.history.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-[#080F1B]/80 border border-slate-800/80 space-y-1">
                          <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                            <History className="w-3 h-3 text-sky-400" />
                            Lịch sử xử lý cảnh báo ({state.history.length})
                          </div>
                          <div className="space-y-1 max-h-28 overflow-y-auto">
                            {[...state.history].reverse().map((h, hIdx) => (
                              <div
                                key={`${h.updatedAt}-${hIdx}`}
                                className="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-2"
                              >
                                <span className="font-mono-tabular text-[10px] text-slate-500">
                                  {new Date(h.updatedAt).toLocaleString('vi-VN')}
                                </span>
                                <span className="text-sky-300 font-medium">{h.updatedByName}:</span>
                                <span className="text-amber-300 font-medium">
                                  {ALERT_STATUS_LABELS[h.status]}
                                </span>
                                {h.note && <span className="text-slate-300">— {h.note}</span>}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Preserved Handling History if inspection content was edited */}
          {historicalStatesAfterEdit.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-sky-400" />
                Lịch sử cảnh báo đã lưu trước khi chỉnh sửa biên bản ({historicalStatesAfterEdit.length})
              </div>
              <div className="space-y-1.5">
                {historicalStatesAfterEdit.map((st) => (
                  <div
                    key={st.id}
                    className="p-2 rounded-lg bg-[#080F1B] border border-slate-800 text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-medium text-white">{st.keyword}</span>
                      <span className="text-slate-500"> · Trích dẫn cũ: </span>
                      <span className="text-slate-400">{st.excerpt}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300 text-[10px]">
                      {ALERT_STATUS_LABELS[st.status]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Original Inspection Details + Photos */}
          <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-200">
              Thông tin liên kết từ phiếu kiểm tra gốc
            </div>
            {record.description && (
              <div className="text-xs text-slate-300">
                <span className="text-sky-300 font-medium">Mô tả: </span>
                {record.description}
              </div>
            )}
            <div className="text-xs text-slate-300">
              <span className="text-slate-400 font-medium">Phát hiện: </span>
              {record.findings}
            </div>
            {record.recommendation && (
              <div className="text-xs text-amber-200">
                <span className="text-amber-400 font-medium">Đề nghị giải quyết: </span>
                {record.recommendation}
              </div>
            )}
            {record.report?.immediateActions && (
              <div className="text-xs text-emerald-200">
                <span className="text-emerald-400 font-medium">Xử lý ngay trong ca kiểm tra: </span>
                {record.report.immediateActions}
              </div>
            )}

            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                Hình ảnh đính kèm của đợt kiểm tra ({images.length})
              </div>
              {images.length === 0 ? (
                <div className="text-[11px] text-slate-500">
                  Đợt kiểm tra này chưa có hình ảnh đính kèm.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {images.map((img) => (
                    <div
                      key={img.id}
                      onClick={() =>
                        onOpenLightbox(img.dataUrl, img.caption, img.capturedAt)
                      }
                      className="group rounded-lg bg-[#080F1B] border border-slate-800 overflow-hidden cursor-zoom-in"
                    >
                      <div className="h-24 bg-black/40 overflow-hidden">
                        <img
                          src={img.dataUrl}
                          alt={img.caption}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <div className="px-2 py-1 text-[10px]">
                        <div className="text-slate-200 truncate">{img.caption}</div>
                        <div className="text-slate-500 font-mono-tabular">{img.capturedAt}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
