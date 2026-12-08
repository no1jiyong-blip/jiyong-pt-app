const CHOSUNG_LIST = [
  "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ",
  "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];

/** 문자열에서 한글 초성만 추출 (예: "김민수" -> "ㄱㅁㅅ") */
export function extractChosung(input: string): string {
  let result = "";
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = Math.floor((code - 0xac00) / 588);
      result += CHOSUNG_LIST[idx] ?? ch;
    } else {
      result += ch;
    }
  }
  return result;
}

/** 이름·초성·일반 텍스트 검색 매칭 */
export function matchesMemberNameOrChosung(memberName: string, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  const lowerName = memberName.toLowerCase();
  if (lowerName.includes(trimmed)) return true;

  const nameChosung = extractChosung(memberName).toLowerCase();
  const queryChosung = extractChosung(trimmed).toLowerCase();

  return nameChosung.includes(queryChosung) || nameChosung.includes(trimmed);
}
