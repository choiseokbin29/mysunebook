import express from 'express';
import { randomUUID } from 'node:crypto';
import { requestSchema } from './schemas/episode.js';
import { AppError } from './errors.js';
import { createGeminiService } from './services/gemini.js';
import { accessGuard,generationGuard } from './middleware/access.js';
export function createApp({config,service=createGeminiService(config)}={}){
  const app=express();app.disable('x-powered-by');app.set('trust proxy',false);
  app.use((req,res,next)=>{req.requestId=randomUUID();res.set({'X-Request-Id':req.requestId,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});next()});
  app.use(express.json({limit:'128kb',strict:true}));
  app.get('/health',(_req,res)=>res.json({service:'mysunebook-video-backend',ready:Boolean(config.apiKey),default_model:config.defaultModel}));
  app.use('/api',accessGuard(config));
  app.get('/api/models',async(_req,res,next)=>{try{res.json(await service.models())}catch(e){next(e)}});
  app.post('/api/episodes/adapt', (req,res,next)=>{
    const parsed=requestSchema.safeParse(req.body);
    if(!parsed.success)return next(new AppError(400,'INVALID_REQUEST','입력값을 확인하세요.',parsed.error.issues.map(i=>({path:i.path.join('.'),message:i.message}))));
    if(parsed.data.model&&!config.allowedModels.includes(parsed.data.model))return next(new AppError(400,'MODEL_NOT_ALLOWED','허용되지 않은 모델입니다.',{allowed_models:config.allowedModels}));
    req.adaptationInput=parsed.data;next();
  },generationGuard(config),async(req,res,next)=>{
    const controller=new AbortController();const abort=()=>{if(!res.writableEnded)controller.abort()};req.once('aborted',abort);res.once('close',abort);
    try{
      const {result,metadata}=await service.adapt(req.adaptationInput,{signal:controller.signal});
      if(!res.destroyed)res.set({'X-Gemini-Model':metadata.model,'X-Manuscript-Characters':String(metadata.characters),'X-Generation-Attempts':String(metadata.generationAttempts)}).json(result);
    }catch(error){next(error)}finally{req.off('aborted',abort);res.off('close',abort)}
  });
  app.use((_req,_res,next)=>next(new AppError(404,'NOT_FOUND','API 경로를 확인하세요.')));
  app.use((error,req,res,_next)=>{
    if(res.headersSent||res.destroyed)return;
    let e=error;
    if(error.type==='entity.too.large')e=new AppError(413,'BODY_TOO_LARGE','요청 본문은 128KB 이하여야 합니다.');
    else if(error instanceof SyntaxError&&'body'in error)e=new AppError(400,'INVALID_JSON','요청 JSON 형식이 올바르지 않습니다.');
    if(!(e instanceof AppError))e=new AppError(500,'INTERNAL_ERROR','서버 처리 중 오류가 발생했습니다.');
    // Never return provider error text, API keys, prompts, videos or manuscript content.
    res.status(e.status).json({error:{code:e.code,message:e.message,request_id:req.requestId,...(e.details?{details:e.details}:{})}});
  });return app;
}
