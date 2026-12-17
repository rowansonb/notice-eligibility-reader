// DOM 요소
const imageInput = document.getElementById('imageInput');
const uploadArea = document.getElementById('uploadArea');
const imagePreview = document.getElementById('imagePreview');
const ocrSection = document.getElementById('ocrSection');
const ocrTextArea = document.getElementById('ocrText');
const ocrNextBtn = document.getElementById('ocrNextBtn');
const ocrRetryBtn = document.getElementById('ocrRetryBtn');
const userInfoSection = document.getElementById('userInfoSection');
const schoolInput = document.getElementById('school');
const gradeInput = document.getElementById('grade');
const majorInput = document.getElementById('major');
const coursesInput = document.getElementById('courses');
const statusInput = document.getElementById('status');
const saveStatus = document.getElementById('saveStatus');
const checkBtn = document.getElementById('checkBtn');
const resultSection = document.getElementById('resultSection');
const resultContent = document.getElementById('resultContent');

let uploadedImage = null;
let ocrRawText = '';

// localStorage 키
const STORAGE_KEY = 'notice_eligibility_user_info';

// ========== 페이지 로드 시 저장된 정보 복원 ==========
document.addEventListener('DOMContentLoaded', restoreUserInfo);

/**
 * localStorage에서 사용자 정보 복원
 * 실패하면 이유 표시
 */
function restoreUserInfo() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const data = JSON.parse(stored);
      if (data.school) schoolInput.value = data.school;
      if (data.grade) gradeInput.value = data.grade;
      if (data.major) majorInput.value = data.major;
      if (data.courses) coursesInput.value = data.courses;
      if (data.status) statusInput.value = data.status;
      showSaveStatus('이전 입력 정보가 복원되었습니다.', 'success');
    }
  } catch (err) {
    // 파싱 실패 등
    showSaveStatus('저장된 정보를 불러오지 못했습니다: ' + err.message, 'error');
  }
}

/**
 * 저장 상태 메시지 표시
 */
function showSaveStatus(message, type) {
  saveStatus.textContent = message;
  saveStatus.className = 'save-status ' + type;
}

// ========== 이미지 업로드 ==========
imageInput.addEventListener('change', function(e) {
  const file = e.target.files[0];
  if (!file) return;

  // 확장자 확인
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext !== 'jpg' && ext !== 'jpeg' && ext !== 'png') {
    alert('JPG 또는 PNG 파일만 선택할 수 있습니다.');
    imageInput.value = '';
    return;
  }

  uploadedImage = file;
  const reader = new FileReader();
  reader.onload = function(e) {
    imagePreview.innerHTML = `<img src="${e.target.result}" alt="선택한 공고 이미지">`;
    imagePreview.classList.remove('hidden');
    runOCR();
  };
  reader.readAsDataURL(file);
});

// ========== OCR 실행 ==========
async function runOCR() {
  if (!uploadedImage) return;

  // OCR 섹션 표시, 사용자 정보 섹션 숨김
  ocrSection.classList.remove('hidden');
  userInfoSection.classList.add('hidden');
  checkBtn.disabled = true;

  // 로딩 표시
  ocrTextArea.value = '';
  ocrTextArea.disabled = true;
  ocrNextBtn.disabled = true;
  ocrTextArea.placeholder = '이미지를 읽는 중입니다...';

  try {
    const result = await Tesseract.recognize(uploadedImage, 'kor+eng', {
      logger: m => {
        if (m.status === 'recognizing text') {
          ocrTextArea.placeholder = `텍스트 인식 중... (${Math.round(m.progress * 100)}%)`;
          // 진행률 표시 (선택 사항)
        }
      }
    });

    ocrRawText = result.data.text;

    if (!ocrRawText || ocrRawText.trim().length < 10) {
      ocrTextArea.value = '';
      ocrTextArea.placeholder = '이미지 속 텍스트를 읽을 수 없었습니다. 글자가 또렷한 이미지로 다시 시도해주세요.';
      ocrNextBtn.disabled = true;
      ocrRetryBtn.disabled = false;
      return;
    }

    ocrTextArea.value = ocrRawText;
    ocrTextArea.disabled = false;
    ocrNextBtn.disabled = false;
    ocrRetryBtn.disabled = false;

  } catch (err) {
    ocrTextArea.value = '';
    ocrTextArea.placeholder = 'OCR 처리 중 오류가 발생했습니다. 다시 시도해주세요.';
    ocrNextBtn.disabled = true;
    ocrRetryBtn.disabled = false;
    console.error('OCR 오류:', err);
  }
}

// ========== 다시 읽기 ==========
ocrRetryBtn.addEventListener('click', function() {
  runOCR();
});

// ========== OCR 확인 후 다음 단계 ==========
ocrNextBtn.addEventListener('click', function() {
  ocrRawText = ocrTextArea.value.trim();
  if (!ocrRawText || ocrRawText.length < 10) {
    alert('텍스트가 너무 짧습니다. OCR 결과를 확인하거나 다시 읽어주세요.');
    return;
  }

  ocrSection.classList.add('hidden');
  userInfoSection.classList.remove('hidden');
  checkBtn.disabled = false;
  checkBtn.focus();

  // 사용자 정보 저장 시도
  saveUserInfo();
});

// ========== 사용자 정보 저장 ==========
function saveUserInfo() {
  const data = {
    school: schoolInput.value.trim(),
    grade: gradeInput.value.trim(),
    major: majorInput.value.trim(),
    courses: coursesInput.value.trim(),
    status: statusInput.value,
    savedAt: new Date().toISOString()
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    showSaveStatus('정보가 저장되었습니다. 다음에 다시 입력할 필요가 없습니다.', 'success');
  } catch (err) {
    // quota exceeded 등
    showSaveStatus('정보 저장에 실패했습니다: ' + err.message + '. 다음 방문 시 다시 입력해야 합니다.', 'error');
  }
}

// ========== 입력 시 자동 저장 (debounce) ==========
let saveTimeout = null;
function debounceSave() {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    saveUserInfo();
  }, 500);
}

[schoolInput, gradeInput, majorInput, coursesInput, statusInput].forEach(el => {
  el.addEventListener('input', debounceSave);
  el.addEventListener('change', debounceSave);
});

// ========== 판정 시작 ==========
checkBtn.addEventListener('click', async function() {
  // 필수 정보 확인
  const school = schoolInput.value.trim();
  const grade = gradeInput.value.trim();
  const major = majorInput.value.trim();
  const status = statusInput.value;

  if (!school || !grade || !major || !status) {
    alert('학교, 학년, 전공, 재학 상태는 필수 입력입니다.');
    return;
  }

  const ocrText = ocrTextArea.value.trim();
  if (!ocrText || ocrText.length < 10) {
    alert('OCR 텍스트를 확인해주세요.');
    return;
  }

  // 로딩 표시
  resultSection.classList.remove('hidden');
  resultContent.innerHTML = `
    <div class="loading">
      <span class="spinner"></span>
      판정 요청을 처리 중입니다. 잠시 기다려 주세요.
    </div>
  `;
  checkBtn.disabled = true;

  try {
    const response = await fetch('/api/judge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        ocrText: ocrText,
        userInfo: {
          school: school,
          grade: grade,
          major: major,
          courses: coursesInput.value.trim(),
          status: status
        }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      // API 오류 표시
      resultContent.innerHTML = `
        <div class="error-message">
          <strong>오류:</strong> ${data.error || '알 수 없는 오류가 발생했습니다.'}
        </div>
        <div class="result-item">
          <div class="result-label">안내</div>
          <div class="result-text">Vercel 환경변수 UPSTAGE_API_KEY가 설정되었는지 확인하세요. API 키는 코드에 노출되지 않으며 서버에서만 읽습니다.</div>
        </div>
      `;
      return;
    }

    // 결과 표시 (Solar가 반환하는 텍스트 그대로)
    resultContent.innerHTML = `
      <div class="result-item">
        <div class="result-text" style="white-space: pre-line;">${escapeHtml(data.judgment)}</div>
      </div>
    `;

  } catch (err) {
    resultContent.innerHTML = `
      <div class="error-message">
        <strong>오류:</strong> 네트워크 오류가 발생했습니다. ${err.message}
      </div>
    `;
    console.error('API 호출 오류:', err);
  } finally {
    checkBtn.disabled = false;
  }
});

/**
 * HTML 이스케이프 (XSS 방지)
 */
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
