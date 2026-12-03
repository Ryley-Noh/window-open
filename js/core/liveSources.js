// js/core/liveSources.js — 실시간 자료 4종의 성공/실패 → 판정 여부·W-0·자료별 출처·배지 (순수 함수, F-LIVE)
// PRD 13장(한 API가 실패해도 나머지는 계속), 8.4.1 W-0(측정소 확인 불가). 규칙은 F-LIVE 카드 2단계 4:
//  - 바람 실패: 스냅샷 바람은 "지금"이 아니므로 판정하지 않는다
//  - 측정소 실패: 오래된 등급을 지금 등급처럼 보이지 않게 스냅샷으로 대체하지 않고 W-0
//  - 굴뚝 실패: 저장 자료로 대체하고 배지에 저장 시각을 적는다(저장 자료도 없으면 none)
//  - 하늘상태 실패: 대체하지 않고 none → sky null → v0.4 폴백 φ (PRD 6장·10.3.1·13장, 12/03 사람 결정 — reviewer R1)

const ORDER = ['tms', 'ncst', 'air', 'fcst'];
const SNAPSHOT_OK = new Set(['tms']); // 저장 자료로 대체해도 되는 자료

// live: { tms|ncst|air|fcst: { ok, time } }, snapshot: { tms } = 저장 자료 기준 시각(없으면 null). 다른 키는 쓰지 않는다
// → { judge, station: 'live'|'unavailable', use: { [source]: 'live'|'snapshot'|'none' }, badges: [{ source, kind, time }] }
export function decideLiveSources({ live, snapshot = {} }) {
  const use = {};
  const badges = [];
  for (const source of ORDER) {
    const r = live?.[source];
    let kind = 'none';
    let time = null;
    if (r?.ok) {
      kind = 'live';
      time = r.time ?? null;
    } else if (SNAPSHOT_OK.has(source) && snapshot[source] != null) {
      kind = 'snapshot';
      time = snapshot[source];
    }
    use[source] = kind;
    badges.push({ source, kind, time });
  }
  return {
    judge: use.ncst === 'live',
    station: use.air === 'live' ? 'live' : 'unavailable',
    use,
    badges,
  };
}
