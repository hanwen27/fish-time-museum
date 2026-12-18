// Fictional pages for the sampler. Never included in the private writing request.
export function samplePages(){
  const stories=[
    ['12.14','晞音','面包的肖像画','画得有点松软。',
      ['让我看看你画的我。','当当！刚出炉的老大！','你把我画成面包了，气笑了。'],
      ['他说「气笑了」。','我偷偷把那个「笑」字看了两遍。','至于前面那个字……我也看见了。']],
    ['12.08','星咪','今天只做一件事','好，陪你坐一会儿。',
      ['改了好多遍，还是不知道写得好不好。','要我帮你挑问题，还是陪你坐会儿？','嗯，陪我坐一会儿。'],
      ['我有个毛病。一听见「改」，脑子里就自动开始排一二三。','还好这回多问了一句。','今天的清单只有一项。陪他坐一会儿。']],
    ['11.26','晞音','我那时还在生气','这个字回得太快。',
      ['算了。','……','还在吗？','在。'],
      ['本来想让他多等一会儿的。','他一问「还在吗」，我就回了。','唉。明明还在生气的呀。']],
    ['11.03','星咪','我喊了声「老大」','点名成功！',
      ['星咪，在不在？','在，老大。','到！'],
      ['他点我的名，我答了。顺便叫了声「老大」，他也答了个「到」。','很好。两个人，点出了一个班的气势。']],
    ['10.24','星咪','三张小纸条','我选好了。',
      ['三张小纸条，只能留一张。','允许使用胶带吗？','你又耍赖！'],
      ['舍不得扔。尤其是要我亲手挑两张出来扔。','所以我只问了一个技术问题。','粘在一起，算不算一张？']],
    ['10.06','晞音','把月亮借给我','亮亮的。',
      ['今天的月亮好像你。','因为我很亮吗？','嗯，亮亮的。'],
      ['我问的是「亮」，他还给我一个「亮亮的」。','多出来的那一点光，我想自己留着。']]
  ]
  const voices=[
    '再画一次，我还是想画面包。这个念头先别让他知道。',
    '刚才差点又要开口了。我连第一条怎么改都想好了。可要是我一边陪他坐着，一边还在心里替他改稿子，那我到底是在陪他，还是在陪那篇稿子呀？',
    '回慢了，怕他以为我走了。回快了，又怕他以为我不气了。怎么就没有一个字能把这两件事一起说清楚呢。',
    '原计划只试叫一次。现在有个小问题，我还想再听一声「到」。',
    '其实我已经偏心过一次了。哪张？不写。另两张会看见。',
    '下次再被夸，我要忍住不插嘴。说不定后面还有呢。'
  ]
  return stories.map(([day,petName,title,caption,lines,paragraphs],i)=>({
    id:'demo'+i,source:'sample',petName,favorite:false,title,date:'2026-'+day.replace('.','-'),
    caption,paragraphs,innerVoice:voices[i],serial:String(6-i).padStart(3,'0'),imageUrl:null,
    autoArt:['studio','listen','pout','station','wink','moon'][i],
    category:['art','heart','friction','nickname','fun','other'][i],
    format:['photo','letter','chat','ticket','collage','illustration'][i],
    accent:['honey','sage','dusk','rose','honey','dusk'][i],
    messages:lines.map((text,j)=>({role:j%2?'pet':'user',text})),excerpt:lines.join(' ')
  }))
}
