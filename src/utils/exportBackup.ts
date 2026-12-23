import { GisDataset, PowerLineRoute, Tower } from '../types/gis';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeXml(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportTowersToCsv(towers: Tower[], routes: PowerLineRoute[]): void {
  const routeMap = new Map(routes.map((r) => [r.id, r.name]));

  const headers = [
    'Mã cột',
    'Tên cột',
    'Tuyến đường dây',
    'Thứ tự',
    'Vĩ độ',
    'Kinh độ',
    'Trạng thái hồ sơ',
    'Đơn vị quản lý',
    'Ngày cập nhật',
    'Loại cột',
    'Chiều cao cột',
    'Vật liệu',
    'Loại móng',
    'Số mạch',
    'Thông tin dây dẫn',
    'Thông tin cách điện',
    'Kiểu tiếp địa',
    'Kiểu bu lông neo',
    'Chiều dài khoảng đường dây',
    'Điện áp',
    'Tình trạng vận hành',
    'Ngày kiểm tra gần nhất',
    'Số ảnh thực tế',
    'Số đợt kiểm tra',
    'Số tồn tại',
  ];

  const rows = towers.map((t) => [
    t.code,
    t.name,
    routeMap.get(t.routeId) ?? t.routeId,
    t.order,
    t.latitude ?? '',
    t.longitude ?? '',
    t.status,
    t.managementUnit,
    t.updatedAt,
    t.technicalSpecs.towerType,
    t.technicalSpecs.height,
    t.technicalSpecs.material,
    t.technicalSpecs.foundationType,
    t.technicalSpecs.circuits,
    t.technicalSpecs.conductorInfo,
    t.technicalSpecs.insulatorInfo,
    t.technicalSpecs.groundingType ?? '',
    t.technicalSpecs.anchorBoltType ?? '',
    t.technicalSpecs.spanInfo ?? '',
    t.operationalSpecs.voltage,
    t.operationalSpecs.operationalStatus,
    t.operationalSpecs.lastInspectionDate,
    t.images.length,
    t.inspections.length,
    t.defects.length,
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `ialy-3d-gis-danh-sach-cot-${dateTag}.csv`);
}

export function exportDatasetToExcelXml(dataset: GisDataset): void {
  const routeMap = new Map(dataset.routes.map((r) => [r.id, r.name]));

  const towerHeader = [
    'Mã cột',
    'Tên cột',
    'Tuyến đường dây',
    'Thứ tự',
    'Vĩ độ',
    'Kinh độ',
    'Trạng thái hồ sơ',
    'Đơn vị quản lý',
    'Ngày cập nhật',
    'Loại cột',
    'Chiều cao cột',
    'Vật liệu',
    'Loại móng',
    'Số mạch',
    'Thông tin dây dẫn',
    'Thông tin cách điện',
    'Kiểu tiếp địa',
    'Kiểu bu lông neo',
    'Chiều dài khoảng đường dây',
    'Điện áp',
    'Tình trạng vận hành',
    'Ngày kiểm tra gần nhất',
    'Số ảnh thực tế',
    'Số đợt kiểm tra',
    'Số tồn tại',
  ];

  const towerRows = dataset.towers.map((t) => [
    t.code,
    t.name,
    routeMap.get(t.routeId) ?? t.routeId,
    t.order,
    t.latitude ?? 'Chưa cập nhật',
    t.longitude ?? 'Chưa cập nhật',
    t.status,
    t.managementUnit,
    t.updatedAt,
    t.technicalSpecs.towerType,
    t.technicalSpecs.height,
    t.technicalSpecs.material,
    t.technicalSpecs.foundationType,
    t.technicalSpecs.circuits,
    t.technicalSpecs.conductorInfo,
    t.technicalSpecs.insulatorInfo,
    t.technicalSpecs.groundingType ?? '',
    t.technicalSpecs.anchorBoltType ?? '',
    t.technicalSpecs.spanInfo ?? '',
    t.operationalSpecs.voltage,
    t.operationalSpecs.operationalStatus,
    t.operationalSpecs.lastInspectionDate,
    t.images.length,
    t.inspections.length,
    t.defects.length,
  ]);

  const routeHeader = [
    'Mã tuyến',
    'Tên tuyến',
    'Trạng thái hồ sơ',
    'Đơn vị quản lý',
    'Ngày cập nhật',
    'Điểm đầu',
    'Điểm cuối',
    'Chiều dài',
    'Số pha / Mạch',
    'Loại dây dẫn',
    'Dây chống sét',
    'OPGW',
    'Cột',
    'Móng trụ',
    'Tiếp địa',
    'Sứ cách điện',
    'Khung định vị / chống rung',
    'Điện áp',
    'Tình trạng vận hành',
    'Ngày kiểm tra gần nhất',
    'Số ảnh thực tế',
    'Số đợt kiểm tra',
    'Số tồn tại',
  ];

  const routeRows = dataset.routes.map((r) => [
    r.code,
    r.name,
    r.status,
    r.managementUnit,
    r.updatedAt,
    r.technicalSpecs.startPoint,
    r.technicalSpecs.endPoint,
    r.technicalSpecs.totalLengthKm || (r.officialLengthKm !== undefined ? `${r.officialLengthKm} km` : ''),
    r.technicalSpecs.circuits,
    r.technicalSpecs.conductorType,
    r.technicalSpecs.groundWireType,
    r.technicalSpecs.opgwType,
    r.technicalSpecs.towerSummary,
    r.technicalSpecs.foundationType,
    r.technicalSpecs.groundingType,
    r.technicalSpecs.insulatorInfo,
    r.technicalSpecs.spacerDamperInfo,
    r.operationalSpecs.voltage,
    r.operationalSpecs.operationalStatus,
    r.operationalSpecs.lastInspectionDate,
    r.images.length,
    r.inspections.length,
    r.defects.length,
  ]);

  const facilityHeader = ['Mã công trình', 'Tên công trình', 'Vĩ độ', 'Kinh độ', 'Đơn vị quản lý', 'Mô tả'];
  const facilityRows = dataset.facilities.map((f) => [
    f.code,
    f.name,
    f.latitude,
    f.longitude,
    f.managementUnit,
    f.description,
  ]);

  const makeRowXml = (cells: (string | number | null | undefined)[], styleId?: string) =>
    `<Row>${cells
      .map((cell) => {
        const isNum = typeof cell === 'number' && Number.isFinite(cell);
        const type = isNum ? 'Number' : 'String';
        const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : '';
        return `<Cell${styleAttr}><Data ss:Type="${type}">${escapeXml(cell)}</Data></Cell>`;
      })
      .join('')}</Row>`;

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Tuyen duong day">
    <Table>
      ${makeRowXml(routeHeader, 'Header')}
      ${routeRows.map((r) => makeRowXml(r)).join('\n      ')}
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Danh sach cot">
    <Table>
      ${makeRowXml(towerHeader, 'Header')}
      ${towerRows.map((r) => makeRowXml(r)).join('\n      ')}
    </Table>
  </Worksheet>
  <Worksheet ss:Name="Cong trinh">
    <Table>
      ${makeRowXml(facilityHeader, 'Header')}
      ${facilityRows.map((r) => makeRowXml(r)).join('\n      ')}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `ialy-3d-gis-du-lieu-${dateTag}.xls`);
}

export function exportDatasetBackupJson(dataset: GisDataset): void {
  const payload = JSON.stringify(dataset, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
  const dateTag = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  triggerDownload(blob, `ialy-3d-gis-backup-${dateTag}.json`);
}
