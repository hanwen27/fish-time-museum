/* Standalone DOM renderer. Embedded verbatim by the web UI build. */
function presetTile(preset) {
  const img=document.createElement('span')
  img.className='ftm-tile ftm-tile-'+preset.kind
  img.dataset.art=preset.id
  const columns=preset.kind==='scene'?3:4
  const step=100/(columns-1)
  img.style.backgroundPosition=(preset.slot%columns*step)+'% '+(Math.floor(preset.slot/columns)*step)+'%'
  img.setAttribute('aria-hidden','true')
  return img
}
function renderMemento(page) {
  'use strict';
  const data = page && typeof page === 'object' ? page : {};
  const formats = ['photo', 'letter', 'ticket', 'chat', 'collage', 'illustration'];
  const accents = ['honey', 'rose', 'sage', 'dusk'];
  const fullScene=presetById(data.chosenArt)?.kind==='scene'&&['letter','chat','ticket','collage'].includes(data.format)
  const format = !fullScene&&formats.includes(data.format) ? data.format : 'illustration';
  const accent = accents.includes(data.accent) ? data.accent : 'honey';
  function text(value, limit) {
    if (typeof value !== 'string') return '';
    const chars = Array.from(value.slice(0, 4096).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim());
    return chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : chars.join('');
  }
  function el(name, className, value) {
    const node = document.createElement(name);
    node.className = 'fm-art-' + className;
    if (value) node.textContent = value;
    return node;
  }
  function span(className, value, parent) {
    const node = el('span', className, value);
    if (parent) parent.appendChild(node);
    return node;
  }
  const preset = presetById(data.chosenArt) || presetById(data.autoArt) || presetById(selectPreset(data))
  function drawing(parent) {
    const backdrop=span('backdrop','',parent)
    backdrop.append(presetTile(preset))
    return backdrop
  }
  function seal(parent, className) {
    const stamp = span('stamp fm-art-' + className, '', parent)
    const holder = span('stamp-drawing', '', stamp)
    drawing(holder)
    span('stamp-word', '鱼鱼邮局', stamp)
    return stamp
  }
  function tape(parent, variant) { return span('tape fm-art-tape-' + variant, '', parent); }
  function heading(parent, className) { span(className || 'title', title, parent); }
  const title = text(data.title, 64) || '把这一刻，轻轻收藏';
  const caption = text(data.caption, 120) || '一尾小鱼，一小段舍不得忘记的时光。';
  const pet = text(data.petName, 20) || '小鱼';
  const serial = text(data.serial, 12) || '001';
  const date = typeof data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date.replace(/-/g, '.') : '日期未记';
  const messages = (Array.isArray(data.messages) ? data.messages : []).slice(0, 30).filter(function (message) {
    return message && (message.role === 'user' || message.role === 'pet') && typeof message.text === 'string' && message.text.trim();
  }).slice(0, 3).map(function (message) { return { role: ['event','touch','figure','artwork'].includes(message.kind)?'event':message.role, text: text(message.text, 110) }; });
  const excerpt = messages.find(function (message) { return message.role === 'pet'; }) || messages[0];
  const names = { photo: '原图拍立得', letter: '手写信笺', ticket: '纪念票根', chat: '聊天气泡剪贴簿', collage: '手绘拼贴', illustration: '专属插画' };
  const root = el('span', 'root fm-art-' + format + ' fm-art-accent-' + accent);
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', names[format] + '：' + title + '。' + caption + '。' + pet + '，' + date + '，馆藏 ' + serial + (messages.length ? '。原话：' + messages.map(function (message) { return (message.role === 'pet' ? pet : '我') + '说：' + message.text; }).join('；') : ''));
  const stage = span('stage', '', root);
  stage.setAttribute('aria-hidden', 'true');
  if (format === 'photo') {
    const frame = span('polaroid', '', stage);
    const window = span('photo-window', '', frame);
    drawing(window);
    heading(frame, 'photo-title');
    tape(frame, 'sage');
    span('photo-caption', caption, stage);
  } else if (format === 'letter') {
    const sheet = span('letter-sheet', '', stage);
    span('eyebrow', '一封被时光留下的信', sheet);
    heading(sheet);
    span('salutation', '亲爱的你：', sheet);
    span('letter-body', excerpt?.role==='event'?excerpt.text:excerpt ? '「' + excerpt.text + '」' : caption, sheet);
    span('signature', '—— ' + (excerpt?.role==='event'?'当时的记录':excerpt && excerpt.role === 'user' ? '我' : pet), sheet);
    seal(stage, 'letter-stamp');
    tape(sheet, 'rose');
    span('postmark', 'TIME POST · ' + date, stage);
  } else if (format === 'ticket') {
    const ticket = span('ticket-card', '', stage);
    const main = span('ticket-main', '', ticket);
    span('eyebrow', '鱼鱼时光馆 / MEMORY EXPRESS', main);
    heading(main);
    const scene = span('ticket-scene', '', main);
    drawing(scene);
    span('ticket-caption', excerpt ? excerpt.text : caption, main);
    const stub = span('ticket-stub', '', ticket);
    span('ticket-symbol', '↗', stub);
    span('ticket-admit', '时光单程', stub);
    span('ticket-seat', '珍藏席', stub);
    span('ticket-number', 'N° ' + serial, stub);
    span('barcode', '', stub);
    span('ticket-forever', '永不失效', stub);
    tape(stage, 'gold');
  } else if (format === 'chat') {
    const sheet = span('chat-sheet', '', stage);
    span('eyebrow', '对话标本 / WORDS WE KEEP', sheet);
    heading(sheet);
    const thread = span('thread', '', sheet);
    if (messages.length) {
      messages.forEach(function (message) {
        const bubble = span('bubble fm-art-bubble-' + message.role, '', thread);
        span('speaker', message.role==='event'?'互动记录':message.role === 'pet' ? pet : '我', bubble);
        span('bubble-text', message.text, bubble);
      });
    } else {
      span('chat-empty', caption, thread);
      span('chat-empty-note', '留白，也是一种陪伴。', thread);
    }
    seal(stage, 'chat-stamp');
    tape(sheet, 'sage');
  } else if (format === 'collage') {
    const cutout = span('collage-picture', '', stage);
    drawing(cutout);
    tape(cutout, 'rose');
    const scrap = span('collage-note', '', stage);
    span('eyebrow', '拾光 / FOUND MOMENT', scrap);
    heading(scrap);
    span('collage-caption', caption, scrap);
    const tag = span('collage-tag', '', stage);
    span('tag-hole', '', tag);
    span('tag-text', excerpt?.role==='event'?text(excerpt.text,42):excerpt ? '「' + text(excerpt.text, 42) + '」' : '与 ' + pet + ' 的小小日常', tag);
    span('collage-number', '收藏编号 / ' + serial, stage);
  } else {
    const panel = span('illustration-panel', '', stage);
    drawing(panel);
    span('illustration-kicker', pet + ' 的私藏画页', panel);
    const legend = span('illustration-legend', '', stage);
    heading(legend);
    span('illustration-caption', excerpt?.role==='event'?text(excerpt.text,54):excerpt ? '「' + text(excerpt.text, 54) + '」' : caption, legend);
  }
  const footer = span('footer', '', root);
  span('edition', 'FISH ARCHIVE / ' + serial, footer);
  span('date', date, footer);
  return root;
}
