import { loadConfig } from './config/env.js';
import { createApp } from './app.js';
const config=loadConfig();const server=createApp({config}).listen(config.port,config.host,()=>{
  console.log(`Mysunebook backend listening on ${config.host}:${config.port}`);
  if(!config.apiKey)console.warn('GEMINI_API_KEY 미설정: /health는 응답하며 생성 요청은 503으로 안내합니다.');
});server.requestTimeout=config.timeoutMs+10000;
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
