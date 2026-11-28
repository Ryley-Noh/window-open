// PRD 10.1, 8.3 (5) — TMS 측정값 파싱·P 계산 (T9, T24, T25)
// tmsParse.js의 함수 이름은 PRD에 정해져 있지 않다. fixture(tests/fixtures/tms_ulsan.sample.json)를
// 저장한 뒤 함수 이름을 정하고 아래 todo를 실제 테스트로 바꾼다.
import { test } from 'node:test';

const todo = (name) => test(name, { todo: 'tmsParse.js 함수 이름 확정 + fixture 저장 후 작성' }, () => {});

todo('측정값·기준값은 문자열 → parseFloat ("26.92" → 26.92)');
todo('T9 기준값 공란(null·0) 항목만 있는 배출구 → P 계산 제외, P=null');
todo('T24 배출구 N개 중 1개만 P=75%, 나머지 10% 미만 → 사업장 P=75 (max), 분포 "70% 이상 1/N"');
todo('T25 "측정자료확인중(가동중지)" 항목 → P 계산 제외·상태 보관, 전부 비숫자면 P=null');
todo('배출구 키 = fact_manage_nm + stack_code (사업장끼리 stack_code가 겹침)');
todo('사업장 측정 시각 = 배출구 mesure_dt 중 가장 최근, 배출구별 시각은 보관');
