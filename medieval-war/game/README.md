# 1471 — 1단계: 안뜰의 결투

15세기 롱소드 1대1 결투. 기획은 `../GDD.md`, 에셋 출처는 `ASSETS.md`.

```
npm install
npm run dev      # 표시된 주소를 브라우저로 연다
npm test         # 전투 판정·프레임 독립·20연속 결투 시험
npm run build    # dist/ 생성 (웹 서버에 그대로 올린다)
npm run pack     # release/1471-duel.html: 더블클릭으로 열리는 단일 파일
```

휴대폰: 왼쪽을 밀어 이동(끝까지 밀면 질주), 오른쪽을 밀어 시점, 공격 버튼은 누른 채 민 방향으로 벤다.

수치는 모두 `src/data.ts`에 있다. F1을 누르면 판정 범위, 상태, FPS가 보인다. 주소 뒤에 `?auto`를 붙이면 AI끼리 싸운다.
