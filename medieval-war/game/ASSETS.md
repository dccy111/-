# 에셋 목록

모든 외부 에셋은 CC0(출처 표시 의무 없음, 상업 이용 가능)다. 나머지는 이 저장소의 스크립트로 직접 만들었다.

| 파일 | 내용 | 출처 | 라이선스 |
|---|---|---|---|
| `public/models/knight.glb` | 중장 기사(삼각형 약 10.3만) | 인체: MakeHuman 기본 메시·모프·가중치 / 판금·사슬·투구: `tools/build_characters.py` | CC0 / 자체 제작 |
| `public/models/footman.glb` | 경장 보병(삼각형 약 4.2만) | 위와 같음(누비옷·사슬 어깨 망토·챙투구) | CC0 / 자체 제작 |
| `textures/skin_*`, `eye_*`, `brow_*`, `lash` | 피부, 눈, 눈썹, 속눈썹 | npm `ara3d-data`에 담긴 MakeHuman 커뮤니티 에셋. 피부는 머리 부분만 사용 | CC0 |
| `textures/{steel,mail,gambeson,wool,linen,leather,skin_n}*` | 갑옷과 옷감 | `tools/build_textures.py` | 자체 제작 |
| `textures/{stone,plaster,timber,thatch,hay,mud,grass}*` | 건물과 땅 | `tools/build_world_textures.py` | 자체 제작 |
| 성, 마을, 소품, 나무, 하늘 | 실행할 때 코드로 생성 | `src/world.ts` | 자체 제작 |
| 롱소드 | 오크숏 XVIIIa형 | `src/sword.ts` | 자체 제작 |
| 효과음, 환경음 | 실행할 때 WebAudio로 합성 | `src/audio.ts` | 자체 제작 |

## 캐릭터 교체 규격

- glTF 2.0(`.glb`), 단위 m, +Y 위, +Z 앞, +X가 캐릭터의 왼쪽. 기준 자세의 뼈 회전은 모두 0.
- 뼈 이름: `Hips Spine Spine1 Chest Neck Head`, 좌우(`L`/`R`)로 `Clav UpArm ForeArm Twist Hand Thigh Shin Foot Toe`, 손가락 `F1~F5` × 마디 `1~3`, 보조 뼈 `Pauld Elbow Knee`.
- 재질 이름: `skin eye brow lash steel mail gambeson wool leather linen brass wood plume`. `gambeson`과 `plume`에 진영 색이 들어간다.
- 새 모델은 `public/models`에 넣고 `src/data.ts`의 `ARMOR.*.model`을 바꾼다.

## 동작 목록

모션 캡처가 아니라 `src/fighter.ts`의 핵심 자세와 `src/rig.ts`의 역운동학으로 계산한다.
겨눔, 걷기, 달리기, 질주, 제자리 디딤, 회피, 오른쪽·왼쪽·내려 베기, 찌르기(각각 준비·타격·회수, 강공격), 막기, 쳐내기 당함, 방향별 피격 반동. 사망은 래그돌(Rapier).

## 다시 만들기

`tools/env.sh`의 경로를 자기 환경에 맞춘 뒤 `build_characters.py public/models`, `build_textures.py public/textures`, `build_world_textures.py public/textures`, `crop_skin.py <ara3d-data 에셋 폴더>`를 실행한다. Python 패키지 `bpy numpy pillow`가 필요하다.
