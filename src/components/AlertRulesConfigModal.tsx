import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALERT_CATEGORY_LABELS,
  ALERT_GROUP_LABELS,
  ALERT_SEVERITY_LABELS,
  createDefaultAlertRuleConfig,
} from '../data/defaultAlertRules';
import {
  AlertKeywordGroup,
  AlertKeywordRule,
  AlertRuleConfig,
  AlertSeverity,
} from '../types/gis';
import { analyzeTextContextually } from '../utils/anomalyAnalyzer';

interface AlertRulesConfigModalProps {
  config: AlertRuleConfig;
  isAdmin: boolean;
  onSaveConfig: (nextConfig: AlertRuleConfig) => void;
  onClose: () => void;
}

type PhraseTabKey =
  | 'negationPhrases'
  | 'riskPhrases'
  | 'preventionPhrases'
  | 'remediationPhrases'
  | 'verificationPhrases'
  | 'objectPatterns';

const PHRASE_TABS: Array<{ key: PhraseTabKey; label: string; hint: string }> = [
  {
    key: 'negationPhrases',
    label: 'Phủ định / Bình thường',
    hint: 'Các cụm từ giúp bỏ qua cảnh báo sai khi câu mang nghĩa không có sự cố (VD: không, chưa, không bị, bình thường, đạt yêu cầu).',
  },
  {
    key: 'riskPhrases',
    label: 'Nguy cơ tiềm ẩn',
    hint: 'Cụm từ nhận diện cảnh báo nguy cơ sớm (VD: có nguy cơ, tiềm ẩn nguy cơ, dễ gây).',
  },
  {
    key: 'preventionPhrases',
    label: 'Đề phòng / Phòng ngừa',
    hint: 'Hành động bảo dưỡng phòng ngừa định kỳ không phải sự cố (VD: để đề phòng, nhằm phòng ngừa).',
  },
  {
    key: 'remediationPhrases',
    label: 'Đã khắc phục',
    hint: 'Cụm từ xác nhận sự cố đã được xử lý xong (VD: đã khắc phục, đã thay thế, đã siết chặt).',
  },
  {
    key: 'verificationPhrases',
    label: 'Cần xác minh / Theo dõi',
    hint: 'Cụm từ chỉ dấu hiệu chưa chắc chắn hoặc cần kiểm tra thêm (VD: có dấu hiệu, nghi ngờ, theo dõi, kiểm tra lại).',
  },
  {
    key: 'objectPatterns',
    label: 'Đối tượng thiết bị',
    hint: 'Tên đối tượng kỹ thuật trên đường dây 500kV để gắn ngữ cảnh chính xác (VD: móng trụ, thanh giằng, bu lông, sứ cách điện).',
  },
];

export const AlertRulesConfigModal: React.FC<AlertRulesConfigModalProps> = ({
  config,
  isAdmin,
  onSaveConfig,
  onClose,
}) => {
  const [draft, setDraft] = useState<AlertRuleConfig>(() => structuredClone(config));
  const [activeTab, setActiveTab] = useState<'keywords' | 'phrases' | 'tester'>('keywords');
  const [groupFilter, setGroupFilter] = useState<'all' | AlertKeywordGroup>('all');

  // New keyword inputs
  const [newKeyword, setNewKeyword] = useState('');
  const [newGroup, setNewGroup] = useState<AlertKeywordGroup>('tower_structure');
  const [newSeverity, setNewSeverity] = useState<AlertSeverity>('attention');
  const [newAliases, setNewAliases] = useState('');

  // Phrase dictionary editor
  const [phraseTab, setPhraseTab] = useState<PhraseTabKey>('negationPhrases');
  const [newPhraseInput, setNewPhraseInput] = useState('');

  // Live sentence tester
  const [testInput, setTestInput] = useState(
    'Không phải móng bị nứt mà là thanh giằng bị gãy. Đã gia cố taluy để đề phòng sạt lở.',
  );

  const [savedNotice, setSavedNotice] = useState(false);

  const filteredKeywords = useMemo(
    () =>
      groupFilter === 'all'
        ? draft.keywords
        : draft.keywords.filter((k) => k.group === groupFilter),
    [draft.keywords, groupFilter],
  );

  const testResults = useMemo(
    () => analyzeTextContextually(testInput, draft),
    [testInput, draft],
  );

  const handleAddKeyword = () => {
    if (!isAdmin) return;
    const kw = newKeyword.trim();
    if (!kw) return;
    const aliases = newAliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const nextRule: AlertKeywordRule = {
      id: `kw-custom-${Date.now()}`,
      keyword: kw,
      group: newGroup,
      severity: newSeverity,
      enabled: true,
      ...(aliases.length > 0 ? { aliases } : {}),
    };
    setDraft((prev) => ({
      ...prev,
      keywords: [nextRule, ...prev.keywords],
    }));
    setNewKeyword('');
    setNewAliases('');
  };

  const handleAddPhrase = () => {
    if (!isAdmin) return;
    const phrase = newPhraseInput.trim();
    if (!phrase) return;
    setDraft((prev) => {
      const existing = prev[phraseTab];
      if (existing.some((p) => p.toLowerCase() === phrase.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
        [phraseTab]: [...existing, phrase],
      };
    });
    setNewPhraseInput('');
  };

  const handleSave = () => {
    if (!isAdmin) return;
    onSaveConfig({
      ...draft,
      updatedAt: new Date().toISOString(),
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2400);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 lg:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[86vh] bg-[#0A1322] border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 bg-[#080F1B] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-sky-600/20 border border-sky-500/40 flex items-center justify-center shrink-0">
              <Settings2 className="w-4.5 h-4.5 text-sky-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm lg:text-base font-semibold text-white truncate">
                Cấu hình từ khóa &amp; quy tắc phân tích ngữ cảnh cảnh báo
              </h3>
              <div className="text-[11px] text-slate-400">
                {isAdmin
                  ? 'Quản trị viên có thể thêm/sửa/xóa từ khóa, mức độ cảnh báo và cụm từ ngữ cảnh không cần sửa mã nguồn'
                  : 'Chế độ xem bộ quy tắc cảnh báo (chỉ Quản trị viên được chỉnh sửa)'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Đóng cấu hình cảnh báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-2.5 border-b border-slate-800 bg-[#0C1729] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('keywords')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                activeTab === 'keywords'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#0F1B2E] text-slate-300 hover:bg-slate-800'
              }`}
            >
              Từ khóa theo nhóm ({draft.keywords.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('phrases')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                activeTab === 'phrases'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#0F1B2E] text-slate-300 hover:bg-slate-800'
              }`}
            >
              Quy tắc ngữ cảnh &amp; Phủ định
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tester')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                activeTab === 'tester'
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#0F1B2E] text-slate-300 hover:bg-slate-800'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              Kiểm thử câu thực tế
            </button>
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDraft(createDefaultAlertRuleConfig())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Khôi phục mặc định
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Lưu cấu hình
              </button>
            </div>
          )}
        </div>

        {savedNotice && (
          <div className="mx-5 mt-3 px-3.5 py-2 rounded-lg bg-emerald-950/70 border border-emerald-600/60 text-emerald-200 text-xs flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Đã lưu và đồng bộ bộ từ khóa &amp; quy tắc cảnh báo mới.
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {/* TAB 1: KEYWORDS */}
          {activeTab === 'keywords' && (
            <div className="space-y-4">
              {isAdmin && (
                <div className="p-3.5 rounded-xl bg-[#0F1B2E] border border-sky-500/40 space-y-2.5 text-xs">
                  <div className="font-semibold text-sky-300">Thêm từ khóa mới</div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      value={newKeyword}
                      onChange={(e) => setNewKeyword(e.target.value)}
                      placeholder="Từ khóa chính (VD: Mất biển báo)"
                      className="px-2.5 py-2 rounded-lg bg-[#080F1B] border border-slate-700 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                    />
                    <select
                      value={newGroup}
                      onChange={(e) => setNewGroup(e.target.value as AlertKeywordGroup)}
                      className="px-2.5 py-2 rounded-lg bg-[#080F1B] border border-slate-700 text-slate-100 focus:outline-none focus:border-sky-500"
                    >
                      {(Object.keys(ALERT_GROUP_LABELS) as AlertKeywordGroup[]).map((g) => (
                        <option key={g} value={g}>
                          {ALERT_GROUP_LABELS[g]}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newSeverity}
                      onChange={(e) => setNewSeverity(e.target.value as AlertSeverity)}
                      className="px-2.5 py-2 rounded-lg bg-[#080F1B] border border-slate-700 text-slate-100 focus:outline-none focus:border-sky-500"
                    >
                      <option value="serious">Nghiêm trọng</option>
                      <option value="attention">Cần chú ý</option>
                      <option value="watch">Theo dõi / Xác minh</option>
                    </select>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newAliases}
                        onChange={(e) => setNewAliases(e.target.value)}
                        placeholder="Từ đồng nghĩa (cách dấu ,)"
                        className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#080F1B] border border-slate-700 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddKeyword}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Thêm
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Group filter */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setGroupFilter('all')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    groupFilter === 'all'
                      ? 'bg-sky-600 text-white'
                      : 'bg-[#0F1B2E] text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  Tất cả ({draft.keywords.length})
                </button>
                {(Object.keys(ALERT_GROUP_LABELS) as AlertKeywordGroup[]).map((g) => {
                  const count = draft.keywords.filter((k) => k.group === g).length;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGroupFilter(g)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${
                        groupFilter === g
                          ? 'bg-sky-600 text-white'
                          : 'bg-[#0F1B2E] text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {ALERT_GROUP_LABELS[g]} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Keywords list */}
              <div className="space-y-1.5">
                {filteredKeywords.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-2.5 rounded-lg bg-[#0F1B2E] border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        disabled={!isAdmin}
                        checked={rule.enabled}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            keywords: prev.keywords.map((k) =>
                              k.id === rule.id ? { ...k, enabled: e.target.checked } : k,
                            ),
                          }))
                        }
                        className="rounded border-slate-600 bg-[#080F1B]"
                      />
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={rule.keyword}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            keywords: prev.keywords.map((k) =>
                              k.id === rule.id ? { ...k, keyword: e.target.value } : k,
                            ),
                          }))
                        }
                        className="w-44 px-2 py-1 rounded bg-[#080F1B] border border-slate-700 text-white font-medium disabled:opacity-75"
                      />
                      <select
                        disabled={!isAdmin}
                        value={rule.group}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            keywords: prev.keywords.map((k) =>
                              k.id === rule.id
                                ? { ...k, group: e.target.value as AlertKeywordGroup }
                                : k,
                            ),
                          }))
                        }
                        className="px-2 py-1 rounded bg-[#080F1B] border border-slate-700 text-slate-200 disabled:opacity-75"
                      >
                        {(Object.keys(ALERT_GROUP_LABELS) as AlertKeywordGroup[]).map((g) => (
                          <option key={g} value={g}>
                            {ALERT_GROUP_LABELS[g]}
                          </option>
                        ))}
                      </select>
                      <select
                        disabled={!isAdmin}
                        value={rule.severity}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            keywords: prev.keywords.map((k) =>
                              k.id === rule.id
                                ? { ...k, severity: e.target.value as AlertSeverity }
                                : k,
                            ),
                          }))
                        }
                        className={`px-2 py-1 rounded bg-[#080F1B] border border-slate-700 font-medium disabled:opacity-75 ${
                          rule.severity === 'serious'
                            ? 'text-red-300'
                            : rule.severity === 'attention'
                              ? 'text-amber-300'
                              : 'text-sky-300'
                        }`}
                      >
                        <option value="serious">Nghiêm trọng</option>
                        <option value="attention">Cần chú ý</option>
                        <option value="watch">Theo dõi / Xác minh</option>
                      </select>
                      {rule.aliases && rule.aliases.length > 0 && (
                        <span className="text-[11px] text-slate-400 truncate max-w-xs">
                          Biến thể: {rule.aliases.join(', ')}
                        </span>
                      )}
                    </div>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            keywords: prev.keywords.filter((k) => k.id !== rule.id),
                          }))
                        }
                        title="Xóa từ khóa"
                        className="p-1.5 rounded text-red-400 hover:text-red-300 hover:bg-slate-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: CONTEXTUAL PHRASE LISTS */}
          {activeTab === 'phrases' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {PHRASE_TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setPhraseTab(t.key)}
                    className={`px-2.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                      phraseTab === t.key
                        ? 'bg-sky-600 text-white'
                        : 'bg-[#0F1B2E] text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {t.label} ({draft[t.key].length})
                  </button>
                ))}
              </div>

              <div className="p-3.5 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-3">
                <p className="text-slate-300 leading-relaxed">
                  {PHRASE_TABS.find((t) => t.key === phraseTab)?.hint}
                </p>

                {isAdmin && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newPhraseInput}
                      onChange={(e) => setNewPhraseInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddPhrase();
                        }
                      }}
                      placeholder="Nhập cụm từ mới..."
                      className="flex-1 px-3 py-2 rounded-lg bg-[#080F1B] border border-slate-700 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddPhrase}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm cụm từ
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {draft[phraseTab].map((phrase, idx) => (
                    <span
                      key={`${phrase}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#080F1B] border border-slate-700 text-slate-200"
                    >
                      <span>{phrase}</span>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              [phraseTab]: prev[phraseTab].filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LIVE CONTEXTUAL TESTER */}
          {activeTab === 'tester' && (
            <div className="space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-2.5">
                <label className="block font-semibold text-sky-300">
                  Nhập câu hoặc đoạn biên bản kiểm tra để thử nghiệm bộ quy tắc hiện tại
                </label>
                <textarea
                  rows={4}
                  value={testInput}
                  onChange={(e) => setTestInput(e.target.value)}
                  placeholder="Ví dụ: Không phát hiện nứt móng, nhưng thanh giằng bị cong vênh..."
                  className="w-full px-3 py-2 rounded-lg bg-[#080F1B] border border-slate-700 text-slate-100 leading-relaxed focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-slate-200">
                  Kết quả phân tích ngữ cảnh ({testResults.length} mục phát hiện):
                </div>
                {testResults.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-700/40 text-emerald-300">
                    🟢 Không phát hiện cảnh báo bất thường (câu bình thường, phủ định hoặc phòng ngừa).
                  </div>
                ) : (
                  <div className="space-y-2">
                    {testResults.map((res, idx) => (
                      <div
                        key={`${res.anomalyKey}-${idx}`}
                        className="p-3 rounded-xl bg-[#0F1B2E] border border-slate-800 space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-white">{res.keyword}</span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-sky-300">
                            {ALERT_CATEGORY_LABELS[res.category]}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                            {ALERT_SEVERITY_LABELS[res.severity]}
                          </span>
                          {res.objectName && (
                            <span className="text-slate-400">Đối tượng: {res.objectName}</span>
                          )}
                        </div>
                        <div className="text-slate-300">{res.reason}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
