import { timingSafeEqual } from 'node:crypto';
import { AppError } from '../errors.js';
export function accessGuard(config){return(req,res,next)=>{
  if(!config.accessToken)return next();
  const auth=req.get('authorization')||'',actual=Buffer.from(auth),expected=Buffer.from(`Bearer ${config.accessToken}`);
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return next(new AppError(401,'UNAUTHORIZED','백엔드 접근 토큰이 필요합니다.'));
  next();
};}
export function generationGuard(config){let active=0,started=Date.now(),count=0;return(req,res,next)=>{
  const now=Date.now();if(now-started>=60000){started=now;count=0;}
  if(active>=config.maxConcurrent||count>=config.perMinute){res.set('Retry-After','60');return next(new AppError(429,'SERVER_BUSY','동시 생성 또는 분당 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.'));}
  count++;active++;let released=false;const release=()=>{if(!released){active--;released=true}};res.once('finish',release);res.once('close',release);next();
};}
