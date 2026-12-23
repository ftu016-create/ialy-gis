import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  Camera,
  ClipboardList,
  Cpu,
  Edit3,
  FileText,
  Gauge,
  MapPin,
  Trash2,
  Upload,
} from 'lucide-react';
import { Tower, TowerDetailTab } from '../types/gis';

interface TowerContextMenuProps {
  tower: Tower;
  x: number;
  y: number;
  canEdit?: boolean;
  canDeleteInfra?: boolean;
  onClose: () => void;
  onSelectTab: (tower: Tower, tab: TowerDetailTab, startEdit?: boolean) => void;
  onOpenInspections: (tower: Tower) => void;
  onDeleteTower: (tower: Tower) => void;
}

export const TowerContextMenu: React.FC<TowerContextMenuProps> = ({
  tower,
  x,
  y,
  canEdit = true,
  canDeleteInfra = true,
  onClose,
  onSelectTab,
  onOpenInspections,
  onDeleteTower,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  const menuWidth = 248;
  const menuHeight = 408;
  const clampedX = Math.min(x, window.innerWidth - menuWidth - 12);
  const clampedY = Math.min(Math.max(12, y), window.innerHeight - menuHeight - 12);

  const allItems: {
    id: string;
    label: string;
    icon: React.ReactNode;
    danger?: boolean;
    requiresEdit?: boolean;
    requiresDelete?: boolean;
    action: () => void;
  }[] = [
    {
      id: 'basic',
      label: '1. Thông tin cơ bản',
      icon: <FileText className="w-3.5 h-3.5 text-sky-400" />,
      action: () => onSelectTab(tower, 'basic', false),
    },
    {
      id: 'technical',
      label: '2. Thông số kỹ thuật',
      icon: <Cpu className="w-3.5 h-3.5 text-sky-400" />,
      action: () => onSelectTab(tower, 'technical', false),
    },
    {
      id: 'operational',
      label: '3. Thông số vận hành',
      icon: <Gauge className="w-3.5 h-3.5 text-sky-400" />,
      action: () => onSelectTab(tower, 'operational', false),
    },
    {
      id: 'actual-images',
      label: '4. Hình ảnh thực tế',
      icon: <Camera className="w-3.5 h-3.5 text-emerald-400" />,
      action: () => onSelectTab(tower, 'actual-images', false),
    },
    {
      id: 'inspections',
      label: '5. Đợt kiểm tra (mở cửa sổ)',
      icon: <ClipboardList className="w-3.5 h-3.5 text-amber-400" />,
      action: () => onOpenInspections(tower),
    },
    {
      id: 'defects',
      label: '6. Lưu ý và tồn tại',
      icon: <AlertCircle className="w-3.5 h-3.5 text-amber-400" />,
      action: () => onSelectTab(tower, 'defects', false),
    },
    {
      id: 'location',
      label: '7. Vị trí và tọa độ',
      icon: <MapPin className="w-3.5 h-3.5 text-sky-400" />,
      action: () => onSelectTab(tower, 'location', false),
    },
    {
      id: 'edit',
      label: '8. Chỉnh sửa thông tin',
      icon: <Edit3 className="w-3.5 h-3.5 text-blue-400" />,
      requiresEdit: true,
      action: () => onSelectTab(tower, 'basic', true),
    },
    {
      id: 'upload-image',
      label: '9. Cập nhật hình ảnh',
      icon: <Upload className="w-3.5 h-3.5 text-emerald-400" />,
      requiresEdit: true,
      action: () => onSelectTab(tower, 'actual-images', true),
    },
    {
      id: 'delete',
      label: '10. Xóa hồ sơ',
      icon: <Trash2 className="w-3.5 h-3.5 text-red-400" />,
      danger: true,
      requiresDelete: true,
      action: () => onDeleteTower(tower),
    },
  ];

  const items = allItems.filter((item) => {
    if (item.requiresEdit && !canEdit) return false;
    if (item.requiresDelete && !canDeleteInfra) return false;
    return true;
  });

  return (
    <div
      ref={menuRef}
      style={{ left: clampedX, top: clampedY, width: menuWidth }}
      className="fixed z-50 rounded-xl bg-[#0C1524]/98 border border-slate-700 shadow-2xl backdrop-blur-md py-1.5 overflow-hidden"
    >
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between">
        <span className="text-xs font-semibold text-white truncate">
          {tower.code === 'Xà Pooc tích'
            ? `Xà Pooc tích (${tower.id.endsWith('-CT') ? 'CT' : 'OPY'})`
            : `Trụ ${tower.code}`}
        </span>
        <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
          Tuyến {tower.routeId}
        </span>
      </div>
      <div className="py-1">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              item.action();
              onClose();
            }}
            className={`w-full px-3 py-1.5 text-left text-xs flex items-center gap-2.5 transition-colors cursor-pointer ${
              item.danger
                ? 'text-red-300 hover:bg-red-950/60 border-t border-slate-800/80 mt-1 pt-2'
                : 'text-slate-200 hover:bg-slate-800/90'
            }`}
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
