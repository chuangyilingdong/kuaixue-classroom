function writeClipboardText(clipboard, text) {
  if (!clipboard || typeof clipboard.writeText !== 'function') throw Error('系统剪贴板不可用');
  if (typeof text !== 'string' || !text.length || text.length > 1_000_000) throw Error('剪贴板文本无效');
  clipboard.writeText(text);
  return true;
}

module.exports = {writeClipboardText};
