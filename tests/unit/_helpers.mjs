// 테스트 공통 도구
// 아직 만들지 않은 모듈·함수는 "건너뜀(skip)"으로 표시하고,
// 모듈은 있는데 문법 오류 등으로 못 읽으면 실패로 처리한다.

export async function load(relPath) {
  const url = new URL(`../../${relPath}`, import.meta.url);
  try {
    return { mod: await import(url.href), missing: false };
  } catch (e) {
    if (e && e.code === 'ERR_MODULE_NOT_FOUND' && String(e.message).includes(relPath.split('/').pop())) {
      return { mod: null, missing: true };
    }
    throw e; // 파일은 있는데 오류 → 숨기지 않는다
  }
}

// test(..., need(mod, 'fnName'), fn) 형태로 쓰면, 함수가 없을 때 이유와 함께 skip된다.
export function need(loaded, ...names) {
  if (loaded.missing) return { skip: '모듈 미구현' };
  const lacking = names.filter((n) => typeof loaded.mod[n] !== 'function');
  return lacking.length ? { skip: `미구현: ${lacking.join(', ')}` } : {};
}

// PRD 12.3 스케치 형태의 테스트용 설정 (실제 config/rules.json과 별개로 고정)
export const CFG_V06 = {
  sigmaYRatio: { A: 0.22, B: 0.16, C: 0.11, D: 0.08, E: 0.06, F: 0.04 },
  windUncertDeg: [
    { minWs: 3, deg: 28 },
    { minWs: 1, deg: 44 },
    { minWs: 0.5, deg: 59 },
  ],
  phiMin: 22.5,
};
