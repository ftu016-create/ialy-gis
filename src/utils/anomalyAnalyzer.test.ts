import assert from 'node:assert/strict';
import { createDefaultAlertRuleConfig } from '../data/defaultAlertRules';
import { InspectionRecord } from '../types/gis';
import {
  analyzeInspectionRecord,
  analyzeTextContextually,
} from './anomalyAnalyzer';

const config = createDefaultAlertRuleConfig();

interface TextTestCase {
  id: number;
  name: string;
  input: string;
  expectCount: number;
  verify?: (items: ReturnType<typeof analyzeTextContextually>) => void;
}

const TEST_CASES: TextTestCase[] = [
  // ---- Group B: Negated / Normal / Prevention (MUST emit 0 alerts) ----
  {
    id: 1,
    name: 'Phủ định trực tiếp một hiện tượng',
    input: 'Móng trụ không bị nứt.',
    expectCount: 0,
  },
  {
    id: 2,
    name: 'Phủ định nhiều hiện tượng liệt kê sau dấu phẩy',
    input: 'Không phát hiện nứt móng, sạt lở hay xói mòn.',
    expectCount: 0,
  },
  {
    id: 3,
    name: 'Chưa ghi nhận bất thường trên kết cấu trụ',
    input: 'Chưa ghi nhận tình trạng han rỉ, cong vênh hay gãy thanh giằng.',
    expectCount: 0,
  },
  {
    id: 4,
    name: 'Kiểm tra toàn tuyến bình thường, không vi phạm hành lang',
    input:
      'Kiểm tra toàn tuyến bình thường, không có vi phạm hành lang, không có cây đổ vào đường dây.',
    expectCount: 0,
  },
  {
    id: 5,
    name: 'Đánh giá đạt yêu cầu sau danh từ từ khóa (võng)',
    input: 'Độ võng dây dẫn đạt yêu cầu, không bị đứt sợi, không phóng điện.',
    expectCount: 0,
  },
  {
    id: 6,
    name: 'Ranh giới từ & phân biệt thanh điệu: Mặt bằng vs Mất',
    input: 'Mặt bằng khu vực móng trụ khô ráo, sạch sẽ, mặt sứ không bám bụi.',
    expectCount: 0,
  },
  {
    id: 7,
    name: 'Ranh giới từ: từ chứa âm gần giống (gây ảnh hưởng vs gãy)',
    input: 'Không có yếu tố gây mất an toàn? Không, thời tiết nắng ráo không gây hư hỏng.',
    expectCount: 0,
  },
  {
    id: 8,
    name: 'Đề phòng / phòng ngừa thuần túy (Gia cố để đề phòng sạt lở)',
    input: 'Đã gia cố taluy để đề phòng sạt lở.',
    expectCount: 0,
  },
  {
    id: 9,
    name: 'Phòng ngừa thuần túy (Phát quang cây cối phòng ngừa cây đổ)',
    input: 'Phát quang cây cối để phòng ngừa cây đổ vào đường dây.',
    expectCount: 0,
  },
  {
    id: 10,
    name: 'Biện pháp bảo vệ chống ăn mòn phòng ngừa han rỉ',
    input: 'Sơn phủ bảo vệ thanh thép nhằm phòng tránh han rỉ và ăn mòn.',
    expectCount: 0,
  },

  // ---- Contrastive / Scope Switching ----
  {
    id: 11,
    name: 'Phủ định đối lập: Không phải A mà là B',
    input: 'Không phải móng bị nứt mà là thanh giằng bị gãy.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Gãy');
      assert.equal(items[0].category, 'actual_defect');
      assert.equal(items[0].severity, 'serious');
      assert.ok(items[0].objectName.toLowerCase().includes('thanh giằng'));
    },
  },
  {
    id: 12,
    name: 'Đối lập với nhưng: Móng không lún nhưng dây dẫn bị tưa',
    input: 'Móng trụ không lún nhưng dây dẫn bị tưa tại khoảng néo.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Tưa dây');
      assert.equal(items[0].category, 'actual_defect');
      assert.equal(items[0].severity, 'serious');
    },
  },
  {
    id: 13,
    name: 'Đối lập với tuy nhiên: không phóng điện, tuy nhiên phát nhiệt mối nối',
    input: 'Chuỗi sứ không phóng điện, tuy nhiên mối nối pha A bị phát nhiệt cao.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Phát nhiệt');
      assert.equal(items[0].category, 'actual_defect');
    },
  },
  {
    id: 14,
    name: 'Dấu phẩy tách mệnh đề khẳng định sau mệnh đề phủ định',
    input: 'Trụ không bị nghiêng, dây tiếp địa bị đứt tại chân móng.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Đứt dây tiếp địa');
      assert.equal(items[0].category, 'actual_defect');
      assert.equal(items[0].severity, 'serious');
    },
  },

  // ---- Group A: Actual Defects ----
  {
    id: 15,
    name: 'Bất thường thực tế địa chất (Sạt lở gần móng trụ)',
    input: 'Phát hiện sạt lở đất gần móng trụ 12.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Sạt lở');
      assert.equal(items[0].category, 'actual_defect');
      assert.equal(items[0].severity, 'serious');
      assert.ok(items[0].objectName.toLowerCase().includes('móng trụ'));
    },
  },
  {
    id: 16,
    name: 'Nhiều bất thường trong cùng 1 câu (Cong vênh và thiếu bu lông)',
    input: 'Thanh giằng bị cong vênh và thiếu bu lông liên kết.',
    expectCount: 2,
    verify: (items) => {
      const kws = items.map((i) => i.keyword).sort();
      assert.deepEqual(kws, ['Cong vênh', 'Thiếu bu lông']);
      assert.ok(items.every((i) => i.category === 'actual_defect'));
    },
  },
  {
    id: 17,
    name: 'Nhiều bất thường cách điện & phóng điện bề mặt ban đêm',
    input: 'Sứ cách điện bị vỡ, có hiện tượng phóng điện bề mặt ban đêm.',
    expectCount: 2,
    verify: (items) => {
      const kws = items.map((i) => i.keyword).sort();
      assert.deepEqual(kws, ['Phóng điện bề mặt', 'Sứ vỡ']);
      assert.ok(items.every((i) => i.category === 'actual_defect'));
    },
  },
  {
    id: 18,
    name: 'Cần xử lý khẩn cấp KHÔNG phải đã xử lý (Quá nhiệt)',
    input: 'Hiện tại mối nối bị quá nhiệt 85 độ C, cần xử lý khẩn cấp.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Quá nhiệt');
      assert.equal(items[0].category, 'actual_defect');
      assert.equal(items[0].isActiveAlert, true);
      assert.ok(items[0].temporalCue.length > 0);
    },
  },
  {
    id: 19,
    name: 'Qua kiểm tra phát hiện thấy khuyết tật thực tế (không bị hạ xuống xác minh)',
    input: 'Qua kiểm tra phát hiện lộ móng trụ và nước chảy xói chân móng.',
    expectCount: 2,
    verify: (items) => {
      assert.ok(items.every((i) => i.category === 'actual_defect'));
      assert.ok(items.some((i) => i.keyword === 'Lộ móng'));
      assert.ok(items.some((i) => i.keyword === 'Nước chảy xói chân móng'));
    },
  },
  {
    id: 20,
    name: 'Tiếng Việt không dấu (khong dau)',
    input: 'Mong tru bi nut va thanh giang bi han ri.',
    expectCount: 2,
    verify: (items) => {
      const kws = items.map((i) => i.keyword).sort();
      assert.deepEqual(kws, ['Han rỉ', 'Nứt']);
      assert.ok(items.every((i) => i.category === 'actual_defect'));
    },
  },
  {
    id: 21,
    name: 'Tiếng Việt không dấu phủ định (khong bi nut)',
    input: 'Kiem tra thay mong tru khong bi nut, khong sat lo.',
    expectCount: 0,
  },
  {
    id: 22,
    name: 'Vật lạ mắc vào dây dẫn và vi phạm hành lang',
    input: 'Có vật lạ mắc vào dây dẫn ở khoảng cột 04-05 và hộ dân vi phạm hành lang.',
    expectCount: 2,
    verify: (items) => {
      assert.ok(items.some((i) => i.keyword === 'Vật lạ mắc vào dây dẫn'));
      assert.ok(items.some((i) => i.keyword === 'Vi phạm hành lang'));
    },
  },

  // ---- Group C: Risk / Watch ----
  {
    id: 23,
    name: 'Nguy cơ tiềm ẩn (Có nguy cơ sạt lở khi mưa lớn)',
    input: 'Khu vực chân trụ có nguy cơ sạt lở khi mưa lớn.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Sạt lở');
      assert.equal(items[0].category, 'risk_watch');
      assert.equal(items[0].isActiveAlert, true);
    },
  },
  {
    id: 24,
    name: 'Nguy cơ cây đổ khi giông lốc',
    input: 'Cây cao ngoài hành lang có khả năng gây cây đổ vào đường dây khi gió bão.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].category, 'risk_watch');
      assert.equal(items[0].isActiveAlert, true);
    },
  },

  // ---- Group D: Already Resolved (MUST NOT count as unresolved alert) ----
  {
    id: 25,
    name: 'Đã khắc phục trong 1 mệnh đề',
    input: 'Đã khắc phục tình trạng han rỉ thanh giằng.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Han rỉ');
      assert.equal(items[0].category, 'resolved');
      assert.equal(items[0].isActiveAlert, false);
    },
  },
  {
    id: 26,
    name: 'Hiện tượng + đã thay thế sau dấu phẩy',
    input: 'Sứ cách điện bị vỡ, đã thay thế hoàn tất.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Sứ vỡ');
      assert.equal(items[0].category, 'resolved');
      assert.equal(items[0].isActiveAlert, false);
    },
  },
  {
    id: 27,
    name: 'Lỏng bu lông đã siết chặt trong ca kiểm tra',
    input: 'Lỏng bu lông xà đỡ, đã siết chặt lại trong ca kiểm tra.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Lỏng bu lông');
      assert.equal(items[0].category, 'resolved');
      assert.equal(items[0].isActiveAlert, false);
    },
  },
  {
    id: 28,
    name: 'Ghi nhận lịch sử trước đây, nay đã gia cố ổn định',
    input: 'Trước đây từng bị xói mòn chân móng, nay đã gia cố kè đá ổn định.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Xói mòn');
      assert.equal(items[0].category, 'resolved');
      assert.equal(items[0].isActiveAlert, false);
    },
  },

  // ---- Group E: Needs Verification ----
  {
    id: 29,
    name: 'Kiểm tra vị trí sứ vỡ (không tự kết luận sự cố)',
    input: 'Kiểm tra vị trí sứ vỡ theo phản ánh.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Sứ vỡ');
      assert.equal(items[0].category, 'needs_verification');
      assert.equal(items[0].isActiveAlert, true);
    },
  },
  {
    id: 30,
    name: 'Theo dõi móng nứt',
    input: 'Theo dõi móng nứt tại trụ T15.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].category, 'needs_verification');
      assert.equal(items[0].isActiveAlert, true);
    },
  },
  {
    id: 31,
    name: 'Có dấu hiệu biến dạng, cần kiểm tra thêm',
    input: 'Thanh giằng có dấu hiệu biến dạng, cần kiểm tra thêm.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].keyword, 'Biến dạng');
      assert.equal(items[0].category, 'needs_verification');
      assert.equal(items[0].isActiveAlert, true);
    },
  },
  {
    id: 32,
    name: 'Xử lý tạm thời chưa dứt điểm -> Cần xác minh',
    input: 'Sứ cách điện bị nứt, đã xử lý tạm thời cần kiểm tra lại.',
    expectCount: 1,
    verify: (items) => {
      assert.equal(items[0].category, 'needs_verification');
      assert.equal(items[0].isActiveAlert, true);
    },
  },
  {
    id: 33,
    name: 'Nghi ngờ lỏng tiếp xúc ban đêm',
    input: 'Nghi ngờ lỏng tiếp xúc tại mối nối pha B, đề nghị soi phát nhiệt lại.',
    expectCount: 2,
    verify: (items) => {
      assert.ok(items.every((i) => i.category === 'needs_verification'));
    },
  },
  {
    id: 34,
    name: 'Hai mệnh đề phức tạp: 1 cái đã xử lý, 1 cái cần theo dõi',
    input:
      'Han rỉ bu lông đã xử lý sơn chống rỉ. Móng trụ có dấu hiệu sụt lún cần tiếp tục theo dõi.',
    expectCount: 2,
    verify: (items) => {
      const hanRi = items.find((i) => i.keyword === 'Han rỉ');
      const sutLun = items.find((i) => i.keyword === 'Sụt lún');
      assert.ok(hanRi && hanRi.category === 'resolved' && !hanRi.isActiveAlert);
      assert.ok(sutLun && sutLun.category === 'needs_verification' && sutLun.isActiveAlert);
    },
  },
  {
    id: 35,
    name: 'Tồn tại nghiêm trọng đứt sợi dây chống sét & oxi hóa phụ kiện',
    input: 'Đứt sợi dây chống sét khoảng 1L-02 và phụ kiện bị oxi hóa nhẹ.',
    expectCount: 2,
    verify: (items) => {
      assert.ok(items.some((i) => i.keyword === 'Đứt sợi' && i.severity === 'serious'));
      assert.ok(items.some((i) => i.keyword === 'Oxi hóa' && i.severity === 'attention'));
    },
  },
];

let passed = 0;
for (const tc of TEST_CASES) {
  const actual = analyzeTextContextually(tc.input, config);
  try {
    assert.equal(
      actual.length,
      tc.expectCount,
      `Expected ${tc.expectCount} items, got ${actual.length}: ${JSON.stringify(
        actual.map((i) => ({ kw: i.keyword, cat: i.category, obj: i.objectName })),
      )}`,
    );
    tc.verify?.(actual);
    passed++;
    console.log(`PASS [${tc.id}] ${tc.name}`);
  } catch (err) {
    console.error(`FAIL [${tc.id}] ${tc.name}\n  Input: ${tc.input}\n  Error: ${(err as Error).message}`);
    process.exitCode = 1;
  }
}

// ---- Full InspectionRecord Tests: Cross-field Deduplication & Immediate Remediation ----
const sampleRecord: InspectionRecord = {
  id: 'insp-test-01',
  title: 'Kiểm tra định kỳ ngày tháng 12/2026',
  date: '2026-12-20',
  inspector: 'Nguyễn Văn A',
  content: 'Kiểm tra định kỳ ngày - ĐDK 1L 500kV',
  description: 'Mặt bằng khu vực móng trụ khô ráo, đã gia cố taluy để đề phòng sạt lở.',
  findings:
    'b) Thanh giằng bị cong vênh.; d) Móng trụ không bị nứt, không có hiện tượng sụt lún.; f) Sứ cách điện bị vỡ tại trụ 05.; h) Đứt dây tiếp địa tại trụ 07.',
  recommendation: 'Khắc phục ngay thanh giằng bị cong vênh và đấu nối dây tiếp địa.',
  images: [],
  report: {
    shift: 'day',
    managementUnit: 'Công ty Thủy điện Ialy',
    docNumber: '12/PKT-ĐD',
    fromPosition: 'Trụ 01',
    toPosition: 'Trụ 10',
    feederLine: 'ĐDK 1L 500kV',
    inspectionDate: '2026-12-20',
    periodicRequirement: '1 tháng',
    teamMembers: [],
    dayItems: {
      corridorTrees: 'Phát quang cây cối để phòng ngừa cây đổ vào đường dây.',
      tower: 'Thanh giằng bị cong vênh.',
      crossArm: 'Bình thường.',
      foundation: 'Móng trụ không bị nứt, không có hiện tượng sụt lún.',
      conductor: 'Độ võng dây dẫn đạt yêu cầu.',
      insulator: 'Sứ cách điện bị vỡ tại trụ 05.',
      groundWire: 'Bình thường.',
      grounding: 'Đứt dây tiếp địa tại trụ 07.',
      disconnector: 'Bình thường.',
      guyWire: 'Bình thường.',
    },
    nightItems: {
      jointOverheating: '',
      discharge: '',
      incidentRisk: '',
    },
    otherAbnormalities: '',
    immediateActions: 'Đã thay thế sứ cách điện bị vỡ tại trụ 05.',
    issuesToResolve: 'Khắc phục ngay thanh giằng bị cong vênh và đấu nối dây tiếp địa.',
    deadlineRequirement: 'Trước 25/12/2026',
    recordUpdateDate: '2026-12-20',
    managerOpinion: '',
  },
};

const recSummary = analyzeInspectionRecord(sampleRecord, config);
try {
  // Active unresolved defects: Cong vênh (tower) + Đứt dây tiếp địa (grounding), while Sứ vỡ was resolved in immediateActions!
  // And "findings"/"recommendation" duplicates MUST be deduplicated cleanly!
  assert.equal(recSummary.seriousCount, 2, `Expected 2 serious unresolved alerts, got ${JSON.stringify(recSummary)}`);
  assert.equal(recSummary.resolvedCount, 1, 'Expected 1 resolved item (Sứ vỡ replaced in immediateActions)');
  assert.equal(recSummary.badgeTone, 'red');
  assert.equal(recSummary.badgeText, '🔴 02 cảnh báo nghiêm trọng');
  passed++;
  console.log('PASS [36] InspectionRecord deduplication + immediateActions cross-field resolution');
} catch (err) {
  console.error(`FAIL [36] InspectionRecord test: ${(err as Error).message}`);
  process.exitCode = 1;
}

const cleanRecord: InspectionRecord = {
  ...sampleRecord,
  id: 'insp-test-02',
  findings: 'Bình thường',
  recommendation: '',
  description: 'Toàn tuyến ổn định, đã phát quang phòng ngừa cây đổ.',
  report: {
    ...sampleRecord.report!,
    dayItems: {
      corridorTrees: 'Không vi phạm hành lang.',
      tower: 'Không phát hiện nứt, gãy hay han rỉ.',
      crossArm: 'Bình thường.',
      foundation: 'Mặt bằng sạch sẽ, không sạt lở.',
      conductor: 'Độ võng đạt yêu cầu.',
      insulator: 'Không phóng điện.',
      groundWire: 'Bình thường.',
      grounding: 'Đạt yêu cầu.',
      disconnector: 'Bình thường.',
      guyWire: 'Bình thường.',
    },
    immediateActions: '',
    issuesToResolve: '',
  },
};

const cleanSummary = analyzeInspectionRecord(cleanRecord, config);
try {
  assert.equal(cleanSummary.unresolvedActiveCount, 0);
  assert.equal(cleanSummary.badgeTone, 'green');
  assert.equal(cleanSummary.badgeText, '🟢 Không phát hiện bất thường');
  passed++;
  console.log('PASS [37] Clean InspectionRecord emits green status with 0 false positives');
} catch (err) {
  console.error(`FAIL [37] Clean InspectionRecord test: ${(err as Error).message}`);
  process.exitCode = 1;
}

console.log(`\nTotal passed: ${passed}/${TEST_CASES.length + 2}`);
