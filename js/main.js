// js/main.js — 화면 전환과 조립 (PRD 9.1 S1 → S3, 9.3 흐름)
// F-UI: 예시 버튼 → 저장 데이터(data/fallback/demo-*.json)를 읽어 뷰 모델을 만들고 ui/*에 넘긴다.
// 판정은 하지 않는다. 데모에 든 판정 결과(등급·reasonKey·측정소·경보)로 창문 안내 문구만 고른다(F-08 결정 C).
// core·api가 끝나면 같은 모양의 뷰 모델을 여기서 계산해 넘긴다(화면 코드는 그대로).
import { getJSON } from './util/http.js';
import { decideWindowAdvice } from './core/grade.js';
import { fillTemplate, renderAdviceCard, renderStationCard, renderEvidence, renderSourceBadge } from './ui/cards.js';
import { renderMap } from './ui/map.js';

const DEMOS = {
  w4: 'data/fallback/demo-w4.json',
  w0: 'data/fallback/demo-w0.json',
  high: 'data/fallback/demo-high.json',
};

const $ = (id) => document.getElementById(id);
let rulesPromise = null;
let requestSeq = 0; // 마지막으로 누른 예시만 그린다(늦게 온 이전 응답이 덮어쓰지 않게, PRD 13장 한 번만 확정)

// PRD 8.4 문구는 config/rules.json 한 곳에서 받는다. 한 번만 읽는다
function loadRules() {
  rulesPromise ??= getJSON('config/rules.json');
  return rulesPromise;
}

// F-08 결정 C — W-1 이유 문구 템플릿(w1ReasonMeasured·w1ReasonAlert)을 채우는 함수를 text에 넣어 넘긴다
function makeW1Reason(text, station) {
  return (badItem, alert) => {
    if (badItem) {
      const [key, level] = badItem;
      return fillTemplate(text.w1ReasonMeasured, {
        station: station?.name ?? '', item: text.itemNames[key] ?? key, level,
      });
    }
    return fillTemplate(text.w1ReasonAlert, { alertName: alert?.name ?? '' });
  };
}

// PRD 8.4.1 — decideWindowAdvice 결과를 받아 자리 표시자({radius})만 채운다. 문구·조건은 바꾸지 않는다
function buildAdvice(demo, text) {
  const raw = decideWindowAdvice({
    grade: demo.grade,
    reasonKey: demo.reasonKey,
    station: demo.station,
    alert: demo.alert,
    text: { ...text, w1Reason: makeW1Reason(text, demo.station) },
  });
  const vars = { radius: demo.radius_km };
  return { ...raw, headline: fillTemplate(raw.headline, vars), sub: raw.sub.map((s) => fillTemplate(s, vars)) };
}

// 저장 데이터 → 뷰 모델 (F-UI 카드의 모양). 데모 전용 키(reasonKey·alert)는 advice를 만든 뒤에도 그대로 둔다
function toViewModel(demo, text) {
  const { $comment, ...rest } = demo;
  return { ...rest, advice: buildAdvice(demo, text) };
}

function setStatus(msg) {
  $('status').textContent = msg;
}

// PRD 9.3 S1 → S3. 실패하면 결과 영역에 알리고 다른 예시는 계속 누를 수 있게 둔다
async function showDemo(key, button) {
  const seq = ++requestSeq;
  const isCurrent = () => seq === requestSeq;
  setStatus('저장된 데이터를 불러오는 중이에요…');
  document.querySelectorAll('[data-demo]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  const [rulesRes, demoRes] = await Promise.allSettled([loadRules(), getJSON(DEMOS[key])]);
  if (!isCurrent()) return;
  if (rulesRes.status !== 'fulfilled' || demoRes.status !== 'fulfilled') {
    setStatus('데이터를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    console.error(rulesRes.reason ?? demoRes.reason);
    return;
  }
  const text = rulesRes.value.text;
  const vm = toViewModel(demoRes.value, text);

  $('result').hidden = false;
  renderSourceBadge($('source-badge'), vm);
  renderAdviceCard($('advice-card'), vm, text);
  renderStationCard($('station-card'), vm, text);
  renderEvidence($('evidence'), vm, text);
  renderMap($('map'), $('map-legend'), vm, text, isCurrent);
  setStatus(`${vm.home.label} 결과를 표시했어요.`);
  $('result').scrollIntoView({ block: 'start' });
}

document.querySelectorAll('[data-demo]').forEach((btn) => {
  btn.addEventListener('click', () => showDemo(btn.dataset.demo, btn));
});
