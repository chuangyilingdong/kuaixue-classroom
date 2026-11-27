import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { requireVibeOrigin } from './src/services/vibeOrigin.js';

export default defineConfig(({mode}) => {
  const env = {...loadEnv(mode,process.cwd(),'VITE_KUAIXUE_'),...process.env};
  const integrated = env.VITE_KUAIXUE_COURSE_SERVICE === '1';
  if (mode === 'official' && !integrated) throw Error('正式包必须启用课程服务');
  if (integrated && !/^https:\/\//.test(env.VITE_KUAIXUE_API_BASE_URL || '')) throw Error('联网桌面构建需要 HTTPS 课程服务地址');
  const vibeOrigin = integrated ? requireVibeOrigin(env.VITE_KUAIXUE_VIBE_ORIGIN, new URL(env.VITE_KUAIXUE_API_BASE_URL).origin) : undefined;
  if (mode === 'official' && vibeOrigin !== 'https://kuaixue-vibe.aicyld.com.cn') throw Error('VITE_KUAIXUE_VIBE_ORIGIN 与正式 VibeCoding 工作区不符');
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https: http://127.0.0.1:* http://localhost:*",
    "font-src 'self' data:",
    "connect-src 'self'" + (integrated ? ` ${new URL(env.VITE_KUAIXUE_API_BASE_URL).origin} ${vibeOrigin}` : '') + ' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*',
    "frame-src 'self' https: http://127.0.0.1:* http://localhost:*",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const securityMeta = mode === 'development' ? [] : [
    {tag:'meta',attrs:{'http-equiv':'Content-Security-Policy',content:csp},injectTo:'head-prepend'},
    {tag:'meta',attrs:{name:'referrer',content:'no-referrer'},injectTo:'head-prepend'},
  ];
  return {base:'./',plugins:[react(),{name:'desktop-security-meta',transformIndexHtml(){return securityMeta;}},{name:'desktop-service-config', generateBundle() {
    this.emitFile({type:'asset',fileName:'desktop-service.json',source:JSON.stringify(integrated ? {
      integrated:true,apiOrigin:new URL(env.VITE_KUAIXUE_API_BASE_URL).origin,vibeOrigin,
      authorizeUrl:env.VITE_KUAIXUE_AUTHORIZE_URL,clientId:env.VITE_KUAIXUE_CLIENT_ID,
      update:{channel:env.KUAIXUE_UPDATE_CHANNEL||'stable',rolloutPercent:env.KUAIXUE_UPDATE_ROLLOUT_PERCENT||'100',
        minimumVersion:env.KUAIXUE_UPDATE_MIN_VERSION||'',disabled:env.KUAIXUE_UPDATE_DISABLED||'0',
        allowDowngrade:env.KUAIXUE_UPDATE_ALLOW_DOWNGRADE||'0',url:env.KUAIXUE_UPDATE_URL||''},
    } : {integrated:false,update:{channel:env.KUAIXUE_UPDATE_CHANNEL||'stable',rolloutPercent:env.KUAIXUE_UPDATE_ROLLOUT_PERCENT||'100',
      minimumVersion:env.KUAIXUE_UPDATE_MIN_VERSION||'',disabled:env.KUAIXUE_UPDATE_DISABLED||'0',
      allowDowngrade:env.KUAIXUE_UPDATE_ALLOW_DOWNGRADE||'0',url:env.KUAIXUE_UPDATE_URL||''}})});
  }}],clearScreen:false,server:{strictPort:true,watch:{ignored:['**/release/**','**/_qa_render/**']}}};
});
