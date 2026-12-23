import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ClipboardList,
  Edit3,
  FileText,
  ImagePlus,
  Moon,
  Plus,
  RefreshCw,
  Save,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AlertHandlingState,
  AlertRuleConfig,
  DayInspectionItems,
  InspectionImageItem,
  InspectionRecord,
  InspectionReportData,
  InspectionShift,
  NightInspectionItems,
} from '../types/gis';
import { createDefaultAlertRuleConfig } from '../data/defaultAlertRules';
import { analyzeInspectionRecord } from '../utils/anomalyAnalyzer';
import {
  createDefaultInspectionReport,
  createEmptyTeamMembers,
  exportInspectionRecordToWord,
  formatVnDate,
} from '../utils/exportInspectionWord';
import { validateImageFileBeforeRead } from '../utils/firebaseStorage';

interface InspectionBatchDefaults {
  managementUnit?: string;
  feederLine?: string;
  fromPosition?: string;
  toPosition?: string;
}

export interface InspectionBatchSuggestions {
  managementUnits?: string[];
  docNumbers?: string[];
  positions?: string[];
  feederLines?: string[];
  periodicRequirements?: string[];
}

interface InspectionBatchSectionProps {
  inspections: InspectionRecord[];
  entityLabel: string;
  canEdit?: boolean;
  defaults?: InspectionBatchDefaults;
  suggestions?: InspectionBatchSuggestions;
  initialEditingId?: string | null;
  initialShowNew?: boolean;
  onConsumedInitial?: () => void;
  readImageFile: (file: File) => Promise<string>;
  onChangeInspections: (next: InspectionRecord[], message: string) => void;
  onOpenLightbox: (src: string, caption?: string, capturedAt?: string) => void;
  alertConfig?: AlertRuleConfig;
  alertStatesMap?: Map<string, AlertHandlingState>;
  onOpenAlertDetail?: (rec: InspectionRecord) => void;
}

const DEFAULT_MANAGEMENT_UNITS = [
  'Công ty Thủy điện Ialy',
  'Phân xưởng Vận hành Thủy điện Ialy',
  'Đội quản lý đường dây 500kV',
  'Phân xưởng Sửa chữa Thủy điện Ialy',
  'Tổ quản lý vận hành đường dây',
  'Đơn vị quản lý đường dây',
];

const DEFAULT_DOC_NUMBERS = [
  '01/PKT-ĐD',
  '01/PKT-N',
  '01/PKT-Đ',
  '01/PKT-500kV',
];

const DEFAULT_FEEDER_LINES = [
  'ĐDK 1L 500kV',
  'ĐDK 2L 500kV',
  'ĐDK 575 500kV',
];

const DEFAULT_PERIODIC_OPTIONS = [
  '1 tuần',
  '2 tuần',
  '1 tháng',
  '2 tháng',
  '3 tháng',
  '6 tháng',
  '1 năm',
  'Đột xuất',
  'Sau sự cố',
];

function uniqueClean(values: (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  values.forEach((raw) => {
    const v = (raw ?? '').trim();
    if (!v) return;
    const key = v.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(v);
    }
  });
  return out;
}

interface SuggestionInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  suggestions: string[];
  mono?: boolean;
}

const SuggestionInput: React.FC<SuggestionInputProps> = ({
  value,
  onChange,
  placeholder,
  suggestions,
  mono = false,
}) => {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setShowAll(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const filtered = useMemo(() => {
    if (showAll || !value.trim()) return suggestions;
    const q = value.trim().toLowerCase();
    const matches = suggestions.filter((s) => s.toLowerCase().includes(q));
    return matches.length > 0 ? matches : suggestions;
  }, [suggestions, value, showAll]);

  return (
    <div ref={wrapRef} className="relative">
      <input
        type="text"
        value={value}
        onFocus={() => {
          setShowAll(false);
          setOpen(true);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setShowAll(false);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
            setShowAll(false);
          }
        }}
        placeholder={placeholder}
        className={`w-full pl-2 pr-7 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-slate-100 text-[11px] placeholder:text-slate-600 focus:outline-none focus:border-sky-500 ${
          mono ? 'font-mono-tabular' : ''
        }`}
      />
      {suggestions.length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          title="Xổ gợi ý"
          onMouseDown={(e) => {
            e.preventDefault();
            if (open && showAll) {
              setOpen(false);
              setShowAll(false);
            } else {
              setShowAll(true);
              setOpen(true);
            }
          }}
          className="absolute right-0.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-sky-300 cursor-pointer"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180 text-sky-400' : ''}`}
          />
        </button>
      )}
      {open && filtered.length > 0 && (
        <div className="absolute left-0 right-0 mt-1 max-h-44 overflow-y-auto rounded-md bg-[#0A1322] border border-slate-700 shadow-2xl z-40 py-1">
          {filtered.map((opt) => {
            const isActive = opt.toLowerCase() === value.trim().toLowerCase();
            return (
              <button
                key={opt}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt);
                  setOpen(false);
                  setShowAll(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 text-[11px] transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-600/30 text-sky-200 font-medium'
                    : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                } ${mono ? 'font-mono-tabular' : ''}`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const DAY_FIELDS: {
  key: keyof DayInspectionItems;
  label: string;
  hint: string;
  rows?: number;
}[] = [
  {
    key: 'corridorTrees',
    label: 'a) Cây trong HLBV, các thay đổi xung quanh đường dây',
    hint: 'Ghi các tồn tại trong/ngoài hành lang có khả năng gây sự cố..., các nội dung cần xử lý',
    rows: 2,
  },
  {
    key: 'tower',
    label: 'b) Trụ',
    hint: 'Ghi vị trí cần xử lý như nghiêng, biến dạng, nứt hoặc mất thanh, các biển báo..., các nội dung cần xử lý',
    rows: 2,
  },
  {
    key: 'crossArm',
    label: 'c) Kết cấu xà và giá đỡ',
    hint: 'Ghi các vị trí cần xử lý, nội dung cần xử lý',
    rows: 2,
  },
  {
    key: 'foundation',
    label: 'd) Móng trụ',
    hint: 'Ghi các vị trí cần xử lý như lún, nứt, sói, lở, tình trạng bất thường, đất khu vực xung quanh, nội dung cần xử lý',
    rows: 2,
  },
  {
    key: 'conductor',
    label: 'e) Dây dẫn',
    hint: 'Ghi các vị trí cần xử lý như đứt sợi, tua, tổn thương, mối nối, diều hoặc vật lạ bám vào dây dẫn, phóng điện, dao động và âm thanh, vặn xoắn, độ võng',
    rows: 2,
  },
  {
    key: 'insulator',
    label: 'f) Cách điện',
    hint: 'Ghi các vị trí cần xử lý như vỡ, nứt, phóng điện, bụi bẩn, các hiện tượng bất thường khác, phụ kiện..., nội dung cần xử lý',
    rows: 2,
  },
  {
    key: 'groundWire',
    label: 'g) Dây chống sét, mỏ phóng chống sét, chống sét van',
    hint: 'Ghi các vị trí cần xử lý, nội dung cần xử lý',
    rows: 2,
  },
  {
    key: 'grounding',
    label: 'h) Các kết cấu tiếp đất',
    hint: 'Ghi các vị trí cần xử lý, nội dung cần xử lý',
    rows: 2,
  },
  {
    key: 'disconnector',
    label: 'j) Các dao cách ly',
    hint: 'Ghi các vị trí cần xử lý, nội dung cần xử lý',
    rows: 1,
  },
  {
    key: 'guyWire',
    label: 'k) Dây néo, móng néo',
    hint: 'Ghi các vị trí cần xử lý, nội dung cần xử lý',
    rows: 1,
  },
];

const NIGHT_FIELDS: {
  key: keyof NightInspectionItems;
  label: string;
  hint?: string;
  rows: number;
}[] = [
  {
    key: 'jointOverheating',
    label: 'a) Phát nhiệt mối nối',
    hint: 'Ghi nhận vị trí, nhiệt độ đo được hoặc dấu hiệu phát nhiệt bất thường...',
    rows: 2,
  },
  {
    key: 'discharge',
    label: 'b) Phóng điện: (âm thanh, phát sáng...) ở đường dây, chuỗi cách điện',
    hint: 'Ghi rõ vị trí, mức độ âm thanh, ánh sáng phóng điện...',
    rows: 3,
  },
  {
    key: 'incidentRisk',
    label: 'c) Các khả năng gây sự cố đường dây',
    hint: 'Ghi nhận các yếu tố tiềm ẩn nguy cơ gây sự cố ban đêm...',
    rows: 3,
  },
];

function getBatchImages(rec: InspectionRecord): InspectionImageItem[] {
  if (rec.imageItems && rec.imageItems.length > 0) return rec.imageItems;
  return (rec.images ?? []).map((src, idx) => ({
    id: `${rec.id}-img-${idx}`,
    dataUrl: src,
    caption: rec.title || rec.content || `Ảnh kiểm tra ${idx + 1}`,
    capturedAt: rec.date,
  }));
}

function summarizeReportFindings(report: InspectionReportData): string {
  const entries: string[] = [];
  if (report.shift === 'day') {
    DAY_FIELDS.forEach((f) => {
      const val = report.dayItems[f.key].trim();
      if (val) entries.push(`${f.label.split(' ')[0]} ${val}`);
    });
  } else {
    NIGHT_FIELDS.forEach((f) => {
      const val = report.nightItems[f.key].trim();
      if (val) entries.push(`${f.label.split(' ')[0]} ${val}`);
    });
  }
  if (report.otherAbnormalities.trim()) {
    entries.push(report.otherAbnormalities.trim());
  }
  return entries.join('; ');
}

export const InspectionBatchSection: React.FC<InspectionBatchSectionProps> = ({
  inspections,
  entityLabel,
  canEdit = true,
  defaults,
  suggestions,
  initialEditingId = null,
  initialShowNew = false,
  onConsumedInitial,
  readImageFile,
  onChangeInspections,
  onOpenLightbox,
  alertConfig,
  alertStatesMap,
  onOpenAlertDetail,
}) => {
  const effectiveAlertConfig = useMemo(
    () => alertConfig ?? createDefaultAlertRuleConfig(),
    [alertConfig],
  );
  const today = () => new Date().toISOString().slice(0, 10);

  const unitSuggestions = useMemo(
    () =>
      uniqueClean([
        defaults?.managementUnit,
        ...(suggestions?.managementUnits ?? []),
        ...inspections.map((r) => r.report?.managementUnit),
        ...DEFAULT_MANAGEMENT_UNITS,
      ]),
    [defaults?.managementUnit, suggestions?.managementUnits, inspections],
  );

  const docNumberSuggestions = useMemo(
    () =>
      uniqueClean([
        ...(suggestions?.docNumbers ?? []),
        ...inspections.map((r) => r.report?.docNumber),
        ...DEFAULT_DOC_NUMBERS,
      ]),
    [suggestions?.docNumbers, inspections],
  );

  const positionSuggestions = useMemo(
    () =>
      uniqueClean([
        defaults?.fromPosition,
        defaults?.toPosition,
        ...(suggestions?.positions ?? []),
        ...inspections.flatMap((r) => [r.report?.fromPosition, r.report?.toPosition]),
        'Xà Pooc tích (CT)',
        'Xà Pooc tích (OPY)',
      ]),
    [defaults?.fromPosition, defaults?.toPosition, suggestions?.positions, inspections],
  );

  const feederSuggestions = useMemo(
    () =>
      uniqueClean([
        defaults?.feederLine,
        ...(suggestions?.feederLines ?? []),
        ...inspections.map((r) => r.report?.feederLine),
        ...DEFAULT_FEEDER_LINES,
      ]),
    [defaults?.feederLine, suggestions?.feederLines, inspections],
  );

  const periodicSuggestions = useMemo(
    () =>
      uniqueClean([
        ...(suggestions?.periodicRequirements ?? []),
        ...inspections.map((r) => r.report?.periodicRequirement),
        ...DEFAULT_PERIODIC_OPTIONS,
      ]),
    [suggestions?.periodicRequirements, inspections],
  );

  const makeInitialReport = (shift: InspectionShift = 'day'): InspectionReportData =>
    createDefaultInspectionReport(shift, {
      managementUnit: defaults?.managementUnit,
      feederLine: defaults?.feederLine,
      fromPosition: defaults?.fromPosition,
      toPosition: defaults?.toPosition,
      inspectionDate: today(),
    });

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBaseline, setEditBaseline] = useState<{
    id: string;
    revision?: number;
    updatedAtServer?: string;
  } | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [report, setReport] = useState<InspectionReportData>(() => makeInitialReport('day'));

  const [imgCaption, setImgCaption] = useState('');
  const [imgCapturedAt, setImgCapturedAt] = useState(today);
  const [draftImages, setDraftImages] = useState<InspectionImageItem[]>([]);

  const resetForm = () => {
    setEditingId(null);
    setEditBaseline(null);
    setUploadError(null);
    setTitle('');
    setDescription('');
    setReport(makeInitialReport('day'));
    setImgCaption('');
    setImgCapturedAt(today());
    setDraftImages([]);
    setShowForm(false);
  };

  const handleOpenNew = () => {
    if (!canEdit) return;
    setEditingId(null);
    setEditBaseline(null);
    setUploadError(null);
    setTitle('');
    setDescription('');
    setReport(makeInitialReport('day'));
    setDraftImages([]);
    setImgCaption('');
    setImgCapturedAt(today());
    setShowForm(true);
  };

  const handleOpenEdit = (rec: InspectionRecord) => {
    if (!canEdit) return;
    setEditingId(rec.id);
    setEditBaseline({
      id: rec.id,
      revision: rec.revision,
      updatedAtServer: rec.updatedAtServer,
    });
    setUploadError(null);
    setTitle(rec.title ?? '');
    setDescription(rec.description ?? '');
    if (rec.report) {
      setReport({
        ...rec.report,
        teamMembers:
          rec.report.teamMembers.length >= 4
            ? rec.report.teamMembers.map((m) => ({ ...m }))
            : [
                ...rec.report.teamMembers.map((m) => ({ ...m })),
                ...createEmptyTeamMembers(4 - rec.report.teamMembers.length),
              ],
        dayItems: { ...rec.report.dayItems },
        nightItems: { ...rec.report.nightItems },
      });
    } else {
      const next = createDefaultInspectionReport('day', {
        managementUnit: defaults?.managementUnit,
        feederLine: defaults?.feederLine,
        fromPosition: defaults?.fromPosition,
        toPosition: defaults?.toPosition,
        inspectionDate: rec.date || today(),
        inspector: rec.inspector,
      });
      next.otherAbnormalities = rec.findings || '';
      next.issuesToResolve = rec.recommendation || '';
      setReport(next);
    }
    setDraftImages(getBatchImages(rec));
    setImgCaption('');
    setImgCapturedAt(rec.date || today());
    setShowForm(true);
  };

  useEffect(() => {
    if (!canEdit) return;
    if (initialEditingId) {
      const target = inspections.find((r) => r.id === initialEditingId);
      if (target) {
        handleOpenEdit(target);
      }
      onConsumedInitial?.();
    } else if (initialShowNew) {
      handleOpenNew();
      onConsumedInitial?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEditingId, initialShowNew, canEdit]);

  const handleUploadDraftImages = async (files: FileList | null) => {
    if (!canEdit || !files || files.length === 0) return;
    setUploadError(null);
    const added: InspectionImageItem[] = [];
    const errors: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const validationErr = validateImageFileBeforeRead(f);
      if (validationErr) {
        errors.push(validationErr);
        continue;
      }
      try {
        const dataUrl = await readImageFile(f);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          dataUrl,
          caption: imgCaption.trim() || f.name,
          capturedAt: imgCapturedAt || report.inspectionDate || today(),
          fileName: f.name,
        });
      } catch {
        errors.push(`Không thể đọc tệp ảnh "${f.name}".`);
      }
    }
    if (errors.length > 0) setUploadError(errors[0]);
    if (added.length > 0) {
      setDraftImages((prev) => [...prev, ...added]);
      setImgCaption('');
    }
  };

  const buildRecordFromDraft = (): InspectionRecord => {
    const activeMembers = report.teamMembers
      .map((m) => m.fullName.trim())
      .filter(Boolean);
    const shiftLabel = report.shift === 'night' ? 'Kiểm tra định kỳ đêm' : 'Kiểm tra định kỳ ngày';
    const inspDate = report.inspectionDate || today();
    const summaryFindings = summarizeReportFindings(report);
    const existing = editingId ? inspections.find((r) => r.id === editingId) : undefined;

    return {
      ...(existing ?? {}),
      id: editingId ?? `${Date.now()}`,
      title: title.trim() || `${shiftLabel} ${formatVnDate(inspDate)}`,
      date: inspDate,
      inspector: activeMembers.join(', ') || 'Chưa ghi rõ',
      content: `${shiftLabel}${report.feederLine.trim() ? ` - ${report.feederLine.trim()}` : ''}`,
      description: description.trim(),
      findings: summaryFindings || 'Bình thường',
      recommendation: report.issuesToResolve.trim(),
      images: draftImages.map((i) => i.dataUrl),
      imageItems: draftImages,
      report: {
        ...report,
        teamMembers: report.teamMembers.map((m) => ({ ...m })),
        dayItems: { ...report.dayItems },
        nightItems: { ...report.nightItems },
      },
    };
  };

  const handleSaveBatch = () => {
    if (!canEdit) return;
    const record = buildRecordFromDraft();
    if (editingId) {
      onChangeInspections(
        inspections.map((r) => (r.id === editingId ? record : r)),
        'Đã cập nhật đợt kiểm tra.',
      );
    } else {
      onChangeInspections([record, ...inspections], 'Đã thêm đợt kiểm tra mới.');
    }
    resetForm();
  };

  const handleExportWord = async (rec: InspectionRecord) => {
    try {
      setExportingId(rec.id);
      await exportInspectionRecordToWord(rec, {
        fallbackUnit: defaults?.managementUnit,
        fallbackFeeder: defaults?.feederLine,
        filePrefix: entityLabel,
      });
    } finally {
      setExportingId(null);
    }
  };

  const handleQuickAddImages = async (rec: InspectionRecord, files: FileList | null) => {
    if (!canEdit || !files || files.length === 0) return;
    setUploadError(null);
    const existing = getBatchImages(rec);
    const added: InspectionImageItem[] = [];
    const errors: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const validationErr = validateImageFileBeforeRead(f);
      if (validationErr) {
        errors.push(validationErr);
        continue;
      }
      try {
        const dataUrl = await readImageFile(f);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          dataUrl,
          caption: f.name,
          capturedAt: today(),
          fileName: f.name,
        });
      } catch {
        errors.push(`Không thể đọc tệp ảnh "${f.name}".`);
      }
    }
    if (errors.length > 0) setUploadError(errors[0]);
    if (added.length === 0) return;
    const merged = [...existing, ...added];
    const updated: InspectionRecord = {
      ...rec,
      images: merged.map((i) => i.dataUrl),
      imageItems: merged,
    };
    onChangeInspections(
      inspections.map((r) => (r.id === rec.id ? updated : r)),
      `Đã bổ sung ${added.length} ảnh vào đợt kiểm tra.`,
    );
  };

  const handleRemoveImageFromBatch = (rec: InspectionRecord, imgId: string) => {
    if (!canEdit) return;
    const nextImages = getBatchImages(rec).filter((i) => i.id !== imgId);
    const updated: InspectionRecord = {
      ...rec,
      images: nextImages.map((i) => i.dataUrl),
      imageItems: nextImages,
    };
    onChangeInspections(
      inspections.map((r) => (r.id === rec.id ? updated : r)),
      'Đã xóa ảnh khỏi đợt kiểm tra.',
    );
  };

  const updateTeamMember = (
    idx: number,
    field: 'fullName' | 'role' | 'workerGrade' | 'safetyGrade',
    value: string,
  ) => {
    setReport((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m, i) => (i === idx ? { ...m, [field]: value } : m)),
    }));
  };

  const liveEditingRecord = editingId
    ? inspections.find((r) => r.id === editingId) ?? null
    : null;
  const hasRemoteConflict = Boolean(
    showForm &&
      editingId &&
      editBaseline &&
      liveEditingRecord &&
      ((liveEditingRecord.revision ?? 0) > (editBaseline.revision ?? 0) ||
        (liveEditingRecord.updatedAtServer &&
          liveEditingRecord.updatedAtServer !== editBaseline.updatedAtServer)),
  );
  const wasDeletedRemotely = Boolean(
    showForm && editingId && editBaseline && !liveEditingRecord,
  );

  const totalImages = inspections.reduce((acc, r) => acc + getBatchImages(r).length, 0);

  return (
    <div className="space-y-3 text-xs">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-slate-200 flex items-center gap-1.5">
            <ClipboardList className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Đợt kiểm tra ({inspections.length})</span>
          </div>
          <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
            {totalImages} ảnh kiểm tra · {entityLabel}
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => (showForm && !editingId ? resetForm() : handleOpenNew())}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm đợt kiểm tra
          </button>
        )}
      </div>

      {uploadError && !showForm && (
        <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-700/60 text-red-200 text-[11px] flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            {uploadError}
          </span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="text-red-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Create / Edit Form following Word Template */}
      {canEdit && showForm && (
        <div className="p-3 rounded-lg bg-[#0F1B2E] border border-slate-700 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">
              {editingId ? 'Chỉnh sửa phiếu đợt kiểm tra' : 'Lập phiếu đợt kiểm tra mới'}
            </span>
            <button
              type="button"
              onClick={resetForm}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Đóng biểu mẫu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {hasRemoteConflict && liveEditingRecord && (
            <div className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/70 text-amber-100 space-y-2 text-[11px]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>Cảnh báo chỉnh sửa đồng thời:</strong> Phiếu này vừa được{' '}
                  <strong>{liveEditingRecord.updatedByName || 'thành viên khác'}</strong> cập nhật trên máy chủ lúc{' '}
                  <span className="font-mono-tabular">
                    {liveEditingRecord.updatedAtServer
                      ? new Date(liveEditingRecord.updatedAtServer).toLocaleString('vi-VN')
                      : 'vừa xong'}
                  </span>
                  . Lưu ngay sẽ ghi đè lên bản mới nhất.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenEdit(liveEditingRecord)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Tải lại bản mới nhất từ máy chủ
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditBaseline({
                      id: liveEditingRecord.id,
                      revision: liveEditingRecord.revision,
                      updatedAtServer: liveEditingRecord.updatedAtServer,
                    })
                  }
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  Tiếp tục lưu đè
                </button>
              </div>
            </div>
          )}

          {wasDeletedRemotely && (
            <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-600/60 text-red-200 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>
                Phiếu kiểm tra này vừa bị xóa trên máy chủ. Nếu bạn bấm <strong>Lưu thay đổi</strong>, hệ thống sẽ tạo lại phiếu này.
              </span>
            </div>
          )}

          {/* Shift Selector: Ngày / Đêm */}
          <div>
            <label className="block text-[11px] text-sky-300 font-medium mb-1">
              Loại phiếu kiểm tra (chọn Ngày / Đêm)
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#0A1322] border border-slate-700">
              <button
                type="button"
                onClick={() => setReport((prev) => ({ ...prev, shift: 'day' }))}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md font-medium transition-colors cursor-pointer ${
                  report.shift === 'day'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Kiểm tra ngày
              </button>
              <button
                type="button"
                onClick={() => setReport((prev) => ({ ...prev, shift: 'night' }))}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md font-medium transition-colors cursor-pointer ${
                  report.shift === 'night'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Kiểm tra đêm
              </button>
            </div>
          </div>

          {/* Batch Title */}
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Tên đợt kiểm tra</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                report.shift === 'night'
                  ? 'VD: Kiểm tra định kỳ đêm tháng 12/2026'
                  : 'VD: Kiểm tra định kỳ ngày quý IV/2026'
              }
              className="w-full px-2.5 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100 placeholder:text-slate-600"
            />
          </div>

          {/* Header Metadata matching Word form */}
          <div className="p-2.5 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2">
            <div className="text-[11px] font-semibold text-sky-300">
              Thông tin đầu phiếu
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <label className="block text-[10px] text-slate-400 mb-0.5">
                  Đơn vị quản lý đường dây
                </label>
                <SuggestionInput
                  value={report.managementUnit}
                  onChange={(val) => setReport({ ...report, managementUnit: val })}
                  suggestions={unitSuggestions}
                  placeholder="Để trống sẽ in: Đơn vị quản lý đường dây"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Số phiếu</label>
                <SuggestionInput
                  value={report.docNumber}
                  onChange={(val) => setReport({ ...report, docNumber: val })}
                  suggestions={docNumberSuggestions}
                  placeholder="VD: 12/PKT-ĐD"
                  mono
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Ngày kiểm tra</label>
                <input
                  type="date"
                  value={report.inspectionDate}
                  onChange={(e) => setReport({ ...report, inspectionDate: e.target.value })}
                  className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-slate-100 text-[11px] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Từ vị trí</label>
                <SuggestionInput
                  value={report.fromPosition}
                  onChange={(val) => setReport({ ...report, fromPosition: val })}
                  suggestions={positionSuggestions}
                  placeholder="VD: 1L1"
                  mono
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Đến vị trí</label>
                <SuggestionInput
                  value={report.toPosition}
                  onChange={(val) => setReport({ ...report, toPosition: val })}
                  suggestions={positionSuggestions}
                  placeholder="VD: 1L6"
                  mono
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">Thuộc xuất tuyến</label>
                <SuggestionInput
                  value={report.feederLine}
                  onChange={(val) => setReport({ ...report, feederLine: val })}
                  suggestions={feederSuggestions}
                  placeholder="VD: ĐDK 1L 500kV"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-0.5">
                  Yêu cầu định kỳ (/lần)
                </label>
                <SuggestionInput
                  value={report.periodicRequirement}
                  onChange={(val) => setReport({ ...report, periodicRequirement: val })}
                  suggestions={periodicSuggestions}
                  placeholder="VD: 1 tháng"
                />
              </div>
            </div>
          </div>

          {/* Inspection Team Table */}
          <div className="p-2.5 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-sky-300">
                Danh sách nhóm kiểm tra ({report.teamMembers.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setReport((prev) => ({
                    ...prev,
                    teamMembers: [
                      ...prev.teamMembers,
                      { fullName: '', role: '', workerGrade: '', safetyGrade: '' },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px] cursor-pointer"
              >
                <UserPlus className="w-3 h-3" />
                Thêm dòng
              </button>
            </div>
            <div className="space-y-1.5">
              {report.teamMembers.map((member, idx) => (
                <div
                  key={idx}
                  className="p-1.5 rounded bg-[#0F1B2E] border border-slate-800 space-y-1"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono-tabular text-slate-400 w-4 shrink-0 text-center">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={member.fullName}
                      onChange={(e) => updateTeamMember(idx, 'fullName', e.target.value)}
                      placeholder="Họ và tên"
                      className="flex-1 min-w-0 px-2 py-1 rounded bg-[#0A1322] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600"
                    />
                    {report.teamMembers.length > 4 && (
                      <button
                        type="button"
                        onClick={() =>
                          setReport((prev) => ({
                            ...prev,
                            teamMembers: prev.teamMembers.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                        title="Xóa dòng"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-12 gap-1 pl-5">
                    <input
                      type="text"
                      value={member.role}
                      onChange={(e) => updateTeamMember(idx, 'role', e.target.value)}
                      placeholder="Chức danh"
                      className="col-span-6 px-2 py-1 rounded bg-[#0A1322] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600"
                    />
                    <input
                      type="text"
                      value={member.workerGrade}
                      onChange={(e) => updateTeamMember(idx, 'workerGrade', e.target.value)}
                      placeholder="Bậc thợ"
                      className="col-span-3 px-1.5 py-1 rounded bg-[#0A1322] border border-slate-700 text-[11px] text-slate-100 text-center placeholder:text-slate-600"
                    />
                    <div className="col-span-3 flex items-center rounded bg-[#0A1322] border border-slate-700 px-1">
                      <input
                        type="text"
                        value={member.safetyGrade}
                        onChange={(e) => updateTeamMember(idx, 'safetyGrade', e.target.value)}
                        placeholder="AT"
                        className="w-full py-1 bg-transparent text-[11px] text-slate-100 text-center focus:outline-none placeholder:text-slate-600"
                      />
                      <span className="text-[10px] text-slate-400 shrink-0">/5</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 1: Inspection Items (Dynamic based on Day / Night) */}
          <div className="p-2.5 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2.5">
            <div className="text-[11px] font-semibold text-sky-300">
              {report.shift === 'day'
                ? '1. Nội dung kiểm tra ban ngày (mục a → k)'
                : '1. Nội dung kiểm tra ban đêm (mục a → c)'}
            </div>

            {report.shift === 'day'
              ? DAY_FIELDS.map((field) => (
                  <div key={field.key}>
                    <label className="block text-[11px] text-slate-200 font-medium">
                      {field.label}
                    </label>
                    <p className="text-[10px] text-slate-500 italic mb-1 leading-snug">
                      {field.hint}
                    </p>
                    <textarea
                      rows={field.rows ?? 2}
                      value={report.dayItems[field.key]}
                      onChange={(e) =>
                        setReport((prev) => ({
                          ...prev,
                          dayItems: { ...prev.dayItems, [field.key]: e.target.value },
                        }))
                      }
                      placeholder="Nhập tình trạng hiện trường / nội dung cần xử lý..."
                      className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600 leading-relaxed"
                    />
                  </div>
                ))
              : NIGHT_FIELDS.map((field) => (
                  <div key={field.key}>
                    <label className="block text-[11px] text-slate-200 font-medium">
                      {field.label}
                    </label>
                    {field.hint && (
                      <p className="text-[10px] text-slate-500 italic mb-1 leading-snug">
                        {field.hint}
                      </p>
                    )}
                    <textarea
                      rows={field.rows}
                      value={report.nightItems[field.key]}
                      onChange={(e) =>
                        setReport((prev) => ({
                          ...prev,
                          nightItems: { ...prev.nightItems, [field.key]: e.target.value },
                        }))
                      }
                      placeholder="Nhập kết quả kiểm tra ban đêm..."
                      className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600 leading-relaxed"
                    />
                  </div>
                ))}
          </div>

          {/* Section 2 & 3 */}
          <div className="p-2.5 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2">
            <div>
              <label className="block text-[11px] text-slate-200 font-medium mb-1">
                2. Các hiện tượng bất thường khác
              </label>
              <textarea
                rows={2}
                value={report.otherAbnormalities}
                onChange={(e) => setReport({ ...report, otherAbnormalities: e.target.value })}
                placeholder="Ghi nhận các hiện tượng bất thường khác (nếu có)..."
                className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-200 font-medium mb-1">
                3. Các xử lý ngay trong quá trình kiểm tra
              </label>
              <textarea
                rows={2}
                value={report.immediateActions}
                onChange={(e) => setReport({ ...report, immediateActions: e.target.value })}
                placeholder="Nội dung đã xử lý ngay tại hiện trường..."
                className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600"
              />
            </div>
          </div>

          {/* Section 4: Recommendations */}
          <div className="p-2.5 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2">
            <div className="text-[11px] font-semibold text-sky-300">4. Các đề nghị</div>
            <div>
              <label className="block text-[11px] text-slate-300 mb-0.5">
                a) Các vấn đề cần giải quyết
              </label>
              <textarea
                rows={3}
                value={report.issuesToResolve}
                onChange={(e) => setReport({ ...report, issuesToResolve: e.target.value })}
                placeholder="Liệt kê các vấn đề đề nghị giải quyết..."
                className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-300 mb-0.5">
                b) Yêu cầu về thời gian giải quyết
              </label>
              <input
                type="text"
                value={report.deadlineRequirement}
                onChange={(e) => setReport({ ...report, deadlineRequirement: e.target.value })}
                placeholder="VD: Hoàn thành trước ngày..."
                className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-300 mb-0.5">
                c) Ngày cập nhật thông tin vào hồ sơ quản lý đường dây
              </label>
              <input
                type="date"
                value={report.recordUpdateDate}
                onChange={(e) => setReport({ ...report, recordUpdateDate: e.target.value })}
                className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-300 mb-0.5">
                d) Ý kiến của Trưởng/Phó đơn vị quản lý đường dây
              </label>
              <textarea
                rows={2}
                value={report.managerOpinion}
                onChange={(e) => setReport({ ...report, managerOpinion: e.target.value })}
                placeholder="Ý kiến chỉ đạo..."
                className="w-full px-2 py-1.5 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600"
              />
            </div>
          </div>

          {/* Description field (kept) */}
          <div>
            <label className="block text-[11px] text-sky-300 font-medium mb-1">
              Mô tả đợt kiểm tra (ghi chú lưu hồ sơ GIS)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú thêm về thời tiết, phạm vi hoặc lưu ý riêng..."
              className="w-full px-2.5 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-slate-100 placeholder:text-slate-600 leading-relaxed"
            />
          </div>

          {/* Upload Images inside this Đợt kiểm tra (kept) */}
          <div className="p-2.5 rounded-lg bg-[#0A1322] border border-slate-800 space-y-2">
            <div className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
              <ImagePlus className="w-3.5 h-3.5" />
              Ảnh của đợt kiểm tra ({draftImages.length})
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={imgCapturedAt}
                onChange={(e) => setImgCapturedAt(e.target.value)}
                className="w-full px-2 py-1 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 font-mono-tabular"
              />
              <input
                type="text"
                value={imgCaption}
                onChange={(e) => setImgCaption(e.target.value)}
                placeholder="Chú thích ảnh..."
                className="w-full px-2 py-1 rounded bg-[#0F1B2E] border border-slate-700 text-[11px] text-slate-100 placeholder:text-slate-600"
              />
            </div>
            <label className="flex items-center justify-center gap-1.5 w-full py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              Tải ảnh lên đợt kiểm tra
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleUploadDraftImages(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            {uploadError && (
              <div className="p-2 rounded bg-red-950/60 border border-red-700/60 text-red-200 text-[11px] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
            {draftImages.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {draftImages.map((img) => (
                  <div
                    key={img.id}
                    className="relative rounded overflow-hidden border border-slate-700 bg-black/40"
                  >
                    <img
                      src={img.dataUrl}
                      alt={img.caption}
                      className="w-full h-16 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraftImages((prev) => prev.filter((item) => item.id !== img.id))
                      }
                      className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/80 text-red-300 hover:text-white cursor-pointer"
                      aria-label="Xóa ảnh"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Form Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleSaveBatch}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {editingId ? 'Lưu thay đổi' : 'Lưu đợt kiểm tra'}
            </button>
            <button
              type="button"
              onClick={() => void handleExportWord(buildRecordFromDraft())}
              disabled={exportingId !== null}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-medium cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Xuất Word (.docx)
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              Hủy
            </button>
          </div>
        </div>
      )}

      {/* Saved Inspection Batches List */}
      {inspections.length === 0 ? (
        <div className="py-8 text-center text-slate-400 border border-dashed border-slate-800 rounded-lg">
          Chưa có đợt kiểm tra nào. Nhấn &ldquo;Thêm đợt kiểm tra&rdquo; để lập phiếu ngày/đêm, tải ảnh và xuất file Word.
        </div>
      ) : (
        <div className="space-y-3">
          {inspections.map((rec) => {
            const imgs = getBatchImages(rec);
            const isNight = rec.report?.shift === 'night';
            const filledMembers =
              rec.report?.teamMembers.filter((m) => m.fullName.trim()).length ?? 0;
            const alertSummary = analyzeInspectionRecord(
              rec,
              effectiveAlertConfig,
              alertStatesMap,
            );

            return (
              <div
                key={rec.id}
                className="p-3 rounded-lg bg-[#0F1B2E] border border-slate-800 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-medium mb-0.5">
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
                      {rec.report?.docNumber && (
                        <span className="text-slate-400 font-mono-tabular">
                          · Số: {rec.report.docNumber}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-100 font-semibold leading-snug">
                      {rec.title || rec.content || `Đợt kiểm tra ${rec.date}`}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-sky-400 mt-0.5">
                      {formatVnDate(rec.date)}
                      {rec.inspector ? ` · ${rec.inspector}` : ''}
                      {filledMembers > 0 ? ` (${filledMembers} thành viên)` : ''}
                    </div>
                    {(rec.createdByName || rec.updatedByName) && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {rec.createdByName && <span>Tạo: {rec.createdByName}</span>}
                        {rec.createdByName && rec.updatedByName && <span> · </span>}
                        {rec.updatedByName && (
                          <span>
                            Cập nhật: {rec.updatedByName}
                            {rec.updatedAtServer
                              ? ` (${new Date(rec.updatedAtServer).toLocaleString('vi-VN')})`
                              : ''}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleExportWord(rec)}
                      disabled={exportingId === rec.id}
                      title="Xuất phiếu kiểm tra ra file Word (.docx)"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700/90 hover:bg-emerald-600 text-white text-[10px] font-medium cursor-pointer"
                    >
                      <FileText className="w-3 h-3" />
                      Word
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(rec)}
                          title="Chỉnh sửa đợt kiểm tra"
                          className="p-1 rounded text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeInspections(
                              inspections.filter((r) => r.id !== rec.id),
                              'Đã xóa đợt kiểm tra.',
                            )
                          }
                          title="Xóa đợt kiểm tra"
                          className="p-1 rounded text-red-400 hover:text-red-300 hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Alert Warning Strip */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenAlertDetail?.(rec)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      onOpenAlertDetail ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
                    } ${
                      alertSummary.badgeTone === 'red'
                        ? 'bg-red-950/75 border-red-600/60 text-red-200'
                        : alertSummary.badgeTone === 'yellow'
                          ? 'bg-amber-950/75 border-amber-500/60 text-amber-200'
                          : alertSummary.badgeTone === 'purple'
                            ? 'bg-orange-950/75 border-orange-500/60 text-orange-200'
                            : 'bg-emerald-950/60 border-emerald-700/50 text-emerald-300'
                    }`}
                  >
                    <span>{alertSummary.badgeText}</span>
                    {onOpenAlertDetail && (
                      <span className="text-[10px] opacity-80 underline ml-1">
                        Xem chi tiết
                      </span>
                    )}
                  </button>
                  {alertSummary.resolvedCount > 0 && alertSummary.unresolvedActiveCount > 0 && (
                    <span className="text-[10px] text-emerald-300">
                      · {alertSummary.resolvedCount} đã khắc phục
                    </span>
                  )}
                </div>

                {rec.report &&
                  (rec.report.fromPosition ||
                    rec.report.toPosition ||
                    rec.report.feederLine) && (
                    <div className="text-[11px] text-slate-300">
                      <span className="text-slate-400">Đoạn kiểm tra: </span>
                      Từ {rec.report.fromPosition || '...'} đến {rec.report.toPosition || '...'}
                      {rec.report.feederLine ? ` · Xuất tuyến: ${rec.report.feederLine}` : ''}
                    </div>
                  )}

                {rec.description && (
                  <div className="p-2 rounded bg-[#0A1322] border border-slate-800/80 text-slate-200 leading-relaxed whitespace-pre-wrap">
                    <span className="text-sky-300 font-medium block text-[11px] mb-0.5">
                      Mô tả:
                    </span>
                    {rec.description}
                  </div>
                )}

                <div className="text-slate-300">
                  <span className="text-slate-400">Phát hiện: </span>
                  {rec.findings}
                </div>

                {rec.recommendation && (
                  <div className="text-amber-300">
                    <span className="text-amber-400/80">Đề nghị giải quyết: </span>
                    {rec.recommendation}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">
                      Hình ảnh ({imgs.length})
                    </span>
                    {canEdit && (
                      <label className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 text-[11px] cursor-pointer">
                        <ImagePlus className="w-3 h-3" />
                        Thêm ảnh
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            void handleQuickAddImages(rec, e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>

                  {imgs.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                      {imgs.map((img) => (
                        <div
                          key={img.id}
                          className="group rounded-lg bg-[#0A1322] border border-slate-800 overflow-hidden"
                        >
                          <div className="relative h-24 bg-black/40">
                            <img
                              src={img.dataUrl}
                              alt={img.caption}
                              onClick={() =>
                                onOpenLightbox(img.dataUrl, img.caption, img.capturedAt)
                              }
                              className="w-full h-full object-cover cursor-zoom-in group-hover:scale-105 transition-transform"
                            />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleRemoveImageFromBatch(rec, img.id)}
                                title="Xóa ảnh"
                                className="absolute top-1 right-1 p-1 rounded bg-black/75 text-red-300 hover:text-white cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <div className="px-2 py-1 text-[10px]">
                            <div className="text-slate-200 truncate">{img.caption}</div>
                            <div className="text-slate-400 font-mono-tabular">{img.capturedAt}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
