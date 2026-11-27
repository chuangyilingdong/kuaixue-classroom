const path = require('node:path');
const fsp = require('node:fs/promises');

const MAX_DRAFTS = 20;
const MAX_DRAFT_BYTES = 24 * 1024 * 1024;

function text(value, max = 240) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function identifier(value, max = 120) {
  const result = text(value, max);
  return /^[A-Za-z0-9._:-]+$/.test(result) ? result : '';
}

function normalizeDraft(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('恢复草稿格式无效');
  const mode = input.mode === 'CANVAS' || input.mode === 'VIBECODING' ? input.mode : '';
  const runId = identifier(input.runId, 80);
  const courseId = text(input.courseId, 160);
  const versionId = text(input.versionId, 160);
  if (!mode || !runId || !courseId || !versionId) throw Error('恢复草稿缺少课程或工作区信息');
  let work = null;
  if (mode === 'CANVAS') {
    if (!input.work || !Array.isArray(input.work.nodes) || !Array.isArray(input.work.edges)) {
      throw Error('画布恢复草稿格式无效');
    }
    work = input.work;
  }
  const draft = {
    runId,
    courseId,
    versionId,
    mode,
    title: text(input.title, 180) || '未命名课程',
    userId: text(input.userId, 160),
    work,
    directory: mode === 'VIBECODING' ? text(input.directory, 4096) : '',
    capturedAt: new Date().toISOString(),
  };
  const serialized = JSON.stringify(draft);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_DRAFT_BYTES) throw Error('恢复草稿超出大小限制');
  return draft;
}

function createRecoveryStore(userDataRoot) {
  const file = path.join(userDataRoot, 'recovery-drafts.json');
  let queue = Promise.resolve();

  async function readAll() {
    try {
      const value = JSON.parse(await fsp.readFile(file, 'utf8'));
      if (!Array.isArray(value)) return [];
      return value.filter(item => item && typeof item === 'object' &&
        typeof item.runId === 'string' && typeof item.mode === 'string').slice(-MAX_DRAFTS);
    } catch (error) {
      if (error?.code === 'ENOENT' || error instanceof SyntaxError) return [];
      throw error;
    }
  }

  async function writeAll(items) {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const target = JSON.stringify(items.slice(-MAX_DRAFTS), null, 2) + '\n';
    const temporary = `${file}.${process.pid}.tmp`;
    await fsp.writeFile(temporary, target, { mode: 0o600 });
    await fsp.rm(file, { force: true });
    await fsp.rename(temporary, file);
  }

  function enqueue(operation) {
    const current = queue.then(operation, operation);
    queue = current.catch(() => {});
    return current;
  }

  function list() {
    return enqueue(readAll);
  }

  function save(input) {
    return enqueue(async () => {
      const draft = normalizeDraft(input);
      const items = await readAll();
      const next = items.filter(item => !(item.runId === draft.runId && item.mode === draft.mode));
      next.push(draft);
      await writeAll(next);
      return draft;
    });
  }

  function clear(runId, mode) {
    return enqueue(async () => {
      const id = identifier(runId, 80);
      if (!id) return false;
      const items = await readAll();
      const next = items.filter(item => !(item.runId === id && (!mode || item.mode === mode)));
      if (next.length === items.length) return false;
      await writeAll(next);
      return true;
    });
  }

  return { file, list, save, clear };
}

module.exports = { createRecoveryStore, normalizeDraft, MAX_DRAFT_BYTES };
