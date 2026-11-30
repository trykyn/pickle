# ☀️ 오늘의 브리핑 — `briefing.json`

대시보드 맨 위의 **"오늘의 브리핑"** 카드는 저장소 루트의 `briefing.json`을 읽어 그립니다.

- `data.json`(항목 목록)과 **같은 비밀번호에서 파생된 같은 AES-GCM 키**로 잠근 파일입니다.
  잠금을 풀기 전에는 브리핑 내용이 화면에도, HTML에도, 저장소에도 평문으로 남지 않습니다.
- `briefing.json`이 없거나 열리지 않으면 카드는 조용히 나타나지 않습니다(오류 없음).

## 평문 형식 (저장소에 올리지 않음)

```json
{
  "day": "2026-11-30",
  "updated": "06:00 브리핑",
  "weather": { "emoji": "🌨️", "min": -2, "max": 3, "text": "눈·이슬비", "alert": "오전 10시까지 블랙아이스 경보" },
  "schedule": [
    { "time": "16:45", "title": "다빈 수영 (Davin Schwimmkurs)", "note": "~17:45" }
  ],
  "pickle": ["피클이 처리·확인한 것"],
  "you": ["은진 님이 확인하거나 결정할 것"],
  "notes": [{ "text": "참고 소식", "note": "출처·부가 설명" }]
}
```

- `schedule` / `pickle` / `you` / `notes`는 문자열 배열이어도 되고, 위처럼 객체 배열이어도 됩니다.
- 비어 있는 블록은 화면에 나오지 않습니다.
- `day`는 `YYYY-MM-DD`, `updated`는 카드 오른쪽 위에 그대로 표시되는 짧은 문구입니다.

## 갱신 방법 (매일 아침 6시 루틴)

1. `https://trykyn.github.io/pickle/`을 열고 잠금을 풉니다. (비밀번호는 vault의 `trykyn.github.io` 로그인)
2. 주소 끝에 `#write`를 붙이면 관리용 **"오늘의 브리핑 편집"** 상자가 나타납니다.
   (이미 풀린 상태라면 `https://trykyn.github.io/pickle/#write`)
3. 새 브리핑 JSON을 첫 번째 상자에 넣고 **암호화**를 누릅니다.
4. 두 번째 상자에 나온 한 줄(JSON)을 이 파일 `briefing.json`에 그대로 덮어씁니다.
5. 커밋·푸시 → 1분 안에 GitHub Pages에 반영됩니다.

`#write` 상자에서 만들어진 암호문은 `data.json`과 같은 키로 열립니다.
비밀번호를 바꾸려고 `data.json`을 다시 빌드했다면(새 salt) `briefing.json`도 새로 만들어야 합니다.
