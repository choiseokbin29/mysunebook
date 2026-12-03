import {loadConfig} from './config/env.js';
import {createGeminiService} from './services/gemini.js';
try{console.log(JSON.stringify(await createGeminiService(loadConfig()).models(),null,2))}catch(e){console.error(`${e.code||'CONFIG_ERROR'}: ${e.message}`);process.exitCode=1}
