# Reference Interval Studio

> CLSI EP28-A3c 가이드라인에 따라 임상검사실 참고구간을 **수립·검증**하는 웹앱.

[![CLSI EP28-A3c](https://img.shields.io/badge/CLSI-EP28--A3c-0F766E?style=flat-square)](https://clsi.org/standards/products/method-evaluation/documents/ep28/)
[![License: MIT](https://img.shields.io/badge/License-MIT-999?style=flat-square)](#license)

브라우저에서만 돌아가는 정적 웹앱 — 데이터가 서버로 전송되지 않습니다.
직접법(Direct) · 간접법(Indirect) · 소표본 검증(Verification)을 한 화면에서 지원합니다.

---

## Features

- **세 가지 분석 모드**
  - 직접법: 건강한 참고개체에서 RI 수립 (비모수 / 로버스트 / 모수)
  - 간접법: 환자 결과 누적 DB에서 건강 분포 추정 (Hoffmann-style 반복 절단)
  - 검증: 기존 RI를 20명 이항검정으로 Pass / Caution / Fail 판정
- **유연한 데이터 입력**
  - Excel (`.xlsx`, `.xls`) · CSV · PDF · 직접 붙여넣기 · 예시 데이터
  - 컬럼 자동 매핑 (값 / 성별 / 연령)
- **CLSI EP28-A3c 통계 메서드**
  - 비모수 2.5 / 97.5 백분위수 + Reed-Wu 이항 근사 90% 신뢰구간
  - 로버스트법 (Appendix B, biweight Tbi / Sbi)
  - Tukey (1.5·IQR) / Dixon (1/3 rule) / Horn (Box-Cox) 이상치 제거
  - Harris-Boyd 분할 기준 (성별 · 연령)
- **세련된 editorial 디자인**
  - Fraunces serif + Inter + JetBrains Mono
  - 분포 히스토그램 + 참고한계 라인
- **리포트 다운로드** (`.txt`)

## Quick Start

### 로컬 실행

```bash
# Python 3 내장 서버 사용
python3 -m http.server 8788

# 또는 Node / npx
npx serve .
```

브라우저에서 `http://localhost:8788/` 열기.

### 배포 (GitHub Pages)

```bash
# 설정: Settings → Pages → Source: main branch, folder: /(root)
# 이후 푸시만 하면 자동 배포
```

Cloudflare Pages, Netlify, Vercel도 동일하게 정적 호스팅으로 배포 가능.

## 구현된 메서드 상세

| 범주 | 방법 | 조건 |
|------|------|------|
| 참고한계 | 비모수 백분위수 | n ≥ 120 권장 |
|  | 로버스트 (biweight) | n < 120, Horn/EP28 부록 B |
|  | 모수 (정규 / 로그정규) | 분포 검사 후 선택 |
| 신뢰구간 | Reed-Wu 이항 근사 (90%) | 각 한계별 |
| 이상치 | Tukey 1.5·IQR | 기본값 |
|  | Dixon 1/3 rule | 소표본 적합 |
|  | Horn (Box-Cox) | 비대칭 분포 |
| 검증 | 이항검정 (n=20) | ≤2 Pass, 3–4 Caution, ≥5 Fail |
| 분할 | Harris-Boyd z\* vs z_crit·√(n/120)·3 | 성별 · 연령대 |
| 간접법 | 반복적 Tukey 절단 + 로그변환 자동 | 수렴 혹은 최대 30회 |

## Tech Stack

- **Vanilla JavaScript** — 빌드 스텝 없음
- **[SheetJS](https://sheetjs.com/)** — Excel / CSV 파싱
- **[pdf.js](https://mozilla.github.io/pdf.js/)** — PDF 텍스트 추출
- **[Chart.js](https://www.chartjs.org/)** — 히스토그램
- **Fraunces** (serif) + **Inter** (sans) + **JetBrains Mono**

## 프로젝트 구조

```
index.html                 # 메인 UI
css/styles.css             # 디자인 시스템
js/
├── stats.js              # CLSI EP28-A3c 통계 엔진
├── parser.js             # 파일 파서 (Excel·CSV·PDF·수동)
├── samples.js            # 결정적 예시 데이터
├── charts.js             # Chart.js 래퍼
├── pdfjs-worker.js       # PDF.js 워커 설정
└── app.js                # UI 오케스트레이션
```

## 주의 / Disclaimer

이 도구는 **통계적 참고구간**을 제시합니다. 임상 의사결정에 사용하기 전
반드시 자격 있는 임상검사 전문가의 검토와 기관 내 정책 검증이 필요합니다.

## 참고 문헌

1. CLSI **EP28-A3c** — *Defining, Establishing, and Verifying Reference Intervals in the Clinical Laboratory* (2010, reaffirmed 2016)
2. Horn PS, Pesce AJ, Copeland BE. — *A robust approach to reference interval estimation and evaluation.* Clin Chem 1998; 44:622–31
3. Reed AH, Wu GT. — *Evaluation of a transformation method for estimating reference intervals.* Clin Chem 1974; 20:576–81
4. Harris EK, Boyd JC. — *On dividing reference data into subgroups.* Clin Chem 1990; 36:265–70
5. Hoffmann RG. — *Statistics in the practice of medicine.* JAMA 1963; 185:864–73

## License

MIT

---

<sub>Built for clinical laboratory workflows · 2026</sub>
