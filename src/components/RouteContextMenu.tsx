import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  Camera,
  ClipboardList,
  Cpu,
  Edit3,
  FileText,
  Gauge,
  Ruler,
  Trash2,
  Upload,
} from 'lucide-react';
import { PowerLineRoute, RouteDetailTab } from '../types/gis';

interface RouteContextMenuProps {
  route: PowerLineRoute;
  x: number;
  y: number;
  canEdit?: boolean;
  canDeleteInfra?: boolean;
  onClose: () => void;
  onSelectTab: (route: PowerLineRoute, tab: RouteDetailTab, startEdit?: boolean) => void;
  onOpenInspections: (route: PowerLineRoute) => void;
  onDeleteRoute: (route: PowerLineRoute) => void;
}

export const RouteContextMenu: React.FC<RouteContextMenuProps> = ({
  route,
  x,
  y,
  canEdit = true,
  canDeleteInfra = true,
  onClose,
  onSelectTab,
  onOpenInspections,
  onDeleteRoute,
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

  const menuWidth = 256;
  const menuHeight = 382;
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
      action: () => onSelectTab(route, 'basic', false),
    },
    {
      id: 'technical',
      label: '2. Thông số kỹ thuật',
      icon: <Cpu className="w-3.5 h-3.5 text-sky-400" />,
      action: () => onSelectTab(route, 'technical', false),
    },
    {
      id: 'operational',
      label: '3. Thông số vận hành',
      icon: <Gauge className="w-3.5 h-3.5 text-sky-400" />,
      action: () => onSelectTab(route, 'operational', false),
    },
    {
      id: 'actual-images',
      label: '4. Hình ảnh thực tế',
      icon: <Camera className="w-3.5 h-3.5 text-emerald-400" />,
      action: () => onSelectTab(route, 'actual-images', false),
    },
    {
      id: 'inspections',
      label: '5. Đợt kiểm tra (mở cửa sổ)',
      icon: <ClipboardList className="w-3.5 h-3.5 text-amber-400" />,
      action: () => onOpenInspections(route),
    },
    {
      id: 'defects',
      label: '6. Lưu ý và tồn tại',
      icon: <AlertCircle className="w-3.5 h-3.5 text-amber-400" />,
      action: () => onSelectTab(route, 'defects', false),
    },
    {
      id: 'spans',
      label: '7. Khoảng trụ & danh sách trụ',
      icon: <Ruler className="w-3.5 h-3.5 text-sky-400" />,
      action: () => onSelectTab(route, 'spans', false),
    },
    {
      id: 'edit',
      label: '8. Chỉnh sửa thông tin',
      icon: <Edit3 className="w-3.5 h-3.5 text-blue-400" />,
      requiresEdit: true,
      action: () => onSelectTab(route, 'basic', true),
    },
    {
      id: 'upload-image',
      label: '9. Cập nhật hình ảnh',
      icon: <Upload className="w-3.5 h-3.5 text-emerald-400" />,
      requiresEdit: true,
      action: () => onSelectTab(route, 'actual-images', true),
    },
    {
      id: 'delete',
      label: '10. Xóa hồ sơ đường dây',
      icon: <Trash2 className="w-3.5 h-3.5 text-red-400" />,
      danger: true,
      requiresDelete: true,
      action: () => onDeleteRoute(route),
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
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: route.colorHex }}
          />
          {route.code}
        </span>
        <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
          {route.officialLengthKm !== undefined
            ? `${route.officialLengthKm.toString().replace('.', ',')} km`
            : '500 kV'}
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
