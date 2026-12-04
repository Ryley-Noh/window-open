// js/util/limit.js — 동시 실행 수 제한기 (DOM·네트워크 없음, node 테스트: tests/unit/vworld.test.mjs)
// F-27 브이월드 조회(PRD v0.8.4 10.2.8)가 쓴다. 동시 요청 수는 data/complexes.json params.concurrency(카드: 4개)

// n개까지만 동시에 실행한다. run(fn)은 fn()의 결과(Promise)를 그대로 돌려준다. fn이 실패해도 다음 작업은 계속한다
export function createLimiter(n) {
  if (!(Number.isInteger(n) && n > 0)) throw new TypeError('createLimiter: n은 1 이상 정수');
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= n || !queue.length) return;
    active += 1;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => { active -= 1; next(); });
  };
  return (fn) => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); });
}
