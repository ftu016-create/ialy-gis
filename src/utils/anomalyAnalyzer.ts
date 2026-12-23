import {
  ALERT_CATEGORY_LABELS,
  createDefaultAlertRuleConfig,
} from '../data/defaultAlertRules';
import {
  AlertCategory,
  AlertHandlingState,
  AlertKeywordRule,
  AlertRuleConfig,
  AlertSeverity,
  AnalyzedAnomalyItem,
  InspectionAlertSummary,
  InspectionRecord,
} from '../types/gis';

const VI_TONE_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export function hasVietnameseTone(str: string): boolean {
  return VI_TONE_REGEX.test(str);
}

export function stripVietnameseDiacritics(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFC');
}

export function normalizeWhitespace(str: string): string {
  return str.replace(/\s+/g, ' ').trim();
}

export interface TokenSpan {
  raw: string;
  lower: string;
  noTone: string;
  hasTone: boolean;
  start: number;
  end: number;
  index: number;
}

export function tokenizeWithSpans(text: string): TokenSpan[] {
  const tokens: TokenSpan[] = [];
  const regex = /[\p{L}\p{N}]+/gu;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const lower = raw.normalize('NFC').toLowerCase();
    tokens.push({
      raw,
      lower,
      noTone: stripVietnameseDiacritics(lower),
      hasTone: hasVietnameseTone(lower),
      start: match.index,
      end: match.index + raw.length,
      index: idx++,
    });
  }
  return tokens;
}

interface PatternToken {
  lower: string;
  noTone: string;
}

function compilePhrase(phrase: string): PatternToken[] {
  return tokenizeWithSpans(phrase).map((t) => ({
    lower: t.lower,
    noTone: t.noTone,
  }));
}

function singleWordMatches(textToken: TokenSpan, patToken: PatternToken): boolean {
  if (textToken.lower === patToken.lower) return true;
  // Diacriticless fallback ONLY if the token in the inspection text has NO tone/diacritic marks.
  // This prevents "mặt" from matching "mất" or "gây" from matching "gãy", while supporting "nut mong".
  if (!textToken.hasTone && textToken.noTone === patToken.noTone) return true;
  return false;
}

export interface PhraseMatch {
  phrase: string;
  matchedText: string;
  startToken: number;
  endToken: number; // exclusive
  startChar: number;
  endChar: number;
}

export function findPhraseMatches(
  tokens: TokenSpan[],
  originalText: string,
  phrase: string,
): PhraseMatch[] {
  const pat = compilePhrase(phrase);
  if (pat.length === 0 || tokens.length < pat.length) return [];

  const matches: PhraseMatch[] = [];
  for (let i = 0; i <= tokens.length - pat.length; i++) {
    let ok = true;
    for (let j = 0; j < pat.length; j++) {
      if (!singleWordMatches(tokens[i + j], pat[j])) {
        ok = false;
        break;
      }
      // Ensure contiguous words (no punctuation break between words inside a multi-word phrase)
      if (j > 0) {
        const between = originalText.slice(tokens[i + j - 1].end, tokens[i + j].start);
        if (/[.,;!?\n()[\]{}]/.test(between)) {
          ok = false;
          break;
        }
      }
    }
    if (ok) {
      const startChar = tokens[i].start;
      const endChar = tokens[i + pat.length - 1].end;
      matches.push({
        phrase,
        matchedText: originalText.slice(startChar, endChar),
        startToken: i,
        endToken: i + pat.length,
        startChar,
        endChar,
      });
    }
  }
  return matches;
}

function findAllAnyPhraseMatches(
  tokens: TokenSpan[],
  text: string,
  phrases: string[],
): PhraseMatch[] {
  const sorted = [...phrases]
    .map((p) => p.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  const out: PhraseMatch[] = [];
  for (const p of sorted) {
    const found = findPhraseMatches(tokens, text, p);
    for (const m of found) {
      // Skip if completely contained inside an already-matched longer phrase
      const shadowed = out.some(
        (prev) => m.startToken >= prev.startToken && m.endToken <= prev.endToken,
      );
      if (!shadowed) {
        out.push(m);
      }
    }
  }
  return out.sort((a, b) => a.startToken - b.startToken);
}

const CONTRASTIVE_CONNECTORS = [
  'nhưng mà',
  'tuy nhiên',
  'ngược lại',
  'trái lại',
  'mà là',
  'nhưng',
  'riêng',
  'còn',
];

const CONFIRMATION_VERBS = [
  'phát hiện',
  'ghi nhận',
  'cho thấy',
  'nhận thấy',
  'quan sát thấy',
  'thấy',
  'xác nhận',
  'đo được',
];

const AFFIRMATIVE_CLAUSE_MARKERS = [
  'bị',
  'đang',
  'có',
  'xuất hiện',
  'phát sinh',
  'xảy ra',
  'tồn tại',
  'cần',
  'đề nghị',
  'phải',
  'đã',
  'nguy cơ',
  'dấu hiệu',
  'nghi ngờ',
  'theo dõi',
  'kiểm tra',
];

const UNCERTAIN_REMEDIATION_MARKERS = [
  'tạm thời',
  'xử lý tạm',
  'khắc phục tạm',
  'chưa hoàn tất',
  'chưa xong',
  'chưa dứt điểm',
  'cần kiểm tra thêm',
  'cần kiểm tra lại',
  'kiểm tra lại',
  'đang khắc phục',
  'theo dõi thêm',
];

const NEGATIVE_NORM_EXCLUSIONS = [
  'không an toàn',
  'chưa an toàn',
  'không ổn định',
  'chưa ổn định',
  'không đạt yêu cầu',
  'chưa đạt yêu cầu',
  'không bình thường',
  'bất thường',
];

interface SentenceClause {
  text: string;
  isContrastivePivot: boolean;
}

function splitTextIntoSentences(text: string): string[] {
  return text
    .split(/[.!?\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function hasAnyPhrase(text: string, phrases: string[]): PhraseMatch[] {
  const tokens = tokenizeWithSpans(text);
  return findAllAnyPhraseMatches(tokens, text, phrases);
}

function splitSentenceIntoClauses(
  sentence: string,
  config: AlertRuleConfig,
): SentenceClause[] {
  // First split by contrastive conjunctions
  const tokens = tokenizeWithSpans(sentence);
  const pivots = findAllAnyPhraseMatches(tokens, sentence, CONTRASTIVE_CONNECTORS);

  // Also check standalone "mà" right after a negative clause like "không phải ... mà ..."
  const maMatches = findPhraseMatches(tokens, sentence, 'mà').filter((m) => {
    const coveredByPivot = pivots.some(
      (p) => m.startToken >= p.startToken && m.endToken <= p.endToken,
    );
    if (coveredByPivot) return false;
    const before = sentence.slice(0, m.startChar);
    return hasAnyPhrase(before, ['không phải', 'chứ không']).length > 0;
  });

  const allPivots = [...pivots, ...maMatches].sort((a, b) => a.startChar - b.startChar);

  const primarySegments: SentenceClause[] = [];
  let cursor = 0;
  for (const p of allPivots) {
    const before = sentence.slice(cursor, p.startChar).replace(/,\s*$/, '').trim();
    if (before) {
      primarySegments.push({
        text: before,
        isContrastivePivot: primarySegments.length > 0,
      });
    }
    cursor = p.endChar;
  }
  const tail = sentence.slice(cursor).trim();
  if (tail) {
    primarySegments.push({
      text: tail,
      isContrastivePivot: primarySegments.length > 0 && allPivots.length > 0,
    });
  }
  if (primarySegments.length === 0 && sentence.trim()) {
    primarySegments.push({ text: sentence.trim(), isContrastivePivot: false });
  }

  // Now smart-split on commas ONLY when the segment after comma introduces its own
  // verb/polarity/remediation/verification/risk cue rather than enumerating nouns under negation.
  const finalClauses: SentenceClause[] = [];
  for (const seg of primarySegments) {
    const commaParts = seg.text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (commaParts.length <= 1) {
      finalClauses.push(seg);
      continue;
    }

    let current = commaParts[0];
    let currentPivot = seg.isContrastivePivot;

    for (let i = 1; i < commaParts.length; i++) {
      const nextPart = commaParts[i];
      const currentHasNeg = hasAnyPhrase(current, config.negationPhrases).length > 0;
      const nextTriggersSplit =
        hasAnyPhrase(nextPart, [
          ...config.negationPhrases,
          ...config.remediationPhrases,
          ...config.verificationPhrases,
          ...config.riskPhrases,
          ...config.preventionPhrases,
          ...AFFIRMATIVE_CLAUSE_MARKERS,
        ]).length > 0;

      // If current starts with negation (e.g. "Không phát hiện nứt móng") and next is plain noun ("sạt lở hay xói mòn") -> keep merged!
      if (currentHasNeg && !nextTriggersSplit) {
        current = `${current}, ${nextPart}`;
      } else {
        finalClauses.push({ text: current, isContrastivePivot: currentPivot });
        current = nextPart;
        currentPivot = false;
      }
    }
    if (current) {
      finalClauses.push({ text: current, isContrastivePivot: currentPivot });
    }
  }

  return finalClauses;
}

function isPureFollowupRemediationClause(
  clauseText: string,
  config: AlertRuleConfig,
): { isRemediation: boolean; isUncertain: boolean; hasNewDefect: boolean } {
  const tokens = tokenizeWithSpans(clauseText);
  const remMatches = findAllAnyPhraseMatches(tokens, clauseText, config.remediationPhrases);
  const negMatches = findAllAnyPhraseMatches(tokens, clauseText, ['chưa', 'không']);
  // Guard against "chưa xử lý", "cần xử lý"
  const activeRem = remMatches.filter((m) => {
    const pre = clauseText.slice(Math.max(0, m.startChar - 16), m.startChar).toLowerCase();
    return !/\b(chưa|cần|chờ|phải|đề nghị)\s*$/i.test(pre);
  });

  const uncertainMatches = findAllAnyPhraseMatches(
    tokens,
    clauseText,
    [...UNCERTAIN_REMEDIATION_MARKERS, ...config.verificationPhrases],
  );
  const negUncertain = negMatches.some((n) =>
    uncertainMatches.some((u) => u.startToken >= n.endToken && u.startToken <= n.endToken + 2),
  );

  // Check if the follow-up clause introduces an UNRELATED defect keyword of its own with affirmative verb
  const enabledRules = config.keywords.filter((k) => k.enabled);
  const hasKeyword = enabledRules.some((r) =>
    [r.keyword, ...(r.aliases ?? [])].some((p) => findPhraseMatches(tokens, clauseText, p).length > 0),
  );

  return {
    isRemediation: activeRem.length > 0,
    isUncertain: uncertainMatches.length > 0 && !negUncertain,
    hasNewDefect: hasKeyword && activeRem.length === 0,
  };
}

function detectTemporalCue(text: string): string {
  const tokens = tokenizeWithSpans(text);
  if (findAllAnyPhraseMatches(tokens, text, ['khẩn cấp', 'ngay lập tức', 'xử lý ngay']).length > 0) {
    return 'Khẩn cấp / Xử lý ngay';
  }
  if (
    findAllAnyPhraseMatches(tokens, text, ['trước đây', 'đã từng', 'trước kia', 'trước đó', 'lúc trước']).length > 0
  ) {
    return 'Ghi nhận trước đây';
  }
  if (
    findAllAnyPhraseMatches(tokens, text, ['hiện tại', 'đang', 'hiện nay', 'mới phát hiện', 'vừa phát hiện']).length > 0
  ) {
    return 'Đang diễn ra / Hiện tại';
  }
  if (
    findAllAnyPhraseMatches(tokens, text, ['tiếp tục theo dõi', 'theo dõi thêm', 'cần theo dõi']).length > 0
  ) {
    return 'Tiếp tục theo dõi';
  }
  return '';
}

function detectObjectName(
  clauseText: string,
  matchStartToken: number,
  matchEndToken: number,
  config: AlertRuleConfig,
  fallbackFieldLabel?: string,
): string {
  const tokens = tokenizeWithSpans(clauseText);
  const matches = findAllAnyPhraseMatches(tokens, clauseText, config.objectPatterns);
  if (matches.length === 0) {
    if (fallbackFieldLabel) {
      return fallbackFieldLabel.replace(/^[a-k]\)\s*/i, '').trim();
    }
    return '';
  }

  // Pick closest object to the keyword match (preferring immediately before or overlapping)
  let best = matches[0];
  let bestDist = Infinity;
  for (const m of matches) {
    let dist = 0;
    if (m.endToken <= matchStartToken) {
      dist = matchStartToken - m.endToken;
    } else if (m.startToken >= matchEndToken) {
      dist = m.startToken - matchEndToken + 0.5;
    } else {
      dist = 0;
    }
    if (dist < bestDist) {
      bestDist = dist;
      best = m;
    }
  }
  return best.matchedText;
}

function findLongestKeywordMatchesInClause(
  clauseText: string,
  rules: AlertKeywordRule[],
): Array<{ rule: AlertKeywordRule; match: PhraseMatch }> {
  const tokens = tokenizeWithSpans(clauseText);
  const candidates: Array<{ rule: AlertKeywordRule; match: PhraseMatch; wordCount: number }> = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    const phrases = [rule.keyword, ...(rule.aliases ?? [])]
      .map((p) => p.trim())
      .filter(Boolean);

    for (const phrase of phrases) {
      const found = findPhraseMatches(tokens, clauseText, phrase);
      for (const m of found) {
        candidates.push({
          rule,
          match: m,
          wordCount: m.endToken - m.startToken,
        });
      }
    }
  }

  // Longest-match-first so "Nứt móng" suppresses generic "Nứt", "Mất thanh giằng" suppresses "Mất",
  // "Đứt dây tiếp địa" suppresses "Đứt dây", "Phóng điện bề mặt" suppresses "Phóng điện".
  candidates.sort((a, b) => {
    if (b.wordCount !== a.wordCount) return b.wordCount - a.wordCount;
    if (b.match.phrase.length !== a.match.phrase.length) {
      return b.match.phrase.length - a.match.phrase.length;
    }
    return a.match.startToken - b.match.startToken;
  });

  const accepted: Array<{ rule: AlertKeywordRule; match: PhraseMatch }> = [];
  for (const cand of candidates) {
    const overlaps = accepted.some(
      (prev) =>
        cand.match.startToken < prev.match.endToken &&
        cand.match.endToken > prev.match.startToken,
    );
    if (!overlaps) {
      accepted.push({ rule: cand.rule, match: cand.match });
    }
  }

  return accepted.sort((a, b) => a.match.startToken - b.match.startToken);
}

const COORD_CONJUNCTIONS = ['và', 'hay', 'hoặc', 'cũng như'];

function getLocalScopeText(
  clauseText: string,
  match: PhraseMatch,
): {
  localBefore: string;
  clauseLeading: string;
  hasLocalPolarityOverride: boolean;
  localSegment: string;
} {
  const tokens = tokenizeWithSpans(clauseText);
  const coords = findAllAnyPhraseMatches(tokens, clauseText, COORD_CONJUNCTIONS);

  // Find the nearest coordinating conjunction before and after match
  const prevCoord = [...coords].reverse().find((c) => c.endToken <= match.startToken);
  const nextCoord = coords.find((c) => c.startToken >= match.endToken);

  const segStartChar = prevCoord ? prevCoord.endChar : 0;
  const segEndChar = nextCoord ? nextCoord.startChar : clauseText.length;

  const localBefore = clauseText.slice(segStartChar, match.startChar).trim();
  const clauseLeading = prevCoord ? clauseText.slice(0, prevCoord.startChar).trim() : '';
  const localSegment = clauseText.slice(segStartChar, segEndChar).trim();

  const localCues = [
    ...AFFIRMATIVE_CLAUSE_MARKERS,
    'không',
    'chưa',
    'bình thường',
    'ổn định',
    'đạt yêu cầu',
    'an toàn',
    'đề phòng',
    'phòng ngừa',
    'nguy cơ',
    'nghi ngờ',
  ];

  const hasLocalPolarityOverride = prevCoord
    ? hasAnyPhrase(localBefore, localCues).length > 0
    : true;

  return {
    localBefore,
    clauseLeading,
    hasLocalPolarityOverride,
    localSegment,
  };
}

function checkNegationInContext(
  clauseText: string,
  match: PhraseMatch,
  config: AlertRuleConfig,
): { isNegated: boolean; reason?: string } {
  const { localBefore, clauseLeading, hasLocalPolarityOverride, localSegment } =
    getLocalScopeText(clauseText, match);

  // Choose text window governing this keyword
  const activeBefore = hasLocalPolarityOverride
    ? localBefore
    : `${clauseLeading} ${localBefore}`.trim();

  // 1. Direct negation phrases before keyword in local scope
  const negMatches = hasAnyPhrase(activeBefore, config.negationPhrases);
  if (negMatches.length > 0) {
    const lastNeg = negMatches[negMatches.length - 1];
    // Make sure the negation isn't "không an toàn" / "không ổn định" (which means defective, not negated!)
    const isNegativeOfPositiveState = NEGATIVE_NORM_EXCLUSIONS.some((ex) =>
      hasAnyPhrase(activeBefore, [ex]).length > 0,
    );

    if (!isNegativeOfPositiveState) {
      // Also verify there isn't a positive override marker AFTER a normal-state word
      // e.g. "Bình thường chỉ có sạt lở nhẹ" -> not negated
      const afterNeg = activeBefore.slice(lastNeg.endChar);
      const positiveOverride = hasAnyPhrase(afterNeg, ['chỉ có', 'nhưng có', 'tuy nhiên có', 'ngoại trừ']);
      if (positiveOverride.length === 0) {
        return {
          isNegated: true,
          reason: `Phủ định / bình thường theo ngữ cảnh ("${lastNeg.matchedText}")`,
        };
      }
    }
  }

  // 2. Normal-state phrases right AFTER the keyword in the same sub-segment (e.g., "Độ võng dây dẫn đạt yêu cầu")
  const afterKeyword = localSegment.slice(
    Math.max(0, match.endChar - (clauseText.length - localSegment.length)),
  );
  const directAfter = clauseText.slice(match.endChar).split(/\b(?:và|hay|hoặc)\b/i)[0] ?? '';
  const tailNormalMatches = hasAnyPhrase(directAfter, [
    'đạt yêu cầu',
    'bình thường',
    'ổn định',
    'an toàn',
    'đảm bảo',
  ]);
  if (tailNormalMatches.length > 0) {
    const hasNegativeBeforeTail =
      hasAnyPhrase(directAfter.slice(0, tailNormalMatches[0].startChar), ['không', 'chưa', 'mất']).length >
      0;
    if (!hasNegativeBeforeTail) {
      return {
        isNegated: true,
        reason: `Đánh giá đạt / bình thường ("${tailNormalMatches[0].matchedText}")`,
      };
    }
  }
  void afterKeyword;

  return { isNegated: false };
}

function classifyClauseMatch(
  sentence: string,
  clauses: SentenceClause[],
  clauseIdx: number,
  rule: AlertKeywordRule,
  match: PhraseMatch,
  config: AlertRuleConfig,
  fieldKey: string,
  fieldLabel: string,
): AnalyzedAnomalyItem | null {
  const clause = clauses[clauseIdx];
  const clauseText = clause.text;

  // Step 1: Negation / Normal State check (Group B -> DO NOT emit alert)
  const negCheck = checkNegationInContext(clauseText, match, config);
  if (negCheck.isNegated) {
    return null;
  }

  const { localBefore, clauseLeading, hasLocalPolarityOverride, localSegment } =
    getLocalScopeText(clauseText, match);
  const governingBefore = hasLocalPolarityOverride
    ? localBefore
    : `${clauseLeading} ${localBefore}`.trim();
  const fullLocalScope = `${governingBefore} ${localSegment}`.trim();

  const objectName = detectObjectName(
    clauseText,
    match.startToken,
    match.endToken,
    config,
    fieldLabel,
  );
  const temporalCue = detectTemporalCue(sentence);

  // Check follow-up sibling clauses in the SAME sentence (e.g., "Sứ vỡ, đã thay thế hoàn tất" or "Thanh giằng có dấu hiệu biến dạng, cần kiểm tra thêm")
  let followupRemediation = false;
  let followupUncertain = false;
  for (let nextIdx = clauseIdx + 1; nextIdx < clauses.length; nextIdx++) {
    const nextClause = clauses[nextIdx];
    if (nextClause.isContrastivePivot) break;
    const status = isPureFollowupRemediationClause(nextClause.text, config);
    if (status.hasNewDefect && !status.isRemediation && !status.isUncertain) break;
    if (status.isRemediation) followupRemediation = true;
    if (status.isUncertain) followupUncertain = true;
  }

  // Step 2: Routine Prevention Check (Group C-prevention -> ignore if purely preventive action)
  const prevMatches = hasAnyPhrase(governingBefore, config.preventionPhrases);
  if (prevMatches.length > 0) {
    // Check if an actual defect/risk cue exists right before the prevention phrase on the same subject
    const textBeforePrev = governingBefore.slice(0, prevMatches[0].startChar);
    const hasPriorRisk = hasAnyPhrase(textBeforePrev, config.riskPhrases).length > 0;
    const hasPriorDefect = hasAnyPhrase(textBeforePrev, ['bị', 'xuất hiện', 'đang xảy ra']).length > 0;
    if (!hasPriorRisk && !hasPriorDefect) {
      return null;
    }
  }

  // Step 3: Risk / Danger Warning Check (Group C-risk)
  const riskMatches = hasAnyPhrase(governingBefore, config.riskPhrases);
  const hasRisk = riskMatches.length > 0;

  // Step 4: Remediation Check (Group D -> "ĐÃ KHẮC PHỤC", unless partial/uncertain -> "CẦN XÁC MINH")
  const rawRemMatches = hasAnyPhrase(fullLocalScope, config.remediationPhrases);
  const validLocalRem = rawRemMatches.filter((m) => {
    const pre = fullLocalScope.slice(Math.max(0, m.startChar - 16), m.startChar).toLowerCase();
    return !/\b(chưa|cần|chờ|phải|đề nghị)\s*$/i.test(pre);
  });
  const localUncertain =
    hasAnyPhrase(fullLocalScope, UNCERTAIN_REMEDIATION_MARKERS).length > 0;

  // Special case: fieldKey === 'immediateActions' ("3. Các xử lý ngay trong quá trình kiểm tra")
  const isImmediateActionResolved =
    fieldKey === 'immediateActions' && validLocalRem.length > 0 && !localUncertain;

  if (validLocalRem.length > 0 || followupRemediation || isImmediateActionResolved) {
    if (localUncertain || followupUncertain) {
      return buildItem({
        rule,
        match,
        category: 'needs_verification',
        severity: 'watch',
        objectName,
        temporalCue,
        fieldKey,
        fieldLabel,
        originalExcerpt: sentence,
        clauseText,
        reason: 'Đã xử lý tạm thời hoặc cần kiểm tra/xác minh lại',
        isActiveAlert: true,
      });
    }
    return buildItem({
      rule,
      match,
      category: 'resolved',
      severity: rule.severity,
      objectName,
      temporalCue: temporalCue || 'Đã xử lý / Khắc phục',
      fieldKey,
      fieldLabel,
      originalExcerpt: sentence,
      clauseText,
      reason: `Đã khắc phục theo nội dung biên bản (${
        validLocalRem[0]?.matchedText || 'xử lý hoàn tất'
      })`,
      isActiveAlert: false,
    });
  }

  // Step 5: Verification / Uncertainty Check (Group E -> "CẦN XÁC MINH")
  // Distinguish "Qua kiểm tra phát hiện sứ vỡ" (confirmed finding -> actual_defect)
  // vs "Kiểm tra vị trí sứ vỡ" / "Có dấu hiệu biến dạng, cần kiểm tra thêm" (needs_verification)
  const verifMatches = hasAnyPhrase(fullLocalScope, config.verificationPhrases);
  const hasVerifConfirmation =
    hasAnyPhrase(governingBefore, CONFIRMATION_VERBS).length > 0;

  if (followupUncertain || (verifMatches.length > 0 && !hasVerifConfirmation)) {
    const matchedVerif = verifMatches[0]?.matchedText || 'cần kiểm tra thêm';
    return buildItem({
      rule,
      match,
      category: 'needs_verification',
      severity: hasRisk ? 'attention' : 'watch',
      objectName,
      temporalCue: temporalCue || 'Cần kiểm tra / Theo dõi',
      fieldKey,
      fieldLabel,
      originalExcerpt: sentence,
      clauseText,
      reason: `Cần xác minh (${matchedVerif})`,
      isActiveAlert: true,
    });
  }

  // Step 6: Risk / Watch Check (if risk phrase present without defect already confirmed)
  if (hasRisk) {
    return buildItem({
      rule,
      match,
      category: 'risk_watch',
      severity: 'attention',
      objectName,
      temporalCue: temporalCue || 'Nguy cơ tiềm ẩn',
      fieldKey,
      fieldLabel,
      originalExcerpt: sentence,
      clauseText,
      reason: `Nguy cơ tiềm ẩn (${riskMatches[0].matchedText})`,
      isActiveAlert: true,
    });
  }

  // Step 7: Confirmed Actual Defect (Group A)
  return buildItem({
    rule,
    match,
    category: 'actual_defect',
    severity: rule.severity,
    objectName,
    temporalCue,
    fieldKey,
    fieldLabel,
    originalExcerpt: sentence,
    clauseText,
    reason: `Ghi nhận ${ALERT_CATEGORY_LABELS.actual_defect.toLowerCase()}: "${match.matchedText}"`,
    isActiveAlert: true,
  });
}

function buildAnomalyKey(
  ruleId: string,
  objectName: string,
  keyword: string,
): string {
  const objNorm = stripVietnameseDiacritics(objectName.toLowerCase())
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const kwNorm = stripVietnameseDiacritics(keyword.toLowerCase())
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const base = `${ruleId}__${objNorm || kwNorm}`;
  return base.slice(0, 64);
}

function buildItem(params: {
  rule: AlertKeywordRule;
  match: PhraseMatch;
  category: AlertCategory;
  severity: AlertSeverity;
  objectName: string;
  temporalCue: string;
  fieldKey: string;
  fieldLabel: string;
  originalExcerpt: string;
  clauseText: string;
  reason: string;
  isActiveAlert: boolean;
}): AnalyzedAnomalyItem {
  return {
    anomalyKey: buildAnomalyKey(params.rule.id, params.objectName, params.rule.keyword),
    keywordRuleId: params.rule.id,
    keyword: params.rule.keyword,
    matchedPhrase: params.match.matchedText,
    group: params.rule.group,
    category: params.category,
    severity: params.severity,
    objectName: params.objectName,
    temporalCue: params.temporalCue,
    fieldKey: params.fieldKey,
    fieldLabel: params.fieldLabel,
    originalExcerpt: params.originalExcerpt,
    clauseText: params.clauseText,
    reason: params.reason,
    isActiveAlert: params.isActiveAlert,
  };
}

/**
 * Analyzes any raw Vietnamese inspection sentence/paragraph against contextual rules.
 * Used both internally by record analysis and directly by automated tests & live rule tester.
 */
export function analyzeTextContextually(
  text: string,
  config: AlertRuleConfig = createDefaultAlertRuleConfig(),
  fieldKey = 'text',
  fieldLabel = 'Nội dung kiểm tra',
): AnalyzedAnomalyItem[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const enabledRules = config.keywords.filter((k) => k.enabled);
  const sentences = splitTextIntoSentences(cleaned);
  const results: AnalyzedAnomalyItem[] = [];

  for (const sentence of sentences) {
    const clauses = splitSentenceIntoClauses(sentence, config);
    for (let i = 0; i < clauses.length; i++) {
      const matches = findLongestKeywordMatchesInClause(clauses[i].text, enabledRules);
      for (const { rule, match } of matches) {
        const item = classifyClauseMatch(
          sentence,
          clauses,
          i,
          rule,
          match,
          config,
          fieldKey,
          fieldLabel,
        );
        if (item) {
          results.push(item);
        }
      }
    }
  }

  return results;
}

interface InspectionTextSource {
  fieldKey: string;
  fieldLabel: string;
  text: string;
}

const DAY_FIELD_LABELS: Array<{ key: keyof NonNullable<InspectionRecord['report']>['dayItems']; label: string }> = [
  { key: 'corridorTrees', label: '1.a) Cây trong HLBV, xung quanh ĐD' },
  { key: 'tower', label: '1.b) Trụ' },
  { key: 'crossArm', label: '1.c) Kết cấu xà và giá đỡ' },
  { key: 'foundation', label: '1.d) Móng trụ' },
  { key: 'conductor', label: '1.e) Dây dẫn' },
  { key: 'insulator', label: '1.f) Cách điện' },
  { key: 'groundWire', label: '1.g) Dây chống sét, chống sét van' },
  { key: 'grounding', label: '1.h) Kết cấu tiếp đất' },
  { key: 'disconnector', label: '1.j) Dao cách ly' },
  { key: 'guyWire', label: '1.k) Dây néo, móng néo' },
];

const NIGHT_FIELD_LABELS: Array<{ key: keyof NonNullable<InspectionRecord['report']>['nightItems']; label: string }> = [
  { key: 'jointOverheating', label: '1.a) Phát nhiệt mối nối' },
  { key: 'discharge', label: '1.b) Phóng điện ban đêm' },
  { key: 'incidentRisk', label: '1.c) Khả năng gây sự cố' },
];

function extractOrderedSources(rec: InspectionRecord): InspectionTextSource[] {
  const sources: InspectionTextSource[] = [];

  if (rec.report) {
    if (rec.report.shift === 'night') {
      for (const f of NIGHT_FIELD_LABELS) {
        const val = rec.report.nightItems?.[f.key]?.trim();
        if (val) sources.push({ fieldKey: `night_${f.key}`, fieldLabel: f.label, text: val });
      }
    } else {
      for (const f of DAY_FIELD_LABELS) {
        const val = rec.report.dayItems?.[f.key]?.trim();
        if (val) sources.push({ fieldKey: `day_${f.key}`, fieldLabel: f.label, text: val });
      }
    }

    if (rec.report.otherAbnormalities?.trim()) {
      sources.push({
        fieldKey: 'otherAbnormalities',
        fieldLabel: '2. Hiện tượng bất thường khác',
        text: rec.report.otherAbnormalities.trim(),
      });
    }
    if (rec.report.issuesToResolve?.trim()) {
      sources.push({
        fieldKey: 'issuesToResolve',
        fieldLabel: '4.a) Vấn đề cần giải quyết',
        text: rec.report.issuesToResolve.trim(),
      });
    }
    if (rec.report.immediateActions?.trim()) {
      sources.push({
        fieldKey: 'immediateActions',
        fieldLabel: '3. Xử lý ngay trong kiểm tra',
        text: rec.report.immediateActions.trim(),
      });
    }
    if (rec.report.managerOpinion?.trim()) {
      sources.push({
        fieldKey: 'managerOpinion',
        fieldLabel: '4.d) Ý kiến lãnh đạo đơn vị',
        text: rec.report.managerOpinion.trim(),
      });
    }
  }

  if (rec.description?.trim()) {
    sources.push({
      fieldKey: 'description',
      fieldLabel: 'Mô tả đợt kiểm tra',
      text: rec.description.trim(),
    });
  }
  if (rec.findings?.trim()) {
    sources.push({
      fieldKey: 'findings',
      fieldLabel: 'Phát hiện tổng hợp',
      text: rec.findings.trim(),
    });
  }
  if (rec.recommendation?.trim()) {
    sources.push({
      fieldKey: 'recommendation',
      fieldLabel: 'Đề nghị giải quyết',
      text: rec.recommendation.trim(),
    });
  }
  if (rec.content?.trim()) {
    sources.push({
      fieldKey: 'content',
      fieldLabel: 'Nội dung kiểm tra',
      text: rec.content.trim(),
    });
  }
  if (rec.title?.trim()) {
    sources.push({
      fieldKey: 'title',
      fieldLabel: 'Tiêu đề đợt kiểm tra',
      text: rec.title.trim(),
    });
  }

  return sources;
}

function padTwo(n: number): string {
  return String(n).padStart(2, '0');
}

const SEVERITY_RANK: Record<AlertSeverity, number> = {
  serious: 3,
  attention: 2,
  watch: 1,
};

/**
 * Analyzes an entire InspectionRecord across all legacy and structured report fields,
 * deduplicates mirrored summaries (e.g. `findings` echoing `dayItems`), reconciles
 * cross-field immediate remediation, and computes the exact alert summary badge.
 */
export function analyzeInspectionRecord(
  rec: InspectionRecord,
  config: AlertRuleConfig = createDefaultAlertRuleConfig(),
  handlingStatesMap?: Map<string, AlertHandlingState>,
): InspectionAlertSummary {
  const sources = extractOrderedSources(rec);
  const rawItems: AnalyzedAnomalyItem[] = [];

  for (const src of sources) {
    const found = analyzeTextContextually(src.text, config, src.fieldKey, src.fieldLabel);
    rawItems.push(...found);
  }

  // Deduplicate by (keywordRuleId + normalized object) OR same anomalyKey
  const byKey = new Map<string, AnalyzedAnomalyItem>();
  for (const item of rawItems) {
    const existing = byKey.get(item.anomalyKey);
    if (!existing) {
      byKey.set(item.anomalyKey, item);
      continue;
    }

    // Cross-field reconciliation:
    // If same anomaly was recorded in dayItems/findings AND explicitly resolved in immediateActions, upgrade to resolved (unless uncertain)
    if (existing.category !== 'resolved' && item.category === 'resolved') {
      byKey.set(item.anomalyKey, {
        ...item,
        fieldLabel: `${existing.fieldLabel} → ${item.fieldLabel}`,
        originalExcerpt: `${existing.originalExcerpt} | ${item.originalExcerpt}`,
      });
    } else if (existing.category === 'actual_defect' && item.category === 'needs_verification' && item.fieldKey === 'immediateActions') {
      byKey.set(item.anomalyKey, {
        ...item,
        fieldLabel: `${existing.fieldLabel} → ${item.fieldLabel}`,
        originalExcerpt: `${existing.originalExcerpt} | ${item.originalExcerpt}`,
      });
    }
  }

  // Also deduplicate cross-rule mirror if same exact keywordRuleId came from `findings` vs `day_*` with different inferred fallback object
  const deduped: AnalyzedAnomalyItem[] = [];
  for (const item of byKey.values()) {
    const mirrorExists =
      (item.fieldKey === 'findings' || item.fieldKey === 'recommendation') &&
      deduped.some(
        (d) =>
          d.keywordRuleId === item.keywordRuleId &&
          d.fieldKey !== 'findings' &&
          d.fieldKey !== 'recommendation',
      );
    if (!mirrorExists) {
      deduped.push(item);
    }
  }

  // Sort: active actual defects (serious -> attention -> watch) -> risk_watch -> needs_verification -> resolved
  const categoryOrder: Record<AlertCategory, number> = {
    actual_defect: 1,
    risk_watch: 2,
    needs_verification: 3,
    resolved: 4,
  };
  deduped.sort((a, b) => {
    const catDiff = categoryOrder[a.category] - categoryOrder[b.category];
    if (catDiff !== 0) return catDiff;
    return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  });

  const activeItems = deduped.filter((i) => i.isActiveAlert);
  const resolvedByRuleItems = deduped.filter((i) => i.category === 'resolved');

  let seriousCount = 0;
  let attentionCount = 0;
  let watchOrVerifyCount = 0;
  let resolvedByWorkflowCount = 0;

  for (const item of activeItems) {
    const state = handlingStatesMap?.get(`${rec.id}__${item.anomalyKey}`);
    if (state && (state.status === 'resolved' || state.status === 'verified_ok')) {
      resolvedByWorkflowCount += 1;
      continue;
    }
    if (item.category === 'needs_verification' || item.severity === 'watch') {
      watchOrVerifyCount += 1;
    } else if (item.severity === 'serious') {
      seriousCount += 1;
    } else {
      attentionCount += 1;
    }
  }

  const totalResolvedCount = resolvedByRuleItems.length + resolvedByWorkflowCount;
  const unresolvedActiveCount = seriousCount + attentionCount + watchOrVerifyCount;

  let badgeTone: InspectionAlertSummary['badgeTone'] = 'green';
  let badgeText = '🟢 Không phát hiện bất thường';

  if (seriousCount > 0) {
    badgeTone = 'red';
    badgeText = `🔴 ${padTwo(seriousCount)} cảnh báo nghiêm trọng`;
  } else if (attentionCount > 0) {
    badgeTone = 'yellow';
    badgeText = `🟡 ${padTwo(attentionCount)} nội dung cần chú ý`;
  } else if (watchOrVerifyCount > 0) {
    badgeTone = 'purple';
    badgeText = `🟠 ${padTwo(watchOrVerifyCount)} nội dung cần xác minh`;
  } else if (totalResolvedCount > 0) {
    badgeTone = 'green';
    badgeText = `🟢 Bình thường · ${padTwo(totalResolvedCount)} đã khắc phục`;
  }

  return {
    inspectionId: rec.id,
    items: deduped,
    activeItems,
    resolvedByRuleItems,
    seriousCount,
    attentionCount,
    watchOrVerifyCount,
    resolvedCount: totalResolvedCount,
    unresolvedActiveCount,
    badgeTone,
    badgeText,
  };
}
