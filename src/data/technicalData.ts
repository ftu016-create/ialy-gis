export interface SpanEntry {
  fromTo: string;
  lengthMeters: string;
}

export interface AccessoryRow {
  stt: number;
  name: string;
  code: string;
  quantity: string;
  material: string;
}

export interface EquipmentRow {
  stt: number;
  name: string;
  spec: string;
  unit: string;
  quantity: string;
}

export const STATIC_SATELLITE_MAP = {
  imageUrl: '/assets/ialy_satellite_static.jpg',
  width: 2400,
  height: 1500,
  // Exact ArcGIS World Imagery export extent (EPSG:4326)
  minLon: 107.78500000000001,
  maxLon: 107.81800000000001,
  minLat: 14.205187500000001,
  maxLat: 14.225812500000002,
  scaleLabel: '1:5.785',
} as const;

export const ROUTE_SPANS: Record<string, { totalLabel: string; spans: SpanEntry[] }> = {
  '1L': {
    totalLabel: '2,432 km',
    spans: [
      { fromTo: 'Từ Trạm CT đến 1L1', lengthMeters: '522' },
      { fromTo: 'Từ 1L1 đến 1L2', lengthMeters: '382' },
      { fromTo: 'Từ 1L2 đến 1L3', lengthMeters: '506' },
      { fromTo: 'Từ 1L3 đến 1L4', lengthMeters: '251' },
      { fromTo: 'Từ 1L4 đến 1L5', lengthMeters: '300' },
      { fromTo: 'Từ 1L5 đến 1L6', lengthMeters: '431' },
      { fromTo: 'Từ 1L6 đến Trạm OPY', lengthMeters: '40' },
    ],
  },
  '2L': {
    totalLabel: '2,243 km',
    spans: [
      { fromTo: 'Từ Trạm CT đến 2L1', lengthMeters: '565' },
      { fromTo: 'Từ 2L1 đến 2L2', lengthMeters: '213' },
      { fromTo: 'Từ 2L2 đến 2L3', lengthMeters: '460' },
      { fromTo: 'Từ 2L3 đến 2L4', lengthMeters: '276' },
      { fromTo: 'Từ 2L4 đến 2L5', lengthMeters: '266' },
      { fromTo: 'Từ 2L5 đến 2L6', lengthMeters: '423' },
      { fromTo: 'Từ 2L6 đến Trạm OPY', lengthMeters: '40' },
    ],
  },
  '575': {
    totalLabel: '1,81 km',
    spans: [
      { fromTo: 'Từ VT1 đến VT2', lengthMeters: '245,2' },
      { fromTo: 'Từ VT2 đến VT3', lengthMeters: '366' },
      { fromTo: 'Từ VT3 đến VT4', lengthMeters: '364,4' },
      { fromTo: 'Từ VT4 đến VT5', lengthMeters: '789,6' },
      { fromTo: 'Từ VT5 đến xà Pooctich Trạm OPY 500kV', lengthMeters: '44,8' },
    ],
  },
};

export const IALY_GENERAL_SPECS = [
  { label: 'Điểm đầu', value: 'Trạm chuyển tiếp' },
  { label: 'Điểm cuối', value: 'Trạm phân phối OPY 500kV' },
  { label: 'Số pha', value: '03 pha, mỗi pha phân thành 04 dây' },
  { label: 'Loại dây dẫn', value: 'ACSR-330 (Tổng 76 tấn cho 02 ĐDK)' },
  { label: 'Dây chống sét', value: 'OPGW-08 / TK70 (4,4 tấn: 1L 2,87 tấn; 2L 1,6 tấn)' },
  { label: 'Loại cột', value: 'Cột thép mạ kẽm, tổ hợp (32 trụ: 30 trụ 1 pha, 2 trụ 3 pha)' },
  { label: 'Sứ cách điện', value: 'F120/146, F300/195, F21/170 kèm phụ kiện' },
  { label: 'Chuỗi néo kép (F300/195)', value: '84 chuỗi (1L: 42; 2L: 42) · 44 bát/chuỗi' },
  { label: 'Chuỗi đỡ lèo (F70/127)', value: '60 chuỗi (1L: 30; 2L: 30) · 30 bát/chuỗi' },
  { label: 'Chuỗi néo chống sét (F120/146)', value: '42 chuỗi (1L: 28; 2L: 14) · 02 bát/chuỗi' },
  { label: 'Khung định vị dây dẫn', value: '147 khung' },
  { label: 'Móng trụ', value: 'Móng trụ bê tông cốt thép đổ tại chỗ' },
  { label: 'Tiếp địa cột', value: 'Hình tia kiểu TĐ-3 và TĐ-1 mạ kẽm (bảng trụ: TĐ-3, 3TĐ-2)' },
  { label: 'Địa hình lắp đặt', value: 'Được lắp đặt trên các sườn núi cao' },
];

export const DOUBLE_TENSION_ACCESSORIES: AccessoryRow[] = [
  { stt: 1, name: 'Cụm bắt chuỗi sứ néo', code: 'E31 70 24 00', quantity: '2', material: 'Galvanied steel' },
  { stt: 2, name: 'Mắt nối điều chỉnh', code: 'E07 08 55 99', quantity: '4', material: 'Galvanied steel' },
  { stt: 3, name: 'Vòng treo đầu tròn', code: 'OE-300', quantity: '2', material: 'Forged Galvanied steel' },
  { stt: 4, name: 'Vòng bảo vệ', code: 'E01 06 57 00', quantity: '2', material: 'Galvanied steel' },
  { stt: 5, name: 'Vòng bảo vệ', code: 'E01 06 53 20', quantity: '1', material: 'Galvanied steel' },
  { stt: 6, name: 'Mắt nối kép', code: 'E05 07 01 00', quantity: '2', material: 'Forged Galvanied steel' },
  { stt: 7, name: 'Khánh', code: 'E68 26 10 99', quantity: '1', material: 'Galvanied steel' },
  { stt: 8, name: 'Móc treo hình chữ U', code: 'E57 11 23 99', quantity: '2', material: 'Forged Galvanied steel' },
  { stt: 9, name: 'Khánh', code: 'E68 04 60 99', quantity: '2', material: 'Galvanied steel' },
  { stt: 10, name: 'Vòng bảo vệ', code: 'E01 04 20 00', quantity: '2', material: 'Galvanied steel' },
  { stt: 11, name: 'Mắt nối điều chỉnh', code: 'E07 08 56 99', quantity: '2', material: 'Galvanied steel' },
  { stt: 12, name: 'Mắt nối điều chỉnh', code: 'E07 08 63 99', quantity: '2', material: 'Galvanied steel' },
  { stt: 13, name: 'Khoá néo', code: 'E38 15 29 30', quantity: '4', material: 'Galvanied steel + Aluminium' },
  { stt: 14, name: 'Khoá lèo', code: 'E17 00 81 00', quantity: '4', material: 'Aluminium' },
  { stt: 15, name: 'Bu lông', code: 'E17 10 01 00', quantity: '12', material: 'Galvanied steel' },
  { stt: 16, name: 'Sứ cách điện', code: 'F300/195', quantity: '22x2', material: 'Toughened Glass' },
];

export const JUMPER_SUSPENSION_ACCESSORIES: AccessoryRow[] = [
  { stt: 1, name: 'Cụm bắt chuỗi đỡ', code: 'E18 -90X', quantity: '1', material: 'Galvanied steel' },
  { stt: 2, name: 'Móc treo chữ U', code: 'M7B20', quantity: '3', material: 'Galvanied steel' },
  { stt: 3, name: 'Vòng treo đầu tròn', code: 'DE 100E', quantity: '1', material: 'Galvanied steel' },
  { stt: 4, name: 'Vòng bảo vệ', code: 'C25N2C', quantity: '1', material: 'Galvanied steel' },
  { stt: 5, name: 'Mắt nối kép', code: 'BS16CCB', quantity: '1', material: 'Galvanied Iron' },
  { stt: 6, name: 'Vòng bảo vệ', code: 'AGD3MBL', quantity: '1', material: 'Galvanied steel' },
  { stt: 7, name: 'Khánh', code: 'PSP 160QG69', quantity: '1', material: 'Galvanied steel' },
  { stt: 8, name: 'Vòng treo khóa', code: 'CUB7040R', quantity: '4', material: 'Galvanied steel' },
  { stt: 9, name: 'Khóa đỡ dây dẫn', code: 'AE1D2530R', quantity: '4', material: 'Alunimium Alloy' },
  { stt: 10, name: 'Cách điện', code: 'F70/127', quantity: '30', material: 'Toughened Glass' },
];

export const GROUND_WIRE_ACCESSORIES: AccessoryRow[] = [
  { stt: 1, name: 'Móc treo hình chữ U', code: 'M7B20', quantity: '1', material: 'Galvanied steel' },
  { stt: 2, name: 'Vòng treo đầu tròn', code: 'OR 16CO', quantity: '1', material: 'Galvanied steel' },
  { stt: 3, name: 'Mỏ phóng sét', code: 'CCS30LFCO', quantity: '1', material: 'Galvanied steel' },
  { stt: 4, name: 'Mắt nối điều chỉnh', code: 'RL165-340-484', quantity: '1', material: 'Galvanied Iron' },
  { stt: 5, name: 'Mắt nối kép', code: 'BS 16CCB', quantity: '1', material: 'Galvanied steel' },
  { stt: 6, name: 'Mỏ phóng sét', code: 'CCS30LDAO', quantity: '1', material: 'Galvanied steel' },
  { stt: 7, name: 'Khoá néo dây chống sét', code: 'TT2XFK ASCR15,4', quantity: '1', material: 'Aluminium Galvanied steel' },
  { stt: 8, name: 'Khoá đỡ dây lèo', code: 'CDAXFK GUINEA', quantity: '1', material: 'Aluminium Galvanied steel' },
  { stt: 9, name: 'Cách điện', code: 'F120P/146', quantity: '2', material: 'Toughened Glass' },
];

export const IMR_575_EQUIPMENT: EquipmentRow[] = [
  { stt: 1, name: 'Cột VT1', spec: 'Ký hiệu PI 34C · Móng 2x MB10x10-6.6-4.34 · Tiếp địa RS 4', unit: 'Cột', quantity: '01' },
  { stt: 1, name: 'Cột VT2, VT3, VT4, VT5', spec: 'Ký hiệu N511-66C (Chân lệch) · Móng 4T50-48M / 4T50-38 / 2T50-48/2T65-48 / 4T55-56 · Tiếp địa RS 12D', unit: 'Cột', quantity: '04' },
  { stt: 2, name: 'Dây dẫn', spec: 'ACSR 330/43 (03 pha, mỗi pha 04 dây)', unit: 'm', quantity: '22 544' },
  { stt: 3, name: 'Sứ cách điện néo kép', spec: 'Chuỗi néo kép dây dẫn kiểu NP-30', unit: 'Chuỗi', quantity: '27' },
  { stt: 3, name: 'Sứ néo Pooctich', spec: 'Chuỗi sứ cách điện néo Pooctich kiểu NDP-30', unit: 'Chuỗi', quantity: '03' },
  { stt: 3, name: 'Sứ đỡ lèo', spec: 'Chuỗi cách điện kiểu đỡ lèo kiểu ĐL 6', unit: 'Chuỗi', quantity: '24' },
  { stt: 3, name: 'Sứ néo dây chống sét', spec: 'Chuỗi néo dây chống sét kiểu NS', unit: 'Chuỗi', quantity: '04' },
  { stt: 4, name: 'Khung định vị', spec: 'Loại FJZ-445/250', unit: 'Bộ', quantity: '213' },
  { stt: 4, name: 'Khóa néo dây', spec: 'NY-330/43', unit: 'Bộ', quantity: '—' },
  { stt: 5, name: 'Chống rung dây dẫn', spec: 'FR 3', unit: 'Bộ', quantity: '144' },
  { stt: 6, name: 'Chống rung dây chống sét', spec: 'FR 1', unit: 'Bộ', quantity: '04' },
  { stt: 7, name: 'Dây chống sét', spec: 'Phlox 116', unit: 'Mét', quantity: '313' },
  { stt: 8, name: 'Dây cáp quang', spec: 'OPGW120', unit: 'Mét', quantity: '1977' },
];
