// API 키 자리표시자. 이 파일을 js/config.js로 복사해서 실제 키를 넣는다.
// js/config.js는 .gitignore에 있어 커밋되지 않는다.
export const CONFIG = {
  DATA_GO_KR_KEY: '여기에_data.go.kr_인증키(Decoding)',
  GEMINI_KEY: '여기에_Google_AI_Studio_키',
  // (조건부) 빌드 도구 전용. 앱 런타임에서는 쓰지 않는다 (PRD 10.2.8)
  VWORLD_KEY: '',
  // Cloudflare Worker 프록시를 쓰면 여기만 바꾼다 (PRD 12.3)
  BASE_URL: 'https://apis.data.go.kr',
};
