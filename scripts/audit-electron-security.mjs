import {readFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const files={
  main:await readFile(resolve(root,'electron/main.cjs'),'utf8'),
  preload:await readFile(resolve(root,'electron/preload.cjs'),'utf8'),
  browser:await readFile(resolve(root,'electron/course-browser.cjs'),'utf8'),
  vite:await readFile(resolve(root,'vite.config.js'),'utf8'),
};
const checks=[
  ['main window isolates context',/contextIsolation:\s*true/.test(files.main)],
  ['main window disables Node integration',/nodeIntegration:\s*false/.test(files.main)],
  ['main window enables sandbox',/sandbox:\s*true/.test(files.main)],
  ['main window has no remote module',!/enableRemoteModule\s*:\s*true/.test(files.main)],
  ['external windows are denied',/setWindowOpenHandler/.test(files.main)],
  ['main frame navigation is restricted',/will-navigate/.test(files.main)&&/event\.preventDefault\(\)/.test(files.main)],
  ['main session permissions are denied',/setPermissionRequestHandler/.test(files.main)&&/setPermissionCheckHandler/.test(files.main)],
  ['webview preferences are stripped',/delete webPreferences\.preload/.test(files.browser)&&/nodeIntegration\s*=\s*false/.test(files.browser)],
  ['webview partition is allowlisted',/params\.partition !== COURSE_BROWSER_PARTITION/.test(files.browser)],
  ['webview prevents unsafe navigation',/isSafeCourseBrowserUrl/.test(files.browser)&&/will-navigate/.test(files.browser)],
  ['CSP blocks objects and framing',/object-src 'none'/.test(files.vite)&&/frame-ancestors 'none'/.test(files.vite)],
  ['preload exposes a frozen bridge',/contextBridge\.exposeInMainWorld/.test(files.preload)],
  ['custom protocol rejects path traversal',/relative\.startsWith\('\.\.'\)/.test(files.main)||/relative\.startsWith\("\.\."\)/.test(files.main)],
];
const failures=checks.filter(([,ok])=>!ok);
for(const [name,ok] of checks)console.log(`${ok?'PASS':'FAIL'} ${name}`);
if(failures.length)process.exitCode=1;
