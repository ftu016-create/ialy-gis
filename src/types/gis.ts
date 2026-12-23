export type FacilityColorKey = 'blue' | 'green' | 'orange';

export interface Facility {
  id: string;
  code: string;
  name: string;
  latitude: number;
  longitude: number;
  colorKey: FacilityColorKey;
  colorHex: string;
  description: string;
  managementUnit: string;
  updatedAt: string;
}

export type TowerStatus =
  | 'Đang cập nhật hồ sơ'
  | 'Đã hoàn thiện hồ sơ'
  | 'Chưa cập nhật tọa độ'
  | 'Cần kiểm tra';

export interface TowerTechnicalSpecs {
  towerType: string;
  height: string;
  material: string;
  foundationType: string;
  circuits: string;
  conductorInfo: string;
  insulatorInfo: string;
  groundingType?: string;
  anchorBoltType?: string;
  spanInfo?: string;
  technicalNotes: string;
}

export interface TowerOperationalSpecs {
  voltage: string;
  operationalStatus: string;
  lastInspectionDate: string;
  operationalNotes: string;
}

export interface RouteTechnicalSpecs {
  startPoint: string;
  endPoint: string;
  totalLengthKm: string;
  circuits: string;
  conductorType: string;
  conductorInfo: string;
  groundWireType: string;
  opgwType: string;
  towerSummary: string;
  foundationType: string;
  groundingType: string;
  insulatorInfo: string;
  spacerDamperInfo: string;
  terrainInfo: string;
  technicalNotes: string;
}

export interface RouteOperationalSpecs {
  voltage: string;
  operationalStatus: string;
  lastInspectionDate: string;
  operationalNotes: string;
}

export type TowerImageCategory = 'actual' | 'inspection';

export interface TowerImage {
  id: string;
  category: TowerImageCategory;
  dataUrl: string;
  capturedAt: string;
  caption: string;
  fileName: string;
}

export interface InspectionImageItem {
  id: string;
  dataUrl: string;
  caption: string;
  capturedAt: string;
  fileName?: string;
}

export type InspectionShift = 'day' | 'night';

export interface InspectionTeamMember {
  fullName: string;
  role: string;
  workerGrade: string;
  safetyGrade: string;
}

export interface DayInspectionItems {
  corridorTrees: string; // a) Cây trong HLBV, các thay đổi xung quanh đường dây
  tower: string; // b) Cột
  crossArm: string; // c) Kết cấu xà và giá đỡ
  foundation: string; // d) Móng cột
  conductor: string; // e) Dây dẫn
  insulator: string; // f) Cách điện
  groundWire: string; // g) Dây chống sét, mỏ phóng chống sét, chống sét van
  grounding: string; // h) Các kết cấu tiếp đất
  disconnector: string; // j) Các dao cách ly
  guyWire: string; // k) Dây néo, móng néo
}

export interface NightInspectionItems {
  jointOverheating: string; // a) Phát nhiệt mối nối
  discharge: string; // b) Phóng điện: (âm thanh, phát sáng...) ở đường dây, chuỗi cách điện
  incidentRisk: string; // c) Các khả năng gây sự cố đường dây
}

export interface InspectionReportData {
  shift: InspectionShift;
  managementUnit: string;
  docNumber: string;
  fromPosition: string;
  toPosition: string;
  feederLine: string;
  inspectionDate: string;
  periodicRequirement: string;
  teamMembers: InspectionTeamMember[];
  dayItems: DayInspectionItems;
  nightItems: NightInspectionItems;
  otherAbnormalities: string; // 2. Các hiện tượng bất thường khác
  immediateActions: string; // 3. Các xử lý ngay trong quá trình kiểm tra
  issuesToResolve: string; // 4.a) Các vấn đề cần giải quyết
  deadlineRequirement: string; // 4.b) Yêu cầu về thời gian giải quyết
  recordUpdateDate: string; // 4.c) Ngày cập nhật thông tin vào hồ sơ quản lý đường dây
  managerOpinion: string; // 4.d) Ý kiến của Trưởng/Phó đơn vị quản lý đường dây
}

export interface InspectionRecord {
  id: string;
  title?: string;
  date: string;
  inspector: string;
  content: string;
  description?: string;
  findings: string;
  recommendation: string;
  images: string[];
  imageItems?: InspectionImageItem[];
  report?: InspectionReportData;
}

export type DefectSeverity = 'Thấp' | 'Trung bình' | 'Cao' | 'Nghiêm trọng';
export type DefectResolutionStatus = 'Chưa xử lý' | 'Đang xử lý' | 'Đã khắc phục';

export interface DefectRecord {
  id: string;
  description: string;
  severity: DefectSeverity;
  recordedDate: string;
  remedy: string;
  resolutionStatus: DefectResolutionStatus;
}

export interface PowerLineRoute {
  id: string;
  code: string;
  name: string;
  colorHex: string;
  description: string;
  officialLengthKm?: number;
  startPoint?: string;
  endPoint?: string;
  managementUnit: string;
  updatedAt: string;
  status: TowerStatus;
  technicalSpecs: RouteTechnicalSpecs;
  operationalSpecs: RouteOperationalSpecs;
  images: TowerImage[];
  inspections: InspectionRecord[];
  defects: DefectRecord[];
}

export interface Tower {
  id: string;
  code: string;
  name: string;
  routeId: string;
  order: number;
  latitude: number | null;
  longitude: number | null;
  managementUnit: string;
  updatedAt: string;
  status: TowerStatus;
  technicalSpecs: TowerTechnicalSpecs;
  operationalSpecs: TowerOperationalSpecs;
  images: TowerImage[];
  inspections: InspectionRecord[];
  defects: DefectRecord[];
}

export interface GisDataset {
  version: number;
  lastSavedAt: string;
  facilities: Facility[];
  routes: PowerLineRoute[];
  towers: Tower[];
}

export type BaseMapType = 'satellite' | 'osm' | 'offline-grid';

export interface LayerVisibility {
  facilities: boolean;
  towers: boolean;
  powerLines: boolean;
  towerLabels: boolean;
}

export type TowerDetailTab =
  | 'basic'
  | 'technical'
  | 'operational'
  | 'actual-images'
  | 'inspections'
  | 'defects'
  | 'location';

export type RouteDetailTab =
  | 'basic'
  | 'technical'
  | 'operational'
  | 'actual-images'
  | 'inspections'
  | 'defects'
  | 'spans';
