// 只分析文本和发言顺序。图片引用仅用于相等比较。
const MAX_SPAN = 15 * 60_000;
const MAX_LINES = 10;
const command = /^(?:[!！/#＃.。]\S|https?:\/\/|\[(?:系统|命令|工具)|(?:请|麻烦)?(?:帮我|给我|帮忙)?(?:生成|画一|画个|画张|重画|生图|出图|发张|发一张|来张|来一张|翻译|总结|查询|搜索|执行|打开|关闭|重启|设置|切换|清空|删除|重置|测试|提醒我|定时|签到|撤回|播放|下载|发送图片|写一|写个|列出|调用)|(?:菜单|帮助|状态|天气|时间|ping|reset|help)$)/iu;
const filler = /^(?:哈|呵|嘿|嘻|啊|哦|噢|喔|嗯|唔|呃|哇|呀|啦|哎|诶|哼哼哈|好[的吧啊呀哒哦嘛]?|行吧?|对[啊呀的]?|是[的啊吗]?|可以|没事|知道了?|收到[啦了]?|明白了?|谢谢[啊啦]?|不客气|没问题|不错|还行|一般|在吗?|你好[呀啊]?|早[安呀啊]?|晚上好|晚安[啦呀]?|拜拜|再见|吃了吗|吃了|睡了|干嘛呢?|忙吗|[6wh]|ok|lol|笑死(?:我了|我|了)?|图片|表情|捂脸|笑哭)+$/iu;
const cues = {
  hurt: /委屈|忘了我|把我忘了|不理我|不陪我|不喜欢我|不要我|丢下我|不想理你|不理你|生气|伤心|吃醋|欺负|闹脾气|说话不算|凶我|冷落|哄我|失约|骗人|骗我|坏蛋|哼|赌气|炸毛|气死我|不许笑/,
  repair: /对不起|抱歉|错了|原谅|别气|不气|没有不|不是故意|哪有|怎么会|刚才|在忙|回来啦|补偿|哄哄|别哭|不敢了|不会了|下次一定|别难过/,
  feeling: /难[过受]|好累|很累|太累|有点累|累了|累坏|疲惫|压力|失眠|睡不着|焦虑|崩溃|害怕|很怕|担心|孤独|孤单|想哭|哭了|撑不住|撑不下去|坚持不下去|心情|低落|烦恼|好烦|迷茫|好想你|想你了|想念|想家|想聊|心事|不开心|不快乐|很开心|好开心|很重要|谢谢你|多亏你|幸好有你|有你真好|喜欢你|爱你|舍不得|很幸福|感动|安心|好多了|放心了|辛苦了|被骂|搞砸|失败了|没考好|好孤独/,
  care: /抱抱|抱住|拥抱|摸摸|陪[着陪]?你|陪[着陪]?我|一直在|我在呢|我在听|我会在|有我在|我一直都在|听你说|说说看|愿意听|慢慢[来说]|别怕|不怕|没关系|不要紧|心疼|不怪你|相信你|支持你|你可以的|辛苦啦|休息一下|别硬撑|别担心|别着急|你已经|别一个人|还有我|不走|不会离开|放心吧/,
  amused: /气笑|又气又笑|哭笑不得|又好气又好笑|好气又好笑|笑喷|笑出声|笑到|绷不住|被你逗|笑不活|笑疯|笑岔气|笑死我了.{2}|你可真行|你可真是|有你的|真有你的|太逗|好好笑|太好笑|什么鬼|太离谱|小坏蛋|小笨蛋|调皮|皮痒|欠揍|又捣乱|拿你没办法|被你打败/,
  action: /蹭|扑到|扑进|钻进|缩成|躲进|打滚|翻滚|撒娇|装死|装睡|歪头|摇尾巴|甩尾巴|叼[来着走]|偷偷|恶作剧|捣乱|搞怪|扮鬼脸|戳[戳了]|拍了拍|咬了|抢走|藏起来|递给|送给|画了|给你画|变成了|讲个笑话/,
  reaction: /好看|漂亮|可爱|好美|真美|太美|好棒|真棒|绝了|惊艳|太赞|太强|好厉害|真厉害|喜欢|好萌|太萌|好帅|好丑|好怪|好像|太像|不像|像我|像你|好有才|有创意|有意思|太酷|好暖|暖心|好甜|好乖|真乖|好家伙|好特别|谢谢你|太懂我|好感动|收藏|保存|存下|收下|当头像|当壁纸|这[张幅个是].{2,}(?:吗|吧|呀|谁|什么|怎么|耶|啊)|你画|画得|画的|配色|构图|细节|颜色|背景|表情包|怎么做到|你怎么|你居然|你竟然|被萌|太会了|好神奇/,
  milestone: /生日|纪念日|周年|毕业|上岸|录取|拿到.{0,6}(?:证|奖|offer)|通过了|成功了|终于.{1,12}了|约好了|一言为定|拉钩|说定了|记得我们|还记得那/iu,
  acknowledge: /恭喜|祝你|祝贺|庆祝|骄傲|当然记得|没忘|答应你|一定会|一起|我记得|记住了|太好了|做到了|我在|在呢|怎么啦|怎么了|叫我|叫你|名字|好听|就叫|来啦|来了|没想到|原来如此/,
};

export function ordinaryTask(text){return command.test(text)||filler.test(text.replace(/[^\p{L}\p{N}]/gu,''))}

function analyze(message, index, names, seen) {
  const text = message.text.trim();
  const time = Date.parse(message.ts);
  if (!Number.isFinite(time) || command.test(text)) return null;

  // 即使这一轮没有入选，也不能把以后的重复称呼算作新观察。
  const lower = text.toLowerCase();
  let nickname = '';
  for (const name of names) {
    if (message.role === 'pet' && !seen.has(name) && lower.includes(name)) {
      nickname ||= name;
      seen.add(name);
    }
  }
  const words = text.replace(/[^\p{L}\p{N}]/gu, '');
  const rollCall = message.role === 'user' && /^(到|到啦|在|在的|在这里|我在)[！!。~～]*$/.test(text)
  const speech = rollCall || !!nickname || (words.length > 0 && !filler.test(words));
  const line = { index, time, role: message.role, image: message.image, nickname, speech };
  for (const [key, pattern] of Object.entries(cues)) line[key] = speech && pattern.test(text);
  line.response = rollCall || line.hurt || line.repair || line.feeling || line.care || line.amused ||
    line.reaction || line.acknowledge || line.milestone || line.action;
  return line;
}

const formats = { art: 'photo', nickname: 'ticket', heart: 'letter', friction: 'chat', fun: 'chat', other: 'ticket' };

// 一个候选由相邻两轮组成。允许用户先诉说，图片和宠物动作则必须有后续用户回应。
function evaluate(first, second) {
  const petFirst = first[0].role === 'pet';
  const pet = petFirst ? first : second;
  const user = petFirst ? second : first;
  const lines = first.concat(second);
  const pictures = new Set(lines.map(m => m.image).filter(Boolean));
  const nickname = lines.find(m => m.nickname)?.nickname;
  const art = petFirst && pet.some(m => m.image) && user.some(m => m.reaction || m.amused || m.feeling);
  const friction = first.some(m => m.hurt) && second.some(m => m.response) ||
    second.some(m => m.hurt) && first.some(m => m.repair || m.action || m.feeling || m.care);
  const heart = first.some(m => m.feeling || m.care) && second.some(m => m.feeling || m.care || m.repair);
  const fun = petFirst && user.some(m => m.amused || (m.reaction && pet.some(p => p.action))) ||
    !petFirst && pet.some(m => m.amused) && user.some(m => m.response);
  const named = nickname && (first.some(m => m.nickname) && second.some(m => m.response) ||
    second.some(m => m.nickname) && first.some(m => m.response));
  const event = first.some(m => m.milestone) && second.some(m => m.response);
  if (!art && !friction && !heart && !fun && !named && !event) return;
  // 纯图片不能充当文字互动的一方。
  if (!art && !pet.some(m => m.speech)) return;

  const signals = [
    [named, 'nickname', 9, `本批对话首次观察到未标记的称呼「${nickname}」并有互动`],
    [friction, 'friction', 8, '对话中有委屈或摩擦的用语，双方有来有回'],
    [heart, 'heart', 8, '双方都有表达感受或关心的原话'],
    [art, 'art', 7, '宠物发图后，主人给出了具体回应'],
    [fun, 'fun', 6, '有打趣的用语或对宠物动作的回应'],
    [event, 'other', 5, '提到纪念、进展或约定，并得到回应'],
  ].filter(([active]) => active);
  const [, category, weight] = signals[0];
  const score = weight * 10 + (signals.length - 1) * 6 + (art && pictures.size > 1 ? 3 : 0);
  const format = art ? (pictures.size > 1 ? 'collage' : 'photo') : formats[category];
  return { category, score, format, reasons: signals.map(s => s[3]), pictures,
    start: lines[0].index, end: lines.at(-1).index };
}

function* exchanges(cluster) {
  for (let i = 0; i < cluster.length; i++) {
    const start = cluster[i];
    if (!start.speech && !(start.role === 'pet' && start.image)) continue;
    const first = [start], second = [];
    for (let j = i + 1; j < cluster.length && j - i < MAX_LINES; j++) {
      const line = cluster[j];
      if (line.time - start.time > MAX_SPAN) break;
      if (!line.speech && !line.image) continue;
      if (line.role === start.role) {
        if (second.length) break;
        first.push(line);
      } else {
        second.push(line);
        if (!line.speech) continue;
        const candidate = evaluate(first, second);
        if (candidate) yield candidate;
      }
    }
  }
}

export function selectMoments(messages, { nicknames = [], seenNicknames = [], limit = 3 } = {}) {
  const count = Math.floor(limit);
  if (!(count > 0)) return [];
  const normalize = name => name.trim().toLowerCase();
  const names = [...new Set(nicknames.map(normalize).filter(Boolean))].sort((a, b) => b.length - a.length);
  const seen = new Set(seenNicknames.map(normalize));
  const candidates = [];
  let cluster = [];
  function flush() {
    // 先找到完整互动，再按起点聚类，避免窗口边界切断一问一答。
    let group, until = -Infinity;
    for (const item of exchanges(cluster)) {
      const time = cluster[item.start - cluster[0].index].time;
      if (time > until) {
        group = item.start;
        until = time + MAX_SPAN;
      }
      candidates.push({ ...item, group });
    }
    cluster = [];
  }
  for (const [index, message] of messages.entries()) {
    const line = analyze(message, index, names, seen);
    if (!line) {
      flush();
      continue;
    }
    if (cluster.length && line.time - cluster.at(-1).time > MAX_SPAN) flush();
    cluster.push(line);
  }
  flush();

  // 同一段对话只留一幕。分数相同时优先短摘录，最后按原始顺序打破平局。
  candidates.sort((a, b) => b.score - a.score || (a.end - a.start) - (b.end - b.start) || a.start - b.start);
  const groups = new Set(), usedImages = new Set(), usedLines = new Set(), result = [];
  for (const { group, start, end, pictures, category, score, format, reasons } of candidates) {
    if (groups.has(group) || [...pictures].some(ref => usedImages.has(ref))) continue;
    const excerpt = messages.slice(start, end + 1);
    if (excerpt.some(line => usedLines.has(line))) continue;
    groups.add(group);
    for (const line of excerpt) usedLines.add(line);
    for (const ref of pictures) usedImages.add(ref);
    const key = JSON.stringify([messages[start].id, messages[end].id]);
    result.push({ key, category, score, messages: excerpt, format, reasons });
    if (result.length >= count) break;
  }
  return result;
}

const styles = {
  art: ['发来的图片', 'honey', 'star'],
  nickname: ['对话里的称呼', 'rose', 'flower'],
  heart: ['说说心里话', 'sage', 'heart'],
  friction: ['这几句对话', 'dusk', 'cloud'],
  fun: ['一句接一句', 'honey', 'star'],
  other: ['聊天摘录', 'sage', 'moon'],
};

export function localPage(moment, petName) {
  const [heading, accent, sticker] = styles[moment.category];
  const paragraphs = [];
  for (const message of moment.messages) {
    if (!message.text.trim() && !message.image) continue;
    const speaker = message.role === 'pet' ? petName : '我';
    paragraphs.push(`${speaker}：${message.text.trim() ? message.text : '［图片］'}`);
  }
  return { title: `${petName} · ${heading}`, paragraphs, caption: '私聊原话摘录', format: moment.format, accent, sticker };
}
