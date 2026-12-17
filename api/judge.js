import { createClient } from '@upstage-ai/upstage-js-sdk';

// Upstage API 클라이언트 (OpenAI 호환)
const UPSTAGE_BASE_URL = 'https://api.upstage.ai/v1';

/**
 * 한국 시간(KST, UTC+9) 포맷
 */
function getKSTDate() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const year = kst.getFullYear();
  const month = kst.getMonth() + 1;
  const day = kst.getDate();
  const weekdays = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  const dayName = weekdays[kst.getDay()];
  return `${year}년 ${month}월 ${day}일 ${dayName}`;
}

/**
 * Solar Pro 4 판정 프롬프트 생성
 * notice-eligibility-reader 스킬 규칙을 그대로 적용
 */
function buildPrompt(ocrText, userInfo, todayStr) {
  return `당신은 공고 자격 판정 서비스입니다. 아래 입력을 받아 참가 자격, 마감일, 제출물, 평가 기준을 추출하고, 사용자 정보와 비교하여 판정하세요.

==============================
입력
==============================
오늘 날짜: ${todayStr}

공고 텍스트 (이미지 OCR 결과, 오타가 있을 수 있음):
---
${ocrText}
---

사용자 정보:
- 학교: ${userInfo.school || '미입력'}
- 학년: ${userInfo.grade || '미입력'}
- 전공: ${userInfo.major || '미입력'}
- 수강 과목: ${userInfo.courses || '미입력'}
- 재학 상태: ${userInfo.status || '미입력'}

==============================
작업
==============================
1. 공고 텍스트에서 참가 자격, 마감일, 제출물, 평가 기준을 추출하세요.
2. 참가 자격 각 항목을 사용자 정보와 비교하여 다음 중 하나로 판정하세요:
   - 충족: 사용자 정보가 조건을 만족함
   - 미충족: 사용자 정보가 조건을 만족하지 못함
   - 확인 필요: 공고에 명시되지 않았거나 해석이 갈리는 경우
3. 판단 근거 문장을 공고 원문에서 그대로 인용하세요.

==============================
출력 규칙 (반드시 지킬 것)
==============================
- 표, 이모지, 장식 기호, 코드블록을 쓰지 마세요.
- 짧은 문장과 번호 목록만 사용하세요.
- 한 문장에 한 가지 정보만 담으세요.
- 날짜는 "2026년 12월 16일 수요일 오후 6시"처럼 풀어 쓰세요. 숫자 약어와 슬래시 표기는 피하세요.
- 순서와 형식:
  1) 한 줄 결론 (가능/불가/확인 필요)
  2) 마감일 안내 (이미 지났으면 먼저 알림, 남았으면 D-day)
  3) 자격 항목별 판정 (근거 문장 포함)
  4) 제출물
  5) 평가 기준
  6) 주최 측 문의 문장 (확인 필요 항목이 있는 경우)
  7) 안내 문구 ("최종 확인은 공고 원문이나 문의처에서 하세요")

- 근거 문장 인용 형식:
  "자격 첫째. 대학 재학 여부입니다. 확인 필요입니다. 공고 원문은 다음과 같습니다. \"대학교 재학중인 학부생 또는 대학원생\""

- 단정 금지: 공고에 명시되지 않았거나 해석이 갈리는 조건은 충족이나 미충족으로 단정하지 말고 반드시 확인 필요로 두세요.
- "아마 될 것 같다", "보통은 가능하다" 같은 추측 표현을 쓰지 마세요.
- 확인 필요 항목이 하나라도 있으면 "지원 가능"이라고 하지 마세요.

==============================
최종 판정 기준
==============================
- 모든 항목이 충족 → "가능"
- 하나라도 미충족 → "불가"
- 미충족은 없고 확인 필요 항목이 있음 → "확인 필요"

판정은 참고용입니다. 마지막에 "최종 확인은 공고 원문이나 주최 측에서 하세요"라고 한 줄 덧붙이세요.
`;
}

/**
 * Vercel 서버리스 함수 핸들러
 */
export default async function handler(req, res) {
  // CORS 허용
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // OPTIONS 프리플라이트
  if (req.method === 'OPTIONS') {
    return res.status(200).json({});
  }

  // POST만 허용
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST 메서드만 허용됩니다.' });
  }

  try {
    const body = req.body;

    // 필수 입력 검증
    if (!body || !body.ocrText || !body.userInfo) {
      return res.status(400).json({
        error: 'ocrText와 userInfo가 모두 필요합니다.'
      });
    }

    // 한국 시간
    const todayStr = getKSTDate();

    // 환경변수 확인
    const apiKey = process.env.UPSTAGE_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: '서버 설정 오류: UPSTAGE_API_KEY 환경변수가 설정되지 않았습니다. Vercel 프로젝트 설정에서 추가해 주세요.'
      });
    }

    // 프롬프트 구성
    const prompt = buildPrompt(body.ocrText, body.userInfo, todayStr);

    // Solar Pro 4 호출
    const response = await fetch(`${UPSTAGE_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'solar-pro-4',
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 0.3,
        max_tokens: 4096
      })
    });

    // 응답 상태 확인
    if (!response.ok) {
      const errorText = await response.text().catch(() => '알 수 없는 오류');
      return res.status(response.status).json({
        error: `Solar API 오류 (${response.status}): ${errorText}`
      });
    }

    const data = await response.json();

    // 결과 추출
    const resultText = data.choices?.[0]?.message?.content;
    if (!resultText) {
      return res.status(500).json({
        error: 'Solar API 응답에 콘텐츠가 없습니다.'
      });
    }

    return res.status(200).json({
      success: true,
      judgment: resultText,
      model: data.model,
      processedAt: todayStr
    });

  } catch (err) {
    console.error('판정 함수 오류:', err);
    return res.status(500).json({
      error: `서버 내부 오류가 발생했습니다. ${err.message}`
    });
  }
}

// Vercel에서 export const config = ... 형태도 지원하지만
// 기본 export default 함수 핸들러로 충분
