import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ImageLightboxProps {
  src: string;
  caption?: string;
  capturedAt?: string;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  src,
  caption,
  capturedAt,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="relative max-w-5xl max-h-[90vh] flex flex-col bg-[#0C1524] border border-slate-700 rounded-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800">
          <div className="text-xs text-slate-200 truncate pr-4">
            {caption || 'Hình ảnh hồ sơ thiết bị'}
            {capturedAt && (
              <span className="ml-2 text-slate-400 font-mono-tabular">
                · Ngày chụp: {capturedAt}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Đóng xem ảnh"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto flex items-center justify-center bg-black/60 p-4">
          <img
            src={src}
            alt={caption || 'Hình ảnh trụ điện'}
            className="max-w-full max-h-[76vh] object-contain rounded"
          />
        </div>
      </div>
    </div>
  );
};
