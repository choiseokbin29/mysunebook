import { z } from 'zod';
import { AppError } from '../errors.js';
export function canonicalYoutubeUrl(value) {
  let url; try { url = new URL(value); } catch { throw new Error('유튜브 URL 형식이 아닙니다.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error('HTTPS 공개 유튜브 영상 URL을 입력하세요.');
  const host = url.hostname.toLowerCase(); let id;
  if (host === 'youtu.be') { const parts = url.pathname.split('/').filter(Boolean); if (parts.length === 1) id = parts[0]; }
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
    if (url.pathname === '/watch' && url.searchParams.getAll('v').length === 1) id = url.searchParams.get('v');
    else { const m = url.pathname.match(/^\/(shorts|live|embed)\/([a-zA-Z0-9_-]{11})\/?$/); id = m?.[2]; }
  }
  if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) throw new Error('재생목록·채널 주소가 아닌 영상 URL 하나를 입력하세요.');
  return `https://www.youtube.com/watch?v=${id}`;
}
export const presetSchema = z.object({
  protagonist_name: z.string().trim().min(1).max(100),
  personality: z.string().trim().min(1).max(2000),
  background: z.string().trim().min(1).max(10000),
  writing_style: z.string().trim().min(1).max(2000),
  characters: z.array(z.object({ speaker: z.string().regex(/^character_[1-9]\d?$/), name: z.string().trim().min(1).max(100), personality: z.string().trim().max(2000).default('') }).strict()).max(20).default([]),
}).strict().superRefine((p,ctx)=>{ if(new Set(p.characters.map(c=>c.speaker)).size!==p.characters.length)ctx.addIssue({code:'custom',message:'등장인물 speaker ID는 중복될 수 없습니다.'}); });
export const requestSchema = z.object({
  youtube_url: z.string().trim().max(2048).transform((s,ctx)=>{try{return canonicalYoutubeUrl(s)}catch(e){ctx.addIssue({code:'custom',message:e.message});return z.NEVER}}),
  preset: presetSchema,
  previous_summary: z.string().trim().max(10000).default(''),
  model: z.string().regex(/^gemini-[a-z0-9.-]+$/).optional(),
}).strict();
export const episodeSchema = z.object({
  episode_title: z.string().trim().min(1).max(200),
  summary_for_next: z.string().trim().min(1).max(2000),
  ebook_markdown: z.string().trim().min(1).max(20000),
  tts_script: z.array(z.object({ speaker: z.string().regex(/^(narrator|character_[1-9]\d?)$/), text: z.string().trim().min(1).max(5000) }).strict()).min(1).max(500),
}).strict();
export function episodeJsonSchema(preset) {
  const speakers = ['narrator', ...preset.characters.map(c=>c.speaker)];
  if(!speakers.includes('character_1'))speakers.push('character_1');
  return { type:'object', additionalProperties:false, required:['episode_title','summary_for_next','ebook_markdown','tts_script'], properties:{
    episode_title:{type:'string',description:'이번 회차 제목',minLength:1,maxLength:200},
    summary_for_next:{type:'string',description:'다음 회차 연결용 한국어 요약. 정확히 3문장, 문장당 한 줄.'},
    ebook_markdown:{type:'string',description:'제목·해설 제외 완성 소설 본문. 공백 포함 4000~5000자. Markdown 문단 형식이며 머리말·목록·코드·강조 마크업은 사용하지 않음.',minLength:4000,maxLength:5000},
    tts_script:{type:'array',minItems:1,items:{type:'object',additionalProperties:false,required:['speaker','text'],properties:{speaker:{type:'string',enum:speakers},text:{type:'string',minLength:1,description:'본문을 순서대로 빠짐없이 분할한 낭독 구간. 대사의 따옴표도 본문과 동일하게 보존.'}}}},
  }};
}
export const codepointLength=s=>Array.from(s).length;
const normalized=s=>s.normalize('NFC').replace(/\s+/gu,'');
export function validateEpisode(data,preset){
  const parsed=episodeSchema.safeParse(data);
  if(!parsed.success)throw new AppError(502,'INVALID_GENERATION','생성 JSON 형식이 올바르지 않습니다.',parsed.error.issues.map(i=>({path:i.path.join('.'),message:i.message})));
  const p=parsed.data,issues=[];const count=codepointLength(p.ebook_markdown);
  if(count<4000||count>5000)issues.push(`본문은 공백 포함 4000~5000자여야 합니다. 현재 ${count}자입니다.`);
  const sentences=[...new Intl.Segmenter('ko',{granularity:'sentence'}).segment(p.summary_for_next)].map(x=>x.segment.trim()).filter(Boolean);
  if(sentences.length!==3)issues.push(`연동 요약은 정확히 3문장이어야 합니다. 현재 ${sentences.length}문장입니다.`);
  const allowed=new Set(['narrator','character_1',...preset.characters.map(c=>c.speaker)]);
  if(p.tts_script.some(s=>!allowed.has(s.speaker)))issues.push('tts_script에 프리셋에 없는 speaker가 있습니다.');
  if(normalized(p.ebook_markdown)!==normalized(p.tts_script.map(s=>s.text).join('\n\n')))issues.push('ebook_markdown과 tts_script의 내용·순서가 일치하지 않습니다.');
  if(/(^|\n)\s*(#{1,6}\s|```|[-*]\s)/u.test(p.ebook_markdown))issues.push('본문은 문단형 Markdown만 허용합니다. 제목·목록·코드 표시는 제외하세요.');
  if(issues.length)throw new AppError(502,'INVALID_GENERATION','생성 원고 검증에 실패했습니다.',issues);
  return p;
}
