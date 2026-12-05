# PDF 도구 (PDF Tools)

브라우저에서만 동작하는 무료 PDF 도구 모음입니다. 서버가 없고, 사용자의 파일은 어디로도 전송되지 않습니다.

**Live:** https://k5w97d6dgb-dot.github.io/pdf-tools/

## 기능

| 도구 | 설명 |
| --- | --- |
| PDF 합치기 | 여러 PDF를 순서대로 하나로 병합 (순서 변경·제외 가능) |
| PDF 분할·추출 | `1-3, 5, 8-` 형식으로 원하는 페이지만 새 PDF로 추출 |
| 이미지 → PDF | JPG · PNG · WebP 여러 장을 A4 맞춤 또는 원본 크기 PDF로 |
| PDF → 이미지 | 각 페이지를 PNG/JPG로 렌더링 (96–300 dpi, 개별 저장 또는 ZIP) |

## 개인정보

- 백엔드·데이터베이스·업로드 엔드포인트가 없습니다. 모든 변환은 `pdf-lib`와 `pdf.js`로 브라우저 메모리 안에서 수행됩니다.
- 파일은 저장되지 않고, 페이지를 닫으면 메모리에서 사라집니다.
- 분석 도구나 광고 스크립트를 넣지 않았습니다.

## 구성

```
index.html      화면 · SEO 메타데이터 · JSON-LD
style.css       반응형 스타일 (라이트/다크)
app.js          합치기 · 분할 · 이미지→PDF · PDF→이미지 로직
robots.txt      크롤러 안내
sitemap.xml     사이트맵
og-image.png    공유 미리보기 이미지
```

## 사용 라이브러리 (CDN)

- [pdf-lib](https://pdf-lib.js.org/) 1.17.1 — PDF 생성·병합·페이지 복사
- [pdf.js](https://mozilla.github.io/pdf.js/) 3.11.174 — PDF 페이지 렌더링
- [JSZip](https://stuk.github.io/jszip/) 3.10.1 — 결과 이미지 ZIP 묶기

## 배포

GitHub Pages (branch `main`, root). `main`에 푸시하면 자동으로 반영됩니다.

---

© 디지털 꿀팁 연구소 (Digital Tips Lab)
