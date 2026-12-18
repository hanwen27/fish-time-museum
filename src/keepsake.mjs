// Stable, evidence-based labels for locally saved history cards.
import {isWorldChannel,worldTopic} from './world-kind.mjs'
export function keepsakeLabel(page) {
  const item = page && typeof page === 'object' ? page : {};
  const messages = Array.isArray(item.messages) ? item.messages : [];
  const text = messages.map(message => typeof message?.text === 'string' ? message.text : '').join('\n');
  const kind = messages.map(message => typeof message?.kind === 'string' ? message.kind : '').join(' ');
  const channel = typeof item.channel === 'string' ? item.channel.toLowerCase() : '';
  if(isWorldChannel(channel)&&item.worldTitle)return {title:item.worldTitle,topic:worldTopic(item)}
  const category = typeof item.category === 'string' ? item.category.toLowerCase() : '';
  const hasImage = item.hasImage === true || Boolean(item.media) || messages.some(message => Boolean(message?.image));

  // Specific events win over broad image/chat labels; require multiple cues where possible.
  if (channel === 'studio' || /studio|工作室/.test(channel) || /artwork/.test(kind)) {
    return { title: '工作室新画', topic: '工作室' };
  }
  if (/互动：戳一戳/.test(text)) {
    return { title: '戳一戳的小互动', topic: '戳一戳' };
  }
  if (/(摸摸头|摸头|摸了摸头|摸摸你的头)/u.test(text) && /(呆毛|头发|脑袋|头顶)/u.test(text)) {
    return { title: '摸头时的呆毛', topic: '摸头呆毛' };
  }
  if (/touch/.test(kind)) {
    if (/互动：抚摸/.test(text)) return { title: /再|还想/.test(text)?'还想再摸一下':'轻轻摸了摸',topic:'抚摸' };
    return { title:'手边的小动静',topic:'桌边互动' };
  }
  if (/(阳台|露台)/u.test(text) && /(穿搭|衣服|裙|马甲|针织|白袜|穿着|试穿)/u.test(text) && hasImage) {
    return { title: '阳台穿搭照', topic: '阳台穿搭照' };
  }
  if (/(晚安|睡吧|早点睡|做个好梦)/u.test(text)) {
    const speakers = new Set(messages.filter(m=>/晚安|睡吧|好梦/.test(m?.text)).map(m=>m.role))
    return { title: speakers.size>1?'互道晚安时':'说晚安的时候', topic: '晚安' };
  }
  if (/(叫我|叫你|名字|昵称|就叫)/u.test(text) && /(好听|喜欢|记住|叫我|叫你|名字|昵称|就叫)/u.test(text)) {
    return { title: '商量怎么称呼', topic: '昵称' };
  }
  if (/(心事|心里话|担心|难过|好累|压力|焦虑|想哭|孤单|失眠)/u.test(text) &&
      /(陪你|陪我|听你|抱抱|没关系|谢谢你|有你|安心|聊聊)/u.test(text)) {
    return { title: '把心事说开了', topic: '谈心' };
  }
  if (/(气笑|哭笑不得|笑喷|绷不住|笑疯|好气又好笑|太离谱)/u.test(text)) {
    return { title: '这回真气笑了', topic: '搞怪互动' };
  }
  if (/(戳一戳|戳了戳|拍了拍)/u.test(text)) {
    return { title: '戳一戳的小互动', topic: '戳一戳' };
  }
  if (hasImage) {
    if (/头像|壁纸/.test(text)) return {title:/头像/.test(text)?'关于这张头像':'关于这张壁纸',topic:'照片与画'}
    if (/涂鸦|画歪|画错|画成|画得/.test(text)) return {title:'画笔下的小插曲',topic:'画画'}
    if (/裙|马甲|穿搭|打扮|白袜|新衣服|换装/.test(text)) return {title:'这身新搭配',topic:'穿搭'}
    if (/傍晚|落日|夕阳|晚霞/.test(text)) return {title:'黄昏的颜色',topic:'照片与画'}
    if (/奶茶|饼干|咖啡|下午茶|蛋糕/.test(text)) return {title:'小小的茶歇',topic:'照片与画'}
    if (/表情包|颜文字/.test(text)) return {title:'表情里的小心思',topic:'表情'}
  }
  if (hasImage) return { title: '留住这一张', topic: '照片与画' };
  if (/nickname/.test(category)) return { title: '商量怎么称呼', topic: '昵称' };
  if (/heart|feeling/.test(category)) return { title: '把心事说开了', topic: '谈心' };
  if (/fun|amused/.test(category) && /(笑|逗|搞怪)/u.test(text)) return { title: '一句接一句地逗', topic: '搞怪互动' };
  if (/(抱抱|想你|喜欢你|谢谢你|辛苦了|我在呢)/u.test(text)) return { title: '桌边说了会儿话', topic: '桌边小事' };
  if (channel==='qq') return {title:'那天的只言片语',topic:'私聊片段'}
  return { title: '桌边小事', topic: '桌边小事' };
}
