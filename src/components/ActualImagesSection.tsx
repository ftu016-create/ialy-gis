import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Camera, RotateCcw, Save, Trash2, Upload, ZoomIn } from 'lucide-react';
import { TowerImage } from '../types/gis';
import { validateImageFileBeforeRead } from '../utils/firebaseStorage';

interface ActualImagesSectionProps {
  title: string;
  images: TowerImage[];
  canEdit?: boolean;
  readImageFile: (file: File) => Promise<string>;
  onSaveImages: (nextImages: TowerImage[], message: string) => void;
  onOpenLightbox: (src: string, caption?: string, capturedAt?: string) => void;
}

export const ActualImagesSection: React.FC<ActualImagesSectionProps> = ({
  title,
  images,
  canEdit = true,
  readImageFile,
  onSaveImages,
  onOpenLightbox,
}) => {
  const today = () => new Date().toISOString().slice(0, 10);

  const savedActual = useMemo(
    () => images.filter((img) => img.category === 'actual'),
    [images],
  );
  const otherImages = useMemo(
    () => images.filter((img) => img.category !== 'actual'),
    [images],
  );

  const [draftList, setDraftList] = useState<TowerImage[]>(() =>
    savedActual.map((i) => ({ ...i })),
  );
  const [imageCaption, setImageCaption] = useState('');
  const [imageCapturedAt, setImageCapturedAt] = useState(today);
  const [isReading, setIsReading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Sync draft when switching entity or after external save/reset
  useEffect(() => {
    setDraftList(savedActual.map((i) => ({ ...i })));
    setUploadError(null);
  }, [savedActual]);

  const hasChanges = useMemo(() => {
    if (draftList.length !== savedActual.length) return true;
    for (let i = 0; i < draftList.length; i++) {
      const a = draftList[i];
      const b = savedActual[i];
      if (
        a.id !== b.id ||
        a.caption !== b.caption ||
        a.capturedAt !== b.capturedAt ||
        a.dataUrl !== b.dataUrl
      ) {
        return true;
      }
    }
    return false;
  }, [draftList, savedActual]);

  const handlePickFiles = async (files: FileList | null) => {
    if (!canEdit || !files || files.length === 0) return;
    setIsReading(true);
    setUploadError(null);
    try {
      const added: TowerImage[] = [];
      const errors: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const validationErr = validateImageFileBeforeRead(file);
        if (validationErr) {
          errors.push(validationErr);
          continue;
        }
        try {
          const dataUrl = await readImageFile(file);
          added.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            category: 'actual',
            dataUrl,
            capturedAt: imageCapturedAt || today(),
            caption: imageCaption.trim() || file.name,
            fileName: file.name,
          });
        } catch {
          errors.push(`Không thể đọc tệp ảnh "${file.name}".`);
        }
      }
      if (errors.length > 0) {
        setUploadError(errors[0]);
      }
      if (added.length > 0) {
        setDraftList((prev) => [...added, ...prev]);
        setImageCaption('');
      }
    } finally {
      setIsReading(false);
    }
  };

  const handleUpdateItem = (id: string, patch: Partial<Pick<TowerImage, 'caption' | 'capturedAt'>>) => {
    if (!canEdit) return;
    setDraftList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const handleRemoveItem = (id: string) => {
    if (!canEdit) return;
    setDraftList((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSave = () => {
    if (!canEdit) return;
    const cleaned = draftList.map((item) => ({
      ...item,
      caption: item.caption.trim() || item.fileName || 'Hình ảnh thực tế',
      capturedAt: item.capturedAt || today(),
    }));
    onSaveImages(
      [...cleaned, ...otherImages],
      `Đã lưu ${cleaned.length} hình ảnh thực tế.`,
    );
  };

  const handleRevert = () => {
    setDraftList(savedActual.map((i) => ({ ...i })));
    setImageCaption('');
    setUploadError(null);
  };

  return (
    <div className="space-y-3.5 text-xs">
      {/* Header / Upload Card */}
      <div className="rounded-lg bg-[#0F1B2E] border border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="font-semibold text-slate-200 flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{title}</span>
          </div>
          <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
            {draftList.length} ảnh
          </span>
        </div>

        {canEdit ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Ngày chụp</label>
                <input
                  type="date"
                  value={imageCapturedAt}
                  onChange={(e) => setImageCapturedAt(e.target.value)}
                  className="w-full px-2 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-xs text-slate-100 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Chú thích ảnh mới</label>
                <input
                  type="text"
                  value={imageCaption}
                  onChange={(e) => setImageCaption(e.target.value)}
                  placeholder="VD: Móng trụ, chuỗi sứ..."
                  className="w-full px-2 py-1.5 rounded bg-[#0A1322] border border-slate-700 text-xs text-slate-100 placeholder:text-slate-600"
                />
              </div>
            </div>

            <label className="flex items-center justify-center gap-2 w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-slate-100 text-xs font-medium cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              {isReading ? 'Đang đọc ảnh...' : 'Chọn hình ảnh thực tế để thêm'}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handlePickFiles(e.target.files);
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

            {/* Save / Revert Action Bar */}
            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={!hasChanges && draftList.length === 0}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  hasChanges
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                {hasChanges ? 'Lưu ảnh thực tế (có thay đổi)' : 'Lưu ảnh thực tế'}
              </button>
              {hasChanges && (
                <button
                  type="button"
                  onClick={handleRevert}
                  title="Hoàn tác thay đổi chưa lưu"
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Hủy
                </button>
              )}
            </div>

            {hasChanges && (
              <div className="text-[11px] text-amber-300 leading-snug">
                Bạn có thay đổi chưa lưu. Nhấn <strong>Lưu ảnh thực tế</strong> để ghi vào hồ sơ.
              </div>
            )}
          </>
        ) : (
          <div className="text-[11px] text-slate-400">
            Tài khoản hiện tại đang ở chế độ chỉ xem — bạn có thể bấm vào ảnh để phóng to kiểm tra.
          </div>
        )}
      </div>

      {/* Photo Grid with inline Caption & Date editing */}
      {draftList.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg">
          {canEdit ? (
            <>
              Chưa có hình ảnh thực tế nào. Chọn ảnh ở trên và nhấn{' '}
              <strong>Lưu ảnh thực tế</strong>.
            </>
          ) : (
            'Chưa có hình ảnh thực tế nào được lưu.'
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {draftList.map((img) => {
            const isUnsaved = !savedActual.some((s) => s.id === img.id);
            return (
              <div
                key={img.id}
                className={`group rounded-lg bg-[#0F1B2E] border overflow-hidden flex flex-col ${
                  isUnsaved ? 'border-amber-500/70' : 'border-slate-800'
                }`}
              >
                <div className="relative h-28 bg-black/50 overflow-hidden">
                  <img
                    src={img.dataUrl}
                    alt={img.caption}
                    onClick={() => onOpenLightbox(img.dataUrl, img.caption, img.capturedAt)}
                    className="w-full h-full object-cover cursor-zoom-in group-hover:scale-105 transition-transform"
                  />
                  {isUnsaved && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-600/95 text-[10px] font-medium text-white">
                      Chưa lưu
                    </span>
                  )}
                  <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenLightbox(img.dataUrl, img.caption, img.capturedAt)}
                      title="Phóng to ảnh"
                      className="p-1 rounded bg-black/75 text-slate-200 hover:text-white cursor-pointer"
                    >
                      <ZoomIn className="w-3 h-3" />
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(img.id)}
                        title="Xóa ảnh (nhấn Lưu để xác nhận)"
                        className="p-1 rounded bg-black/75 text-red-300 hover:text-red-200 hover:bg-red-950 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="p-2 space-y-1.5">
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={img.caption}
                    onChange={(e) => handleUpdateItem(img.id, { caption: e.target.value })}
                    placeholder="Chú thích ảnh..."
                    className="w-full px-1.5 py-1 rounded bg-[#0A1322] border border-slate-700/80 text-[11px] text-slate-100 focus:outline-none focus:border-sky-500 disabled:opacity-80"
                  />
                  <input
                    type="date"
                    disabled={!canEdit}
                    value={img.capturedAt}
                    onChange={(e) => handleUpdateItem(img.id, { capturedAt: e.target.value })}
                    className="w-full px-1.5 py-1 rounded bg-[#0A1322] border border-slate-700/80 text-[10px] text-slate-300 font-mono-tabular focus:outline-none focus:border-sky-500 disabled:opacity-80"
                  />
                  {img.uploadedByName && (
                    <div className="text-[10px] text-slate-500 truncate">
                      Tải lên: {img.uploadedByName}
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
