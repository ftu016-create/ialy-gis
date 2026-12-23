import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  LeaderType,
  Packer,
  PageBreak,
  Paragraph,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import {
  InspectionImageItem,
  InspectionRecord,
  InspectionReportData,
  InspectionShift,
  InspectionTeamMember,
} from '../types/gis';

const FONT_NAME = 'Times New Roman';
const FONT_SIZE = 26; // 13pt in half-points (1pt = 2 half-points)

// A4 dimensions & margins in twips (1 cm = 566.9291338583 twips)
const A4_WIDTH = 11906; // 21.0 cm
const A4_HEIGHT = 16838; // 29.7 cm
const MARGIN_LEFT = 1701; // 3.0 cm
const MARGIN_RIGHT = 1134; // 2.0 cm
const MARGIN_TOP = 1134; // 2.0 cm
const MARGIN_BOTTOM = 1134; // 2.0 cm
const CONTENT_WIDTH = A4_WIDTH - MARGIN_LEFT - MARGIN_RIGHT; // 9071 twips (16.0 cm)
const INDENT_BODY = 567; // 1.0 cm first-line indent matching PDF layout

const FONT_SPEC = {
  ascii: FONT_NAME,
  hAnsi: FONT_NAME,
  cs: FONT_NAME,
  eastAsia: FONT_NAME,
};

function makeRun(
  text: string,
  opts: { bold?: boolean; italics?: boolean; size?: number } = {},
): TextRun {
  return new TextRun({
    text,
    font: FONT_SPEC,
    size: opts.size ?? FONT_SIZE,
    bold: opts.bold ?? false,
    italics: opts.italics ?? false,
  });
}

function makeDotTab(): TextRun {
  return new TextRun({
    text: '\t',
    font: FONT_SPEC,
    size: FONT_SIZE,
  });
}

function makeDottedFillParagraph(spacingAfter = 80): Paragraph {
  return new Paragraph({
    tabStops: [
      {
        type: TabStopType.RIGHT,
        position: CONTENT_WIDTH,
        leader: LeaderType.DOT,
      },
    ],
    spacing: { before: 40, after: spacingAfter, line: 300 },
    children: [makeRun(''), makeDotTab()],
  });
}

function makeLabeledField(
  label: string,
  hint: string | null,
  value: string,
  opts: {
    firstLineIndent?: number;
    boldLabel?: boolean;
    blankExtraLines?: number;
    fillDotsWhenBlank?: boolean;
    spacingAfter?: number;
    afterHintColon?: boolean;
  } = {},
): Paragraph[] {
  const {
    firstLineIndent = INDENT_BODY,
    boldLabel = false,
    blankExtraLines = 0,
    fillDotsWhenBlank = true,
    spacingAfter = 70,
    afterHintColon = true,
  } = opts;

  const trimmed = value.trim();
  const children: TextRun[] = [makeRun(label, { bold: boldLabel })];

  if (hint) {
    children.push(makeRun(' '));
    children.push(makeRun(hint, { italics: true }));
    if (afterHintColon) {
      children.push(makeRun(': '));
    }
  } else {
    children.push(makeRun(' '));
  }

  const hasMultiline = trimmed.includes('\n');

  if (trimmed && !hasMultiline) {
    children.push(makeRun(trimmed));
    return [
      new Paragraph({
        indent: firstLineIndent > 0 ? { firstLine: firstLineIndent } : undefined,
        spacing: { before: 30, after: spacingAfter, line: 300 },
        alignment: AlignmentType.JUSTIFIED,
        children,
      }),
    ];
  }

  if (trimmed && hasMultiline) {
    const lines = trimmed.split('\n');
    const paras: Paragraph[] = [
      new Paragraph({
        indent: firstLineIndent > 0 ? { firstLine: firstLineIndent } : undefined,
        spacing: { before: 30, after: 40, line: 300 },
        alignment: AlignmentType.JUSTIFIED,
        children,
      }),
    ];
    lines.forEach((line, idx) => {
      paras.push(
        new Paragraph({
          spacing: { before: 20, after: idx === lines.length - 1 ? spacingAfter : 40, line: 300 },
          alignment: AlignmentType.JUSTIFIED,
          children: [makeRun(line)],
        }),
      );
    });
    return paras;
  }

  // Blank value -> match exact Word form dotted lines
  if (fillDotsWhenBlank && blankExtraLines === 0) {
    children.push(makeDotTab());
    return [
      new Paragraph({
        indent: firstLineIndent > 0 ? { firstLine: firstLineIndent } : undefined,
        tabStops: [
          {
            type: TabStopType.RIGHT,
            position: CONTENT_WIDTH,
            leader: LeaderType.DOT,
          },
        ],
        spacing: { before: 30, after: spacingAfter, line: 300 },
        children,
      }),
    ];
  }

  const paras: Paragraph[] = [
    new Paragraph({
      indent: firstLineIndent > 0 ? { firstLine: firstLineIndent } : undefined,
      spacing: { before: 30, after: 50, line: 300 },
      children,
    }),
  ];
  for (let i = 0; i < blankExtraLines; i++) {
    paras.push(makeDottedFillParagraph(i === blankExtraLines - 1 ? spacingAfter : 70));
  }
  return paras;
}

export function formatVnDate(isoDate: string): string {
  const trimmed = isoDate.trim();
  if (!trimmed) return '';
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return `${m[3]}/${m[2]}/${m[1]}`;
  }
  return trimmed;
}

export function createEmptyTeamMembers(count = 4): InspectionTeamMember[] {
  return Array.from({ length: count }, () => ({
    fullName: '',
    role: '',
    workerGrade: '',
    safetyGrade: '',
  }));
}

export function createDefaultInspectionReport(
  shift: InspectionShift = 'day',
  defaults: {
    managementUnit?: string;
    fromPosition?: string;
    toPosition?: string;
    feederLine?: string;
    inspectionDate?: string;
    inspector?: string;
  } = {},
): InspectionReportData {
  const members = createEmptyTeamMembers(4);
  if (defaults.inspector?.trim()) {
    members[0].fullName = defaults.inspector.trim();
  }
  return {
    shift,
    managementUnit: defaults.managementUnit?.trim() ?? '',
    docNumber: '',
    fromPosition: defaults.fromPosition?.trim() ?? '',
    toPosition: defaults.toPosition?.trim() ?? '',
    feederLine: defaults.feederLine?.trim() ?? '',
    inspectionDate: defaults.inspectionDate ?? new Date().toISOString().slice(0, 10),
    periodicRequirement: '',
    teamMembers: members,
    dayItems: {
      corridorTrees: '',
      tower: '',
      crossArm: '',
      foundation: '',
      conductor: '',
      insulator: '',
      groundWire: '',
      grounding: '',
      disconnector: '',
      guyWire: '',
    },
    nightItems: {
      jointOverheating: '',
      discharge: '',
      incidentRisk: '',
    },
    otherAbnormalities: '',
    immediateActions: '',
    issuesToResolve: '',
    deadlineRequirement: '',
    recordUpdateDate: '',
    managerOpinion: '',
  };
}

function buildTeamTable(members: InspectionTeamMember[]): Table {
  const colWidths = [740, 3180, 2651, 1250, 1250]; // sum = 9071 twips
  const thinBorder = {
    style: BorderStyle.SINGLE,
    size: 6,
    color: '000000',
  };
  const cellBorders = {
    top: thinBorder,
    bottom: thinBorder,
    left: thinBorder,
    right: thinBorder,
  };

  const makeHeaderCell = (text: string, width: number) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: cellBorders,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 80, bottom: 80, left: 90, right: 90 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [makeRun(text)],
        }),
      ],
    });

  const makeDataCell = (
    text: string,
    width: number,
    align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT,
  ) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: cellBorders,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 85, bottom: 85, left: 90, right: 90 },
      children: [
        new Paragraph({
          alignment: align,
          spacing: { before: 0, after: 0 },
          children: [makeRun(text)],
        }),
      ],
    });

  const normalizedRows =
    members.length >= 4
      ? members
      : [...members, ...createEmptyTeamMembers(4 - members.length)];

  const rows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        makeHeaderCell('Stt', colWidths[0]),
        makeHeaderCell('Họ và tên', colWidths[1]),
        makeHeaderCell('Chức danh', colWidths[2]),
        makeHeaderCell('Bậc thợ', colWidths[3]),
        makeHeaderCell('Bậc AT', colWidths[4]),
      ],
    }),
    ...normalizedRows.map((m, idx) => {
      const safetyText = m.safetyGrade.trim()
        ? m.safetyGrade.trim().includes('/')
          ? m.safetyGrade.trim()
          : `${m.safetyGrade.trim()}/5`
        : '/5';
      return new TableRow({
        children: [
          makeDataCell(String(idx + 1), colWidths[0], AlignmentType.CENTER),
          makeDataCell(m.fullName.trim(), colWidths[1], AlignmentType.LEFT),
          makeDataCell(m.role.trim(), colWidths[2], AlignmentType.LEFT),
          makeDataCell(m.workerGrade.trim(), colWidths[3], AlignmentType.CENTER),
          makeDataCell(safetyText, colWidths[4], AlignmentType.CENTER),
        ],
      });
    }),
  ];

  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: colWidths,
    rows,
  });
}

function buildSignatureTable(): Table {
  const half = Math.floor(CONTENT_WIDTH / 2);
  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const borders = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
  };

  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: [half, CONTENT_WIDTH - half],
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: half, type: WidthType.DXA },
            borders,
            margins: { top: 120, bottom: 0, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 40, after: 40 },
                children: [makeRun('Đơn vị quản lý đường dây', { bold: true })],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 60 },
                children: [makeRun('Trưởng /Phó đơn vị', { bold: true })],
              }),
            ],
          }),
          new TableCell({
            width: { size: CONTENT_WIDTH - half, type: WidthType.DXA },
            borders,
            margins: { top: 120, bottom: 0, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 40, after: 40 },
                children: [makeRun('TM. Nhóm kiểm tra', { bold: true })],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildReportFromRecord(
  record: InspectionRecord,
  fallbackUnit?: string,
  fallbackFeeder?: string,
): InspectionReportData {
  if (record.report) return record.report;
  const base = createDefaultInspectionReport('day', {
    managementUnit: fallbackUnit,
    feederLine: fallbackFeeder,
    inspectionDate: record.date,
    inspector: record.inspector,
  });
  base.otherAbnormalities = record.findings || '';
  base.issuesToResolve = record.recommendation || '';
  if (record.description && !base.dayItems.corridorTrees) {
    base.dayItems.corridorTrees = '';
  }
  return base;
}

interface PreparedImage {
  data: Uint8Array;
  type: 'jpg' | 'png' | 'gif' | 'bmp';
  width: number;
  height: number;
  caption: string;
  capturedAt: string;
}

function getRecordImages(record: InspectionRecord): InspectionImageItem[] {
  if (record.imageItems && record.imageItems.length > 0) {
    return record.imageItems.filter((img) => Boolean(img?.dataUrl));
  }
  return (record.images ?? [])
    .filter(Boolean)
    .map((src, idx) => ({
      id: `${record.id}-img-${idx}`,
      dataUrl: src,
      caption: `Ảnh kiểm tra ${idx + 1}`,
      capturedAt: record.date || '',
    }));
}

function dataUrlToUint8Array(dataUrl: string): { bytes: Uint8Array; mime: string } | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  if (!mimeMatch) return null;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { bytes, mime: mimeMatch[1].toLowerCase() };
  } catch {
    return null;
  }
}

function mimeToDocxImageType(mime: string): 'jpg' | 'png' | 'gif' | 'bmp' | null {
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/bmp') return 'bmp';
  return null;
}

function fitDimensions(
  natW: number,
  natH: number,
  maxW: number,
  maxH: number,
): { width: number; height: number } {
  const safeW = Math.max(1, natW);
  const safeH = Math.max(1, natH);
  const ratio = Math.min(maxW / safeW, maxH / safeH, 1);
  return {
    width: Math.max(1, Math.round(safeW * ratio)),
    height: Math.max(1, Math.round(safeH * ratio)),
  };
}

async function loadImageElement(src: string, withCors: boolean): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    if (withCors) {
      el.crossOrigin = 'anonymous';
    }
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image load failed'));
    el.src = src;
  });
}

async function prepareImageForDocx(item: InspectionImageItem): Promise<PreparedImage | null> {
  try {
    if (item.dataUrl.startsWith('data:')) {
      const img = await loadImageElement(item.dataUrl, false);
      const natW = img.naturalWidth || img.width || 800;
      const natH = img.naturalHeight || img.height || 600;
      const parsed = dataUrlToUint8Array(item.dataUrl);
      const docxType = parsed ? mimeToDocxImageType(parsed.mime) : null;
      if (parsed && docxType) {
        return {
          data: parsed.bytes,
          type: docxType,
          width: natW,
          height: natH,
          caption: item.caption || '',
          capturedAt: item.capturedAt || '',
        };
      }
      // Re-encode non-standard data URL formats (e.g. webp) to JPEG
      const maxEdge = 1400;
      const scale = Math.max(natW, natH) > maxEdge ? maxEdge / Math.max(natW, natH) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(natW * scale));
      canvas.height = Math.max(1, Math.round(natH * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
      const reEncoded = dataUrlToUint8Array(jpegUrl);
      if (!reEncoded) return null;
      return {
        data: reEncoded.bytes,
        type: 'jpg',
        width: canvas.width,
        height: canvas.height,
        caption: item.caption || '',
        capturedAt: item.capturedAt || '',
      };
    }

    // Remote URL (e.g. Firebase Storage downloadURL): try fetch -> Blob -> exact bytes + dimensions
    try {
      const resp = await fetch(item.dataUrl, { mode: 'cors' });
      if (resp.ok) {
        const blob = await resp.blob();
        const objectUrl = URL.createObjectURL(blob);
        try {
          const img = await loadImageElement(objectUrl, false);
          const natW = img.naturalWidth || img.width || 800;
          const natH = img.naturalHeight || img.height || 600;
          const docxType = mimeToDocxImageType((blob.type || '').toLowerCase());
          if (docxType) {
            const buf = await blob.arrayBuffer();
            return {
              data: new Uint8Array(buf),
              type: docxType,
              width: natW,
              height: natH,
              caption: item.caption || '',
              capturedAt: item.capturedAt || '',
            };
          }
          const maxEdge = 1400;
          const scale = Math.max(natW, natH) > maxEdge ? maxEdge / Math.max(natW, natH) : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(natW * scale));
          canvas.height = Math.max(1, Math.round(natH * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
            const parsed = dataUrlToUint8Array(jpegUrl);
            if (parsed) {
              return {
                data: parsed.bytes,
                type: 'jpg',
                width: canvas.width,
                height: canvas.height,
                caption: item.caption || '',
                capturedAt: item.capturedAt || '',
              };
            }
          }
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }
    } catch {
      // Fallback below via direct <img> + canvas
    }

    const img = await loadImageElement(item.dataUrl, true);
    const natW = img.naturalWidth || img.width || 800;
    const natH = img.naturalHeight || img.height || 600;
    const maxEdge = 1400;
    const scale = Math.max(natW, natH) > maxEdge ? maxEdge / Math.max(natW, natH) : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(natW * scale));
    canvas.height = Math.max(1, Math.round(natH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
    const parsed = dataUrlToUint8Array(jpegUrl);
    if (!parsed) return null;

    return {
      data: parsed.bytes,
      type: 'jpg',
      width: canvas.width,
      height: canvas.height,
      caption: item.caption || '',
      capturedAt: item.capturedAt || '',
    };
  } catch {
    return null;
  }
}

async function buildImagesAppendix(
  record: InspectionRecord,
  dateDisplay: string,
): Promise<(Paragraph | Table)[]> {
  const rawItems = getRecordImages(record);
  if (rawItems.length === 0) return [];

  const prepared: PreparedImage[] = [];
  for (const item of rawItems) {
    const img = await prepareImageForDocx(item);
    if (img) prepared.push(img);
  }
  if (prepared.length === 0) return [];

  const headerElements: (Paragraph | Table)[] = [
    new Paragraph({
      children: [new PageBreak()],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 40, after: 80, line: 300 },
      children: [makeRun('PHỤ LỤC HÌNH ẢNH ĐÍNH KÈM', { bold: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 200, line: 280 },
      children: [
        makeRun(
          `(Đính kèm Phiếu kiểm tra ngày ${dateDisplay} — Tổng số: ${prepared.length} ảnh)`,
          { italics: true },
        ),
      ],
    }),
  ];

  // Single image: render large and centered
  if (prepared.length === 1) {
    const img = prepared[0];
    const dims = fitDimensions(img.width, img.height, 520, 390);
    const captionText = img.caption.trim() || 'Ảnh kiểm tra 1';
    const dateSuffix = formatVnDate(img.capturedAt);
    return [
      ...headerElements,
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 80 },
        children: [
          new ImageRun({
            type: img.type,
            data: img.data,
            transformation: dims,
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 40, after: 120, line: 280 },
        children: [
          makeRun(`Hình 1: `, { bold: true }),
          makeRun(dateSuffix ? `${captionText} (${dateSuffix})` : captionText, {
            italics: true,
          }),
        ],
      }),
    ];
  }

  // Multiple images: crisp 2-column grid matching CONTENT_WIDTH (9071 twips = 16 cm)
  const colWidth = Math.floor(CONTENT_WIDTH / 2);
  const colWidths = [colWidth, CONTENT_WIDTH - colWidth];
  const cellBorder = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };
  const noBorder = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'FFFFFF',
  };
  const framedBorders = {
    top: cellBorder,
    bottom: cellBorder,
    left: cellBorder,
    right: cellBorder,
  };
  const emptyBorders = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
  };

  const makeImageCell = (img: PreparedImage | null, index: number, width: number): TableCell => {
    if (!img) {
      return new TableCell({
        width: { size: width, type: WidthType.DXA },
        borders: emptyBorders,
        children: [new Paragraph({ children: [] })],
      });
    }

    const dims = fitDimensions(img.width, img.height, 268, 220);
    const captionText = img.caption.trim() || `Ảnh kiểm tra ${index + 1}`;
    const dateSuffix = formatVnDate(img.capturedAt);

    return new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: framedBorders,
      verticalAlign: VerticalAlign.TOP,
      margins: { top: 100, bottom: 100, left: 90, right: 90 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 20, after: 60 },
          children: [
            new ImageRun({
              type: img.type,
              data: img.data,
              transformation: dims,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 20, after: 0, line: 260 },
          children: [
            makeRun(`Hình ${index + 1}: `, { bold: true }),
            makeRun(dateSuffix ? `${captionText} (${dateSuffix})` : captionText, {
              italics: true,
            }),
          ],
        }),
      ],
    });
  };

  const rows: TableRow[] = [];
  for (let i = 0; i < prepared.length; i += 2) {
    rows.push(
      new TableRow({
        cantSplit: true,
        children: [
          makeImageCell(prepared[i], i, colWidths[0]),
          makeImageCell(prepared[i + 1] ?? null, i + 1, colWidths[1]),
        ],
      }),
    );
  }

  return [
    ...headerElements,
    new Table({
      width: { size: CONTENT_WIDTH, type: WidthType.DXA },
      columnWidths: colWidths,
      rows,
    }),
  ];
}

export async function exportInspectionRecordToWord(
  record: InspectionRecord,
  options: { fallbackUnit?: string; fallbackFeeder?: string; filePrefix?: string } = {},
): Promise<void> {
  const report = buildReportFromRecord(
    record,
    options.fallbackUnit,
    options.fallbackFeeder,
  );
  const isNight = report.shift === 'night';

  const unitHeader = report.managementUnit.trim() || 'Đơn vị quản lý đường dây';
  const docNumberText = report.docNumber.trim()
    ? `Số: ${report.docNumber.trim()}`
    : isNight
      ? 'Số: ...../.......'
      : 'Số: ......./........';

  const fromText = report.fromPosition.trim() || '......';
  const toText = report.toPosition.trim() || '....';
  const feederText = report.feederLine.trim() || '....';
  const dateDisplay = formatVnDate(report.inspectionDate) || '.............';
  const periodicText = report.periodicRequirement.trim()
    ? `${report.periodicRequirement.trim()}/lần.`
    : isNight
      ? '............/lần.'
      : '....../lần.';

  const children: (Paragraph | Table)[] = [
    // Top-left header block
    new Paragraph({
      spacing: { before: 0, after: 60, line: 280 },
      children: [makeRun(unitHeader, { bold: true })],
    }),
    new Paragraph({
      spacing: { before: 0, after: 220, line: 280 },
      children: [makeRun(docNumberText, { bold: true })],
    }),

    // Title
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 240, line: 320 },
      children: [
        makeRun(
          isNight
            ? 'PHIẾU KIỂM TRA ĐỊNH KỲ ĐÊM ĐƯỜNG DÂY'
            : 'PHIẾU KIỂM TRA ĐỊNH KỲ NGÀY (HOẶC KIỂM TRA ĐỘT XUẤT, SỰ CỐ, KIỂM TRA KỸ THUẬT) ĐƯỜNG DÂY',
          { bold: true },
        ),
      ],
    }),

    // Meta information lines
    new Paragraph({
      spacing: { before: 40, after: 70, line: 300 },
      children: [
        makeRun(
          `Đoạn đường dây kiểm tra: Từ vị trí ${fromText} đến vị trí ${toText} thuộc xuất tuyến ${feederText}`,
        ),
      ],
    }),
    new Paragraph({
      spacing: { before: 20, after: 70, line: 300 },
      children: [makeRun(`Ngày kiểm tra: ${dateDisplay}`)],
    }),
    new Paragraph({
      spacing: { before: 20, after: 70, line: 300 },
      children: [makeRun(`Yêu cầu định kỳ kiểm tra: ${periodicText}`)],
    }),
    new Paragraph({
      spacing: { before: 20, after: 80, line: 300 },
      children: [makeRun('Danh sách nhóm kiểm tra:')],
    }),

    // 5-column Inspection Team Table
    buildTeamTable(report.teamMembers),
  ];

  // Slight spacer after table
  children.push(
    new Paragraph({
      spacing: { before: 90, after: 20 },
      children: [],
    }),
  );

  if (!isNight) {
    // MẪU KIỂM TRA NGÀY (pages 1–2)
    children.push(
      new Paragraph({
        indent: { firstLine: INDENT_BODY },
        spacing: { before: 40, after: 70, line: 300 },
        alignment: AlignmentType.JUSTIFIED,
        children: [
          makeRun('1. Nội dung kiểm tra '),
          makeRun('(kiểm tra bằng mắt, đảm bảo khoảng cách an toàn hoặc có dụng cụ an toàn)', {
            italics: true,
          }),
        ],
      }),
    );

    children.push(
      ...makeLabeledField(
        'a) Cây trong HLBV, các thay đổi xung quanh đường dây',
        '(ghi các tồn tại trong ngoài hành lang có khả năng gây sự cố..., các nội dung cần xử lý)',
        report.dayItems.corridorTrees,
      ),
      ...makeLabeledField(
        'b) Trụ',
        '(ghi vị trí cần xử lý như nghiêng, biến dạng, nứt hoặc mất thanh, các biển báo..., các nội dung cần xử lý)',
        report.dayItems.tower,
      ),
      ...makeLabeledField(
        'c) Kết cấu xà và giá đỡ',
        '(ghi các vị trí cần xử lý, nội dung cần xử lý)',
        report.dayItems.crossArm,
      ),
      ...makeLabeledField(
        'd) Móng trụ',
        '(ghi các vị trí cần xử lý như lún, nứt, sói, lở, tình trạng bất thường, đất khu vực xung quanh, nội dung cần xử lý)',
        report.dayItems.foundation,
      ),
      ...makeLabeledField(
        'e) Dây dẫn',
        '(ghi các vị trí cần xử lý như đứt sợi, tua, tổn thương, mối nối, diều hoặc vật lạ bám vào dây dẫn, phóng điện, dao động và âm thanh, vặn xoắn, độ võng)',
        report.dayItems.conductor,
      ),
      ...makeLabeledField(
        'f) Cách điện',
        '(ghi các vị trí cần xử lý như vỡ, nứt, phóng điện, bụi bẩn, các hiện tượng bất thường khác, phụ kiện..., nội dung cần xử lý)',
        report.dayItems.insulator,
      ),
      ...makeLabeledField(
        'g) Dây chống sét, mỏ phóng chống sét, chống sét van',
        '(ghi các vị trí cần xử lý, nội dung cần xử lý)',
        report.dayItems.groundWire,
      ),
      ...makeLabeledField(
        'h) Các kết cấu tiếp đất',
        '(ghi các vị trí cần xử lý, nội dung cần xử lý)',
        report.dayItems.grounding,
      ),
      ...makeLabeledField(
        'j) Các dao cách ly',
        '(ghi các vị trí cần xử lý, nội dung cần xử lý)',
        report.dayItems.disconnector,
      ),
      ...makeLabeledField(
        'k) Dây néo, móng néo',
        '(ghi các vị trí cần xử lý, nội dung cần xử lý)',
        report.dayItems.guyWire,
      ),
      ...makeLabeledField(
        '2. Các hiện tượng bất thường khác:',
        null,
        report.otherAbnormalities,
        { spacingAfter: 80 },
      ),
      ...makeLabeledField(
        '3. Các xử lý ngay trong quá trình kiểm tra:',
        null,
        report.immediateActions,
        { spacingAfter: 80 },
      ),
      new Paragraph({
        indent: { firstLine: INDENT_BODY },
        spacing: { before: 40, after: 60, line: 300 },
        children: [makeRun('4. Các đề nghị')],
      }),
      ...makeLabeledField(
        'a) Các vấn đề cần giải quyết:',
        null,
        report.issuesToResolve,
        {
          blankExtraLines: 4,
          fillDotsWhenBlank: false,
          spacingAfter: 80,
        },
      ),
      ...makeLabeledField(
        'b) Yêu cầu về thời gian giải quyết:',
        null,
        report.deadlineRequirement,
        { spacingAfter: 70 },
      ),
      ...makeLabeledField(
        'c) Ngày cập nhật thông tin vào hồ sơ quản lý đường dây:',
        null,
        formatVnDate(report.recordUpdateDate),
        { spacingAfter: 70 },
      ),
      ...makeLabeledField(
        'd) Ý kiến của Trưởng/Phó đơn vị quản lý đường dây:',
        null,
        report.managerOpinion,
        { spacingAfter: 160 },
      ),
    );
  } else {
    // MẪU KIỂM TRA ĐÊM (pages 3–4)
    children.push(
      new Paragraph({
        indent: { firstLine: INDENT_BODY },
        spacing: { before: 40, after: 70, line: 300 },
        children: [makeRun('1. Nội dung kiểm tra')],
      }),
      ...makeLabeledField(
        'a) Phát nhiệt mối nối:',
        null,
        report.nightItems.jointOverheating,
        { spacingAfter: 80 },
      ),
      ...makeLabeledField(
        'b) Phóng điện: (âm thanh, phát sáng...) ở đường dây, chuỗi cách điện.',
        null,
        report.nightItems.discharge,
        {
          blankExtraLines: 4,
          fillDotsWhenBlank: false,
          spacingAfter: 90,
        },
      ),
      ...makeLabeledField(
        'c) Các khả năng gây sự cố đường dây:',
        null,
        report.nightItems.incidentRisk,
        {
          blankExtraLines: 4,
          fillDotsWhenBlank: false,
          spacingAfter: 100,
        },
      ),
      ...makeLabeledField(
        '2. Các hiện tượng bất thường khác:',
        null,
        report.otherAbnormalities,
        {
          blankExtraLines: 4,
          fillDotsWhenBlank: false,
          spacingAfter: 100,
        },
      ),
      ...makeLabeledField(
        '3. Các xử lý ngay trong quá trình kiểm tra:',
        null,
        report.immediateActions,
        {
          blankExtraLines: 4,
          fillDotsWhenBlank: false,
          spacingAfter: 100,
        },
      ),
      new Paragraph({
        indent: { firstLine: INDENT_BODY },
        spacing: { before: 40, after: 60, line: 300 },
        children: [makeRun('4. Các đề nghị')],
      }),
      ...makeLabeledField(
        'a) Các vấn đề cần giải quyết:',
        null,
        report.issuesToResolve,
        {
          blankExtraLines: 3,
          fillDotsWhenBlank: false,
          spacingAfter: 90,
        },
      ),
      ...makeLabeledField(
        'b) Yêu cầu về thời gian giải quyết:',
        null,
        report.deadlineRequirement,
        {
          blankExtraLines: 3,
          fillDotsWhenBlank: false,
          spacingAfter: 90,
        },
      ),
      ...makeLabeledField(
        'c) Ngày cập nhật thông tin vào hồ sơ quản lý đường dây:',
        null,
        formatVnDate(report.recordUpdateDate),
        { spacingAfter: 70 },
      ),
      ...makeLabeledField(
        'd) Ý kiến của Trưởng/Phó đơn vị quản lý đường dây:',
        null,
        report.managerOpinion,
        { spacingAfter: 160 },
      ),
    );
  }

  // Signature block (2 columns, borderless, bold centered)
  children.push(buildSignatureTable());

  // Append attached inspection images on a new page when present
  const imageAppendix = await buildImagesAppendix(record, dateDisplay);
  if (imageAppendix.length > 0) {
    children.push(...imageAppendix);
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: FONT_SPEC,
            size: FONT_SIZE,
          },
          paragraph: {
            spacing: { line: 300 },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: A4_WIDTH,
              height: A4_HEIGHT,
            },
            margin: {
              top: MARGIN_TOP,
              right: MARGIN_RIGHT,
              bottom: MARGIN_BOTTOM,
              left: MARGIN_LEFT,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const shiftTag = isNight ? 'kiem-tra-dem' : 'kiem-tra-ngay';
  const cleanPrefix = (options.filePrefix || report.feederLine || 'duong-day')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
  const dateTag = report.inspectionDate || new Date().toISOString().slice(0, 10);
  const filename = `phieu-${shiftTag}-${cleanPrefix || '500kv'}-${dateTag}.docx`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
