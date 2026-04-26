/* =========================================================
   세무회계 휘안 - 종합소득세 신고대리 수수료 계산기
   시장 조사 기반 수수료 체계 (2026년 기준)
   참고: 앤트세무법인, 세림세무법인, thecltax 등 복수 세무법인 수수료 시장가 종합
========================================================= */

// ── 수수료 데이터 ──────────────────────────────────────────
// 구조: FEE_TABLE[소득유형][신고방식] = 기본수수료(원)
// 단순경비율(대상) < 단순경비율(미대상) < 기준경비율 < 간편장부 < 복식부기 < 성실신고확인

const FEE_TABLE = {
    // 근로소득: 연말정산 완료 후 추가 신고 기준
    employment: {
        simple_target:      50000,   // 연말정산 기신고, 단순추계
        simple_nontarget:   70000,   // 기본 신고대리
        standard_rate:      100000,  // 기준경비율
        simple_bookkeeping: 130000,  // 근로+사업 복합
        double_bookkeeping: 180000,  // 장부기장 포함
        sincerity_confirm:  500000,  // 성실신고 확인 대상
    },
    // 사업소득(프리랜서, 자영업): 핵심 메인 구조
    business: {
        simple_target:      70000,   // 단순경비율 대상 (소규모)
        simple_nontarget:   100000,  // 단순경비율 비대상
        standard_rate:      150000,  // 기준경비율 추계
        simple_bookkeeping: 200000,  // 간편장부
        double_bookkeeping: 350000,  // 복식부기 (세무조정 포함)
        sincerity_confirm:  500000,  // 성실신고확인 (확인서 포함)
    },
    // 부동산 임대소득
    rent: {
        simple_target:      80000,
        simple_nontarget:   120000,
        standard_rate:      180000,
        simple_bookkeeping: 250000,
        double_bookkeeping: 400000,
        sincerity_confirm:  600000,
    },
    // 금융소득 (이자·배당 종합합산 대상)
    finance: {
        simple_target:      100000,  // 금융소득 단독: 비교적 단순
        simple_nontarget:   150000,
        standard_rate:      200000,
        simple_bookkeeping: 250000,  // 금융소득은 간편장부 구분 의미 낮음
        double_bookkeeping: 300000,
        sincerity_confirm:  450000,
    },
    // 연금소득
    pension: {
        simple_target:      50000,
        simple_nontarget:   70000,
        standard_rate:      100000,
        simple_bookkeeping: 100000,
        double_bookkeeping: 150000,
        sincerity_confirm:  300000,
    },
    // 기타소득 (강의료, 원고료, 상금 등)
    etc: {
        simple_target:      50000,
        simple_nontarget:   80000,
        standard_rate:      120000,
        simple_bookkeeping: 150000,
        double_bookkeeping: 200000,
        sincerity_confirm:  350000,
    },
};

// ── 수입금액 구간별 가산 수수료 ──────────────────────────────
// 시장 조사: 단순추계는 소규모 중심이므로 구간가산 낮음
// 간편장부·복식부기는 수입금액에 민감하게 반응

const BRACKET_FEE = {
    // [구간 상한(원), {method별 가산액}]
    brackets: [
        { limit: 20000000,   fees: { simple_target: 0,      simple_nontarget: 0,      standard_rate: 0,      simple_bookkeeping: 0,      double_bookkeeping: 0,       sincerity_confirm: 0       } },
        { limit: 50000000,   fees: { simple_target: 20000,  simple_nontarget: 30000,  standard_rate: 50000,  simple_bookkeeping: 80000,  double_bookkeeping: 100000,  sincerity_confirm: 0       } },
        { limit: 100000000,  fees: { simple_target: 30000,  simple_nontarget: 50000,  standard_rate: 80000,  simple_bookkeeping: 150000, double_bookkeeping: 200000,  sincerity_confirm: 0       } },
        { limit: 150000000,  fees: { simple_target: 50000,  simple_nontarget: 80000,  standard_rate: 120000, simple_bookkeeping: 250000, double_bookkeeping: 350000,  sincerity_confirm: 0       } },
        { limit: 300000000,  fees: { simple_target: 70000,  simple_nontarget: 100000, standard_rate: 150000, simple_bookkeeping: 400000, double_bookkeeping: 600000,  sincerity_confirm: 0       } },
        { limit: 500000000,  fees: { simple_target: 100000, simple_nontarget: 150000, standard_rate: 200000, simple_bookkeeping: 600000, double_bookkeeping: 900000,  sincerity_confirm: 0       } },
        { limit: Infinity,   fees: { simple_target: null,   simple_nontarget: null,   standard_rate: null,   simple_bookkeeping: null,   double_bookkeeping: null,    sincerity_confirm: null    } },
    ]
};

// ── 추가 서비스 수수료 ───────────────────────────────────────
const EXTRA_FEES = {
    multi_income:     30000,
    rectification:    100000,
    overseas_account: 50000,
    urgent:           30000,
    penalty_reduction: 150000,
    data_collection:  50000,
    rent_extra:       30000,
    copy_issue:       10000,
};

// ── 신고방식 설명 ────────────────────────────────────────────
const METHOD_GUIDES = {
    simple_target:       '단순경비율(적용 대상): 직전년도 수입금액이 업종별 기준(서비스업 2,400만원, 도소매 3,600만원 등) 미만이거나 신규 사업자인 경우. 세금이 가장 간단하게 계산됩니다.',
    simple_nontarget:    '단순경비율(적용 대상 제외): 단순경비율 적용 기준을 넘지만 기준경비율 대상에도 해당하지 않는 소규모 사업자. 추계신고이므로 장부 불필요.',
    standard_rate:       '기준경비율(추계신고): 직전년도 수입금액이 업종별 기준 초과로 기준경비율을 적용하는 추계신고. 주요 경비 증빙서류 필요.',
    simple_bookkeeping:  '간편장부: 복식부기 의무가 없는 사업자가 간이 형태의 장부를 작성하여 실제 소득을 신고. 실제 손익을 반영하므로 세부담이 낮아질 수 있습니다.',
    double_bookkeeping:  '복식부기: 일정 규모 이상 사업자(도소매 3억, 서비스업 1.5억 이상 등) 및 전문직이 반드시 작성해야 하는 장부. 재무제표 및 세무조정계산서 제출 필요.',
    sincerity_confirm:   '성실신고확인: 업종별 일정 수입금액(도소매 15억, 서비스업 5억 이상 등)을 초과하면 세무사 확인서 필수 첨부. 확인 수수료(30~250만원)가 별도 발생합니다.',
};

// ── 상태 ─────────────────────────────────────────────────────
let state = {
    incomeTypes: ['business'],
    method: 'simple_nontarget',
    revenue: 0,
    extras: [],
};

// ──────────────────────────────────────────────────────────────
// 초기화
// ──────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    setupListeners();
    calculate();
    updateMethodGuide();
});

function setupListeners() {
    // 소득 유형 체크박스
    document.querySelectorAll('input[name="incomeType"]').forEach(cb => {
        cb.addEventListener('change', () => {
            state.incomeTypes = Array.from(
                document.querySelectorAll('input[name="incomeType"]:checked')
            ).map(el => el.value);
            if (state.incomeTypes.length === 0) {
                // 최소 1개 선택 강제
                cb.checked = true;
                state.incomeTypes = [cb.value];
            }
            calculate();
        });
    });

    // 신고 방식 라디오
    document.querySelectorAll('input[name="method"]').forEach(radio => {
        radio.addEventListener('change', () => {
            state.method = radio.value;
            calculate();
            updateMethodGuide();
        });
    });

    // 수입금액 입력
    const revenueInput = document.getElementById('revenueInput');
    revenueInput.addEventListener('input', () => {
        const raw = revenueInput.value.replace(/[^0-9]/g, '');
        state.revenue = parseInt(raw, 10) || 0;
        updateRevenueDisplay(state.revenue);
        updateBracketBar(state.revenue);
        calculate();
    });

    // 추가 서비스 체크박스
    document.querySelectorAll('input[name="extra"]').forEach(cb => {
        cb.addEventListener('change', () => {
            state.extras = Array.from(
                document.querySelectorAll('input[name="extra"]:checked')
            ).map(el => el.value);
            calculate();
        });
    });
}

// ──────────────────────────────────────────────────────────────
// 계산 핵심 로직
// ──────────────────────────────────────────────────────────────
function calculate() {
    // 1. 기본 수수료: 모든 선택된 소득유형 중 가장 높은 것 기준 + 복수소득 자동 합산
    const method = state.method;
    const types = state.incomeTypes.length > 0 ? state.incomeTypes : ['business'];

    // 각 소득유형별 기본금액 배열
    const baseFees = types.map(t => FEE_TABLE[t]?.[method] ?? FEE_TABLE.business[method]);
    // 합계 방식: 가장 높은 기본료 + 나머지는 50% 추가
    baseFees.sort((a, b) => b - a);
    let baseFee = baseFees[0];
    for (let i = 1; i < baseFees.length; i++) {
        baseFee += Math.round(baseFees[i] * 0.5); // 추가 소득은 50% 가산
    }

    // 2. 수입금액 구간 가산
    let bracketFee = 0;
    const revenue = state.revenue;
    const bracket = BRACKET_FEE.brackets.find(b => revenue <= b.limit);
    if (bracket) {
        const bf = bracket.fees[method];
        if (bf === null) {
            bracketFee = -1; // 협의 신호
        } else {
            bracketFee = bf;
        }
    }

    // 3. 추가 서비스
    const extraFee = state.extras.reduce((sum, key) => sum + (EXTRA_FEES[key] ?? 0), 0);

    // 4. 최종 합계
    const isNego = bracketFee === -1;
    const subtotal = isNego ? -1 : baseFee + bracketFee + extraFee;
    const vat = isNego ? -1 : Math.round(subtotal * 0.1);
    const total = isNego ? -1 : subtotal + vat;

    // 결과 표시
    renderResult({ baseFee, bracketFee, extraFee, subtotal, vat, total, isNego });
    updateRcTag();
}

function renderResult({ baseFee, bracketFee, extraFee, subtotal, vat, total, isNego }) {
    const fmt = n => n.toLocaleString('ko-KR') + '원';

    document.getElementById('r-base').textContent = fmt(baseFee);
    document.getElementById('r-bracket').textContent = isNego ? '별도 협의' : fmt(bracketFee);
    document.getElementById('r-extra').textContent = fmt(extraFee);

    if (isNego) {
        document.getElementById('r-subtotal').textContent = '협의';
        document.getElementById('r-vat').textContent = '협의';
        document.getElementById('r-total').textContent = '협의';
    } else {
        document.getElementById('r-subtotal').textContent = fmt(subtotal);
        document.getElementById('r-vat').textContent = fmt(vat);
        document.getElementById('r-total').textContent = fmt(total);
    }
}

// ──────────────────────────────────────────────────────────────
// UI 헬퍼
// ──────────────────────────────────────────────────────────────
function updateRcTag() {
    const methodNames = {
        simple_target:       '단순경비율(대상)',
        simple_nontarget:    '단순경비율(미대상)',
        standard_rate:       '기준경비율',
        simple_bookkeeping:  '간편장부',
        double_bookkeeping:  '복식부기',
        sincerity_confirm:   '성실신고확인',
    };
    const typeNames = {
        employment: '근로소득',
        business:   '사업소득',
        rent:       '임대소득',
        finance:    '금융소득',
        pension:    '연금소득',
        etc:        '기타소득',
    };
    const types = state.incomeTypes.map(t => typeNames[t] || t).join(' · ');
    document.getElementById('rc-tag').textContent = `${types} · ${methodNames[state.method] || state.method}`;
}

function updateMethodGuide() {
    const guide = METHOD_GUIDES[state.method] || '';
    document.getElementById('method-guide-text').textContent = guide;
    document.getElementById('msb-content').textContent = guide;
}

function updateRevenueDisplay(amount) {
    const el = document.getElementById('revenueDisplay');
    if (!amount) { el.textContent = '— 금액을 입력하세요 —'; return; }
    const eok = Math.floor(amount / 100000000);
    const cheon = Math.floor((amount % 100000000) / 10000);
    let text = '';
    if (eok > 0) text += `${eok}억 `;
    if (cheon > 0) text += `${cheon.toLocaleString()}만 `;
    text += `${(amount % 10000 > 0 ? (amount % 10000).toLocaleString() : '')}원`.trim();
    if (text.endsWith('원') && text !== '원') {
        el.textContent = text;
    } else {
        el.textContent = amount.toLocaleString('ko-KR') + '원';
    }
}

function updateBracketBar(amount) {
    // 로그 스케일로 5억 기준 진행률 계산
    const max = 500000000;
    let pct = 0;
    if (amount > 0) {
        pct = Math.min(Math.log(amount + 1) / Math.log(max + 1) * 100, 100);
    }
    document.getElementById('rbb-fill').style.width = pct + '%';
    document.getElementById('rbb-pointer').style.left = pct + '%';
}

function setRevenue(amount) {
    const input = document.getElementById('revenueInput');
    input.value = amount.toLocaleString('ko-KR');
    state.revenue = amount;
    updateRevenueDisplay(amount);
    updateBracketBar(amount);
    calculate();
}

// 숫자 입력 시 콤마 자동 포맷
document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('revenueInput');
    input.addEventListener('keyup', () => {
        const raw = input.value.replace(/[^0-9]/g, '');
        if (raw) {
            const num = parseInt(raw, 10);
            input.value = num.toLocaleString('ko-KR');
        }
    });
});
