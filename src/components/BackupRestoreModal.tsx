import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { GisDataset } from '../types/gis';
import { exportDatasetBackupJson } from '../utils/exportBackup';
import { validateBackupDataset } from '../utils/storage';

interface BackupRestoreModalProps {
  dataset: GisDataset;
  canRestore?: boolean;
  onClose: () => void;
  onRestoreDataset: (next: GisDataset) => void;
  onResetInitial: () => void;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  dataset,
  canRestore = true,
  onClose,
  onRestoreDataset,
  onResetInitial,
}) => {
  const [pendingBackup, setPendingBackup] = useState<GisDataset | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSelectBackupFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!validateBackupDataset(parsed)) {
        setErrorMsg('Tệp sao lưu không đúng định dạng dữ liệu IALY 3D GIS.');
        setPendingBackup(null);
        return;
      }
      setPendingBackup(parsed);
    } catch {
      setErrorMsg('Không thể đọc tệp JSON sao lưu. Vui lòng kiểm tra lại tệp.');
      setPendingBackup(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#0A1322] border border-slate-700 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            Sao lưu & Khôi phục dữ liệu
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Đóng hộp thoại sao lưu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Storage note */}
          <div className="p-3 rounded-lg bg-[#0F1B2E] border border-slate-800 text-slate-300 leading-relaxed">
            Dữ liệu hiện tại đang được lưu tự động trên trình duyệt (IndexedDB). Bạn có thể tải tệp sao lưu JSON về máy tính để lưu trữ lâu dài hoặc chuyển sang thiết bị khác.
            <div className="mt-1.5 font-mono-tabular text-slate-400">
              Cập nhật gần nhất: {new Date(dataset.lastSavedAt).toLocaleString('vi-VN')}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-700/60 text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Export JSON */}
          <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 flex items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-white">1. Tải bản sao lưu toàn bộ (.json)</div>
              <div className="text-slate-400 mt-0.5">
                Bao gồm {dataset.facilities.length} công trình, {dataset.routes.length} tuyến,{' '}
                {dataset.towers.length} hồ sơ trụ, hình ảnh và biên bản kiểm tra.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                exportDatasetBackupJson(dataset);
                setSuccessMsg('Đã xuất tệp sao lưu JSON thành công.');
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Tải về
            </button>
          </div>

          {/* Restore JSON */}
          <div className="p-4 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-white">2. Khôi phục từ tệp sao lưu (.json)</div>
                <div className="text-slate-400 mt-0.5">
                  {canRestore
                    ? 'Chọn tệp sao lưu đã xuất trước đó để khôi phục dữ liệu.'
                    : 'Chỉ Quản trị viên (Admin) mới được phép khôi phục/ghi đè dữ liệu tập trung.'}
                </div>
              </div>
              {canRestore && (
                <label className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-medium shrink-0 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-emerald-400" />
                  Chọn tệp
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      void handleSelectBackupFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>

            {canRestore && pendingBackup && (
              <div className="p-3 rounded-lg bg-[#0A1322] border border-emerald-700/60 space-y-2">
                <div className="text-emerald-300 font-medium">
                  Đã kiểm tra tệp sao lưu hợp lệ:
                </div>
                <div className="font-mono-tabular text-slate-300">
                  {pendingBackup.facilities.length} công trình · {pendingBackup.routes.length} tuyến ·{' '}
                  {pendingBackup.towers.length} trụ
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onRestoreDataset(pendingBackup);
                    setPendingBackup(null);
                    setSuccessMsg('Đã khôi phục dữ liệu từ bản sao lưu.');
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                >
                  Xác nhận ghi đè và khôi phục
                </button>
              </div>
            )}
          </div>

          {/* Reset initial */}
          {canRestore && (
            <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
              <span className="text-slate-400">Khôi phục về dữ liệu gốc ban đầu (21 trụ, 3 tuyến, 3 công trình)</span>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Khôi phục gốc
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetInitial();
                      setConfirmReset(false);
                      setSuccessMsg('Đã khôi phục về dữ liệu gốc ban đầu.');
                    }}
                    className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white font-medium cursor-pointer"
                  >
                    Xác nhận
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
